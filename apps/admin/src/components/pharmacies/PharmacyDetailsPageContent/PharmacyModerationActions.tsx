'use client';

import { useEffect, useRef, useState } from 'react';

import {
  Ban,
  ChevronDown,
  ClipboardCheck,
  RefreshCw,
  ClipboardEdit,
  CheckCircle2,
  Info,
} from 'lucide-react';

import { isApiError } from '@e-pharmacy/api-client/transport';

import { PHARMACY_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { ADMIN_PHARMACY_BLOCK_REASONS } from '@e-pharmacy/config/reasons';

import type { AdminPharmacyDetail } from '@e-pharmacy/types/admin';

import { useToast } from '@e-pharmacy/ui/feedback';
import { ReasonModal, InfoTooltip } from '@e-pharmacy/ui/overlays';
import { Button } from '@e-pharmacy/ui/primitives';

import {
  StatusBadge,
  PharmacyBlockSourceBadge,
} from '@e-pharmacy/ui/statistics';

import {
  decideAdminPharmacyModeration,
  getAdminPharmacyDetail,
} from '@/lib/api/browser/admin-pharmacy-detail.api';

import {
  getPharmacyModerationOptions,
  validatePharmacyModerationReason,
  PHARMACY_MODERATION_REASON_MAX_LENGTH,
  type PharmacyModerationOption,
} from '@/lib/pharmacies/pharmacy-moderation-actions';

import { requestPharmacyModerationRefresh } from '@/lib/pharmacies/pharmacy-moderation-refresh';
import { requestPharmacyOwnerNavigationBadgeRefresh } from '@/lib/pharmacy-owners/pharmacy-owner-navigation-badge-refresh';

import { PharmacySubmittedChangesSummary } from './PharmacyReviewSummary';

import css from './PharmacyModerationActions.module.css';
import menuCss from '../../profile/AdminStatusActionMenu/AdminStatusActionMenu.module.css';

//===================================================================

type ActionState = Readonly<{
  option: PharmacyModerationOption;
  reason: string;
  expectedRevision: string;
  clientRequestId: string;
  requestError: string;
  conflict: boolean;
}>;

type Props = Readonly<{
  detail: AdminPharmacyDetail;
  onRefresh: () => void;
  onDetailRefreshed: (fresh: AdminPharmacyDetail) => void;
}>;

//===================================================================

function getMutationError(error: unknown): {
  message: string;
  conflict: boolean;
} {
  if (!isApiError(error))
    return {
      message:
        'Could not submit this moderation decision. Retry using the same request ID.',
      conflict: false,
    };

  if (error.httpStatus === 409 && /unfinished orders/i.test(error.message))
    return {
      message:
        'This pharmacy cannot be blocked while it has unfinished orders. Finish or cancel new/in-progress orders, refresh the details and retry.',
      conflict: true,
    };

  if (error.httpStatus === 409)
    return {
      message:
        'The pharmacy was changed or the decision is not valid anymore. Refresh its details before submitting another decision. If an earlier request succeeded, do not submit it twice.',
      conflict: true,
    };

  if (error.httpStatus === 403)
    return {
      message: 'You no longer have permission to moderate this pharmacy.',
      conflict: true,
    };

  if (error.httpStatus === 404)
    return { message: 'This pharmacy no longer exists.', conflict: true };

  if (error.httpStatus === 400)
    return {
      message:
        'The server rejected this decision. Check the reason and refresh the pharmacy details.',
      conflict: true,
    };

  if (
    error.transportCode === 'NETWORK_ERROR' ||
    error.transportCode === 'TIMEOUT'
  )
    return {
      message:
        'Network failure or timeout. Retrying with the same request ID is safe.',
      conflict: false,
    };

  return {
    message: 'Could not complete this decision. Please retry.',
    conflict: false,
  };
}

//===================================================================

export function PharmacyModerationActions({
  detail,
  onRefresh,
  onDetailRefreshed,
}: Props) {
  const toast = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [action, setAction] = useState<ActionState | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const options = getPharmacyModerationOptions(detail);

  const correctionsAwaitingOwner =
    detail.reviewState === 'changes_requested' &&
    (detail.status === 'on_verification' ||
      detail.status === 'on_moderation' ||
      detail.status === 'on_reactivation');

  // Preserve the full action menu after requesting corrections. Only the owner
  // can submit a corrected pharmacy again; Admin cannot bypass this lock.
  const menuEntries = correctionsAwaitingOwner
    ? [
        {
          action: 'approve' as const,

          label:
            detail.status === 'on_verification'
              ? 'Approve & activate'
              : detail.status === 'on_reactivation'
                ? 'Approve reactivation'
                : 'Approve changes',

          disabled: true as const,
          hint: 'Awaiting the owner’s corrected submission.',
          danger: false,
        },
        {
          action: 'request_corrections' as const,

          label:
            detail.status === 'on_reactivation'
              ? 'Request corrections'
              : 'Request re-verification',

          disabled: true as const,
          hint: 'Only the pharmacy owner can resubmit after corrections.',
          danger: false,
        },

        ...options.map((option) => ({
          ...option,
          disabled: false as const,
          hint: '',
        })),
      ]
    : options.map((option) => ({
        ...option,
        disabled: false as const,
        hint: '',
      }));

  // Active pharmacies show the future approval action disabled until a
  // submitted moderation request exists; Admin cannot approve a draft.
  const visibleMenuEntries =
    detail.status === 'active'
      ? [
          {
            action: 'approve' as const,
            label: 'Approve changes',
            disabled: true as const,
            hint: 'The owner must submit the saved changes for moderation first.',
            danger: false,
          },
          {
            action: 'request_corrections' as const,
            label: 'Request corrections',
            disabled: true as const,
            hint: 'The owner has not submitted changes for moderation. Request corrections becomes available after submission.',
            danger: false,
          },
          ...menuEntries,
        ]
      : menuEntries;

  // A changed pharmacy or revision must never inherit the previous open dropdown.
  // Deriving visibility avoids a synchronous setState in an effect.
  const menuKey = JSON.stringify([
    detail.id,
    detail.status,
    detail.reviewState,
    detail.owner?.status,
    detail.dates.updatedAt,
  ]);

  const menuOpen = visibleMenuEntries.length > 0 && openMenuKey === menuKey;

  useEffect(() => {
    if (!menuOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node))
        setOpenMenuKey(null);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenuKey(null);
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  if (visibleMenuEntries.length === 0 && !action) return null;

  const reasonError = action
    ? validatePharmacyModerationReason(action.reason)
    : '';

  const selectAction = (option: PharmacyModerationOption) => {
    setOpenMenuKey(null);

    setAction({
      option,
      reason: '',
      expectedRevision: detail.dates.updatedAt,
      clientRequestId: crypto.randomUUID(),
      requestError: '',
      conflict: false,
    });
  };

  const refreshConflict = async () => {
    if (!action || isRefreshing || isSubmitting) return;

    setIsRefreshing(true);

    try {
      const fresh = await getAdminPharmacyDetail(detail.id);

      onDetailRefreshed(fresh);

      const option = getPharmacyModerationOptions(fresh).find(
        ({ action: candidate }) => candidate === action.option.action
      );

      if (!option) {
        setAction(
          (current) =>
            current && {
              ...current,
              requestError:
                'This decision is no longer available. Close the dialog and select a valid action.',
              conflict: true,
            }
        );
      } else {
        setAction(
          (current) =>
            current && {
              ...current,
              option,
              expectedRevision: fresh.dates.updatedAt,
              clientRequestId: crypto.randomUUID(),
              requestError: '',
              conflict: false,
            }
        );
      }
    } catch {
      setAction(
        (current) =>
          current && {
            ...current,
            requestError:
              'Could not reload the pharmacy. Check your connection and try refreshing again.',
            conflict: true,
          }
      );
    } finally {
      setIsRefreshing(false);
    }
  };

  const submitDecision = async () => {
    if (
      !action ||
      inFlight.current ||
      action.conflict ||
      reasonError ||
      isRefreshing
    )
      return;

    inFlight.current = true;
    setIsSubmitting(true);
    setAction((current) => current && { ...current, requestError: '' });

    try {
      await decideAdminPharmacyModeration(detail.id, {
        action: action.option.action,
        reason: action.reason.trim(),
        expectedRevision: action.expectedRevision,
        clientRequestId: action.clientRequestId,
      });

      // The API has already committed the audit and review state.
      // Do not consider a secondary refresh failure a failed mutation.
      setAction(null);
      setOpenMenuKey(null);

      // Use the committed state as the immediate source of truth. A follow-up
      // GET failure must not turn a successfully committed decision into an
      // error or leave the moderation menu showing stale actions.
      try {
        const fresh = await getAdminPharmacyDetail(detail.id);

        onDetailRefreshed(fresh);
      } catch {
        onRefresh();
      }

      requestPharmacyModerationRefresh();
      requestPharmacyOwnerNavigationBadgeRefresh();

      toast.success(
        action.option.action === 'request_corrections'
          ? 'Corrections requested successfully. Feedback is available in the owner’s pharmacy profile.'
          : `${action.option.label} completed successfully.`
      );
    } catch (error: unknown) {
      // A timeout or response-decoding failure can occur after a committed
      // decision. Verify the persisted result before reporting failure.
      const mayHaveCommitted =
        !isApiError(error) ||
        error.transportCode === 'INVALID_RESPONSE' ||
        error.transportCode === 'NETWORK_ERROR' ||
        error.transportCode === 'TIMEOUT' ||
        (error.httpStatus !== undefined && error.httpStatus >= 500);

      if (mayHaveCommitted) {
        try {
          const fresh = await getAdminPharmacyDetail(detail.id);

          const isNewRevision =
            fresh.dates.updatedAt !== action.expectedRevision;

          const confirmed =
            isNewRevision &&
            (action.option.action === 'request_corrections'
              ? fresh.status === detail.status &&
                fresh.reviewState === 'changes_requested' &&
                fresh.reviewFeedback === action.reason.trim()
              : fresh.status === action.option.targetStatus);

          if (confirmed) {
            onDetailRefreshed(fresh);
            setAction(null);
            setOpenMenuKey(null);
            requestPharmacyModerationRefresh();
            requestPharmacyOwnerNavigationBadgeRefresh();

            toast.success(
              action.option.action === 'request_corrections'
                ? 'Corrections requested successfully. Feedback is available in the owner’s pharmacy profile.'
                : `${action.option.label} completed successfully.`
            );
            return;
          }
        } catch {
          // Persisted state could not be verified. Keep the original request
          // ID so that a retry remains idempotent.
        }
      }

      const result = getMutationError(error);

      setAction(
        (current) =>
          current && {
            ...current,
            requestError: result.message,
            conflict: result.conflict,
          }
      );
    } finally {
      inFlight.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <>
      {visibleMenuEntries.length > 0 ? (
        <div className={menuCss.menuWrapper} ref={containerRef}>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls="pharmacy-moderation-menu"
            iconLeft={<ClipboardCheck size={17} aria-hidden="true" />}
            onClick={() =>
              setOpenMenuKey((current) =>
                current === menuKey ? null : menuKey
              )
            }
          >
            Manage pharmacy status <ChevronDown size={16} aria-hidden="true" />
          </Button>

          {menuOpen ? (
            <div
              className={menuCss.menu}
              id="pharmacy-moderation-menu"
              role="menu"
              aria-label="Available pharmacy moderation actions"
            >
              {visibleMenuEntries.map((option) => (
                <div
                  key={option.action}
                  className={menuCss.menuActionRow}
                  role="none"
                >
                  <button
                    type="button"
                    role="menuitem"
                    className={
                      option.danger
                        ? menuCss.dangerAction
                        : option.action === 'request_corrections'
                          ? menuCss.correctionsAction
                          : menuCss.approveAction
                    }
                    disabled={option.disabled}
                    title={option.disabled ? option.hint : undefined}
                    aria-label={
                      option.disabled
                        ? `${option.label}. ${option.hint}`
                        : option.label
                    }
                    onClick={() => {
                      if (!option.disabled) selectAction(option);
                    }}
                  >
                    {option.danger ? (
                      <Ban size={17} aria-hidden="true" />
                    ) : option.action === 'request_corrections' ? (
                      <ClipboardEdit size={17} aria-hidden="true" />
                    ) : (
                      <CheckCircle2 size={17} aria-hidden="true" />
                    )}
                    {option.label}
                  </button>

                  {option.disabled ? (
                    <InfoTooltip
                      label={`Why ${option.label} is unavailable`}
                      title={option.label}
                      icon={<Info size={17} aria-hidden="true" />}
                      escapeOverflow
                      preferTopLayer
                      items={[
                        {
                          title: 'Action unavailable',
                          description:
                            option.hint ||
                            'This action is unavailable for the current pharmacy review state.',
                        },
                      ]}
                    />
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {action ? (
        <ReasonModal
          isOpen
          eyebrow="Pharmacy moderation"
          reasonOptions={
            action.option.targetStatus === 'blocked'
              ? ADMIN_PHARMACY_BLOCK_REASONS
              : undefined
          }
          title={action.option.label}
          headerDetails={
            <div className={menuCss.statusTransition}>
              <StatusBadge {...PHARMACY_STATUS_PRESENTATION[detail.status]} />

              <PharmacyBlockSourceBadge
                status={detail.status}
                blockSource={detail.blockSource}
              />

              {detail.reviewState === 'changes_requested' &&
              (detail.status === 'on_verification' ||
                detail.status === 'on_moderation' ||
                detail.status === 'on_reactivation') ? (
                <StatusBadge label="Needs changes" tone="neutral" />
              ) : null}

              <span aria-hidden="true">→</span>

              <StatusBadge
                {...PHARMACY_STATUS_PRESENTATION[action.option.targetStatus]}
              />

              {action.option.targetStatus === 'blocked' ? (
                <PharmacyBlockSourceBadge
                  status="blocked"
                  blockSource="admin_blocked"
                />
              ) : null}

              {action.option.action === 'request_corrections' ? (
                <StatusBadge label="Needs changes" tone="neutral" />
              ) : null}
            </div>
          }
          description={
            <span className={css.modalDescription}>
              <span>
                <strong>{detail.current.name}</strong> (ID: {detail.id})
              </span>

              <span>{action.option.description}</span>

              {action.option.feedbackVisibleToOwner ? (
                <strong>
                  The owner will see this reason in the pharmacy profile.
                </strong>
              ) : null}

              <span className={css.requestId}>
                Request ID: {action.clientRequestId}
              </span>
            </span>
          }
          details={
            action.option.action === 'approve' ||
            action.option.action === 'review_reactivation' ||
            (action.option.action === 'request_corrections' &&
              detail.status !== 'on_reactivation') ? (
              <PharmacySubmittedChangesSummary detail={detail} />
            ) : undefined
          }
          value={action.reason}
          fieldName="pharmacyModerationReason"
          fieldLabel={
            action.option.feedbackVisibleToOwner
              ? 'Reason (visible to owner)'
              : 'Reason for the audit log'
          }
          placeholder="Explain why this moderation decision is necessary..."
          confirmLabel={action.option.label}
          cancelLabel="Cancel"
          maxLength={PHARMACY_MODERATION_REASON_MAX_LENGTH}
          error={
            reasonError ||
            (action.conflict ? 'Refresh the pharmacy details to continue.' : '')
          }
          requestError={
            action.requestError ? (
              <span className={css.errorStack}>
                <span>{action.requestError}</span>
                {action.conflict ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    isLoading={isRefreshing}
                    onClick={() => void refreshConflict()}
                    iconLeft={<RefreshCw size={15} aria-hidden="true" />}
                  >
                    Refresh pharmacy details
                  </Button>
                ) : null}
              </span>
            ) : undefined
          }
          isLoading={isSubmitting || isRefreshing}
          tone={
            action.option.danger
              ? 'danger'
              : action.option.action === 'request_corrections' &&
                  detail.status === 'on_moderation'
                ? 'moderation'
                : action.option.action === 'request_corrections' &&
                    detail.status === 'on_reactivation'
                  ? 'reactivation'
                  : 'accent'
          }
          onValueChange={(reason) =>
            setAction(
              (current) =>
                current && {
                  ...current,
                  reason,
                  // A new payload must never be reused with the old idempotency key.
                  clientRequestId:
                    reason !== current.reason
                      ? crypto.randomUUID()
                      : current.clientRequestId,
                  requestError: current.conflict ? current.requestError : '',
                }
            )
          }
          onCancel={() => {
            if (!isSubmitting && !isRefreshing) setAction(null);
          }}
          onConfirm={() => void submitDecision()}
        />
      ) : null}
    </>
  );
}
