'use client';

import { useLayoutEffect, useState } from 'react';

import { isApiError } from '@e-pharmacy/api-client/transport';
import { ADMIN_OWNER_STATUS_REASON_MAX_LENGTH } from '@e-pharmacy/config/reasons';

import type {
  AdminPharmacyOwnerDetail,
  AdminPharmacyOwnerReactivationReasonCode,
  UpdateAdminPharmacyOwnerStatusPayload,
} from '@e-pharmacy/types/admin';

import { useToast } from '@e-pharmacy/ui/feedback';

import { updateAdminPharmacyOwnerStatus } from '@/lib/api/browser/admin-pharmacy-owners.api';
import { getCurrentAdminAccess } from '@/lib/api/browser/admin-access.api';

import {
  getAdminPharmacyOwnerStatusMutationErrorMessage,
  isAdminPharmacyOwnerReactivationReasonCode,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner-lifecycle';

import { canManagePharmacyOwnerStatus } from '@/lib/pharmacy-owners/admin-pharmacy-owner-permissions';
import { requestOwnerResourceRefresh } from '@/lib/pharmacy-owners/owner-resource-refresh';
import { requestPharmacyOwnerNavigationBadgeRefresh } from '@/lib/pharmacy-owners/pharmacy-owner-navigation-badge-refresh';

import {
  createOwnerRequestSlot,
  settleOwnerMutation,
} from '@/lib/pharmacy-owners/owner-async-operation';

import { requestPharmacyModerationRefresh } from '@/lib/pharmacies/pharmacy-moderation-refresh';

//===================================================================

type OwnerActionState =
  | Readonly<{
      targetStatus: 'blocked';
      reasonCode?: never;
      reason: string;
      requestError: string;
    }>
  | Readonly<{
      targetStatus: 'active';
      reasonCode?: AdminPharmacyOwnerReactivationReasonCode;
      reason: string;
      requestError: string;
    }>
  | null;

//===================================================================

function buildReasonError(value: string): string {
  const reason = value.trim();

  if (!reason) return 'Reason is required.';

  if (reason.length > ADMIN_OWNER_STATUS_REASON_MAX_LENGTH) {
    return `Reason must be at most ${ADMIN_OWNER_STATUS_REASON_MAX_LENGTH} characters.`;
  }

  return '';
}

//===================================================================

type Options = Readonly<{
  ownerId: string;
  detail: AdminPharmacyOwnerDetail | null;
  canEditOwner: boolean;
  refreshAccess: () => void;
}>;

//===================================================================

export function useOwnerStatusAction({
  ownerId,
  detail,
  canEditOwner,
  refreshAccess,
}: Options) {
  const toast = useToast();
  const [actionState, setActionState] = useState<OwnerActionState>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [operations] = useState(createOwnerRequestSlot);

  const [previousCanEditOwner, setPreviousCanEditOwner] =
    useState(canEditOwner);

  // Reset this hook's local state when the permission input changes, before
  // committing the next view. Restoring access never reopens an old dialog.
  if (previousCanEditOwner !== canEditOwner) {
    setPreviousCanEditOwner(canEditOwner);
    setActionState(null);
    setIsMutating(false);
  }

  // Invalidate in-flight work on permission transitions and unmount. Keep
  // cancellation in the commit phase, separate from the local state reset.
  useLayoutEffect(() => {
    if (!canEditOwner) operations.cancel();

    return () => operations.cancel();
  }, [canEditOwner, operations]);

  const openStatusAction = () => {
    if (
      !detail ||
      !canEditOwner ||
      detail.id !== ownerId.toLowerCase() ||
      operations.isPending()
    )
      return;

    setActionState({
      targetStatus: detail.status === 'blocked' ? 'active' : 'blocked',
      reason: '',
      requestError: '',
    });
  };

  const closeStatusAction = () => {
    if (!isMutating) setActionState(null);
  };

  const handleStatusMutation = async () => {
    if (
      !canEditOwner ||
      !detail ||
      !actionState ||
      isMutating ||
      operations.isPending()
    )
      return;
    if (detail.id !== ownerId.toLowerCase()) return;

    const reasonError = buildReasonError(actionState.reason);

    if (reasonError) return;

    const reason = actionState.reason.trim();

    let payload: UpdateAdminPharmacyOwnerStatusPayload;

    if (actionState.targetStatus === 'active') {
      if (!actionState.reasonCode) return;

      payload = {
        status: 'active',
        reason,
        reasonCode: actionState.reasonCode,
      };
    } else {
      payload = { status: 'blocked', reason };
    }

    const operation = operations.start();

    setIsMutating(true);

    setActionState((current) =>
      current ? { ...current, requestError: '' } : current
    );

    const handleFailure = (error: unknown) => {
      if (!operation.isCurrent()) return;

      if (
        isApiError(error) &&
        (error.httpStatus === 401 || error.httpStatus === 403)
      ) {
        setActionState(null);

        toast.error(
          'Your permission to manage this pharmacy owner could not be verified.'
        );

        refreshAccess();

        return;
      }

      setActionState((current) =>
        current
          ? {
              ...current,
              requestError:
                getAdminPharmacyOwnerStatusMutationErrorMessage(error),
            }
          : current
      );
    };

    try {
      // Recheck permissions before sending the write. Navigation can cancel
      // this preflight; the server still authorizes the PATCH itself.
      const accessResult = await settleOwnerMutation(() =>
        getCurrentAdminAccess({ signal: operation.signal })
      );

      if (!operation.isCurrent()) return;

      if (!accessResult.confirmed) {
        handleFailure(accessResult.error);
        return;
      }

      const { access: currentAccess } = accessResult.value;

      if (!canManagePharmacyOwnerStatus(currentAccess)) {
        setActionState(null);
        toast.error('Permission to manage this pharmacy owner was removed.');
        refreshAccess();

        return;
      }

      // Once dispatched, let the write settle even if its page unmounts.
      // A confirmed server change still invalidates the correct owner and badges.
      const result = await settleOwnerMutation(() =>
        updateAdminPharmacyOwnerStatus(ownerId, payload)
      );

      if (!result.confirmed) {
        handleFailure(result.error);
        return;
      }

      if (operation.isCurrent()) {
        setActionState(null);

        toast.success(
          actionState.targetStatus === 'blocked'
            ? 'Pharmacy owner was deactivated.'
            : 'Pharmacy owner was reactivated.'
        );
      }

      // No read is awaited inside the mutation error boundary. The detail
      // loader handles its own errors and Retry performs a GET only.
      requestOwnerResourceRefresh(ownerId, 'status');
      requestPharmacyOwnerNavigationBadgeRefresh();

      if (result.value.owner.blockedPharmacies > 0) {
        requestPharmacyModerationRefresh();
      }
    } finally {
      if (operation.isCurrent()) setIsMutating(false);
      operation.finish();
    }
  };

  const updateReasonCode = (reasonCode: string) =>
    setActionState((current) =>
      current?.targetStatus === 'active' &&
      isAdminPharmacyOwnerReactivationReasonCode(reasonCode)
        ? { ...current, reasonCode, requestError: '' }
        : current
    );

  const updateReason = (reason: string) =>
    setActionState((current) =>
      current ? { ...current, reason, requestError: '' } : current
    );

  return {
    actionState,
    isMutating,
    openStatusAction,
    closeStatusAction,
    handleStatusMutation,
    updateReasonCode,
    updateReason,
    actionReasonError: actionState ? buildReasonError(actionState.reason) : '',
  };
}
