import {
  ADMIN_OWNER_BLOCK_REASONS,
  ADMIN_ACCOUNT_REACTIVATION_REASONS,
  ADMIN_OWNER_STATUS_REASON_MAX_LENGTH,
} from '@e-pharmacy/config/reasons';

import { ReasonModal } from '@e-pharmacy/ui/overlays';

import type { useOwnerStatusAction } from './useOwnerStatusAction';

//===================================================================

type Props = Readonly<{
  action: ReturnType<typeof useOwnerStatusAction>;
}>;

//===================================================================

export function OwnerStatusDialog({ action }: Props) {
  const {
    actionState,
    isMutating,
    actionReasonError,
    updateReason,
    updateReasonCode,
    closeStatusAction,
    handleStatusMutation,
  } = action;

  if (!actionState) return null;

  const actionTarget = actionState.targetStatus;

  return (
    <ReasonModal
      isOpen
      reasonOptions={
        actionTarget === 'blocked'
          ? ADMIN_OWNER_BLOCK_REASONS
          : ADMIN_ACCOUNT_REACTIVATION_REASONS
      }
      selectedReasonCode={
        actionTarget === 'active' ? actionState.reasonCode : undefined
      }
      onReasonCodeChange={
        actionTarget === 'active' ? updateReasonCode : undefined
      }
      confirmDisabled={
        actionTarget === 'active' &&
        (!actionState.reasonCode || !actionState.reason.trim())
      }
      eyebrow={
        actionTarget === 'blocked' ? 'Deactivate owner' : 'Activate owner'
      }
      title={
        actionTarget === 'blocked'
          ? 'Explain the deactivation reason'
          : 'Explain the reactivation reason'
      }
      description={
        actionTarget === 'blocked'
          ? 'Deactivation signs the owner out and blocks every linked pharmacy. The action is rejected while a linked pharmacy has an active order.'
          : 'Reactivation restores the owner account only. Linked pharmacies remain blocked and must be handled separately in pharmacy moderation.'
      }
      value={actionState.reason}
      fieldName="pharmacyOwnerStatusReason"
      fieldLabel={
        actionTarget === 'blocked'
          ? 'Deactivation reason'
          : 'Reactivation reason'
      }
      placeholder={
        actionTarget === 'blocked'
          ? 'Describe why this owner account must be deactivated...'
          : 'Describe why this owner account can be reactivated...'
      }
      confirmLabel={
        actionTarget === 'blocked' ? 'Deactivate owner' : 'Activate owner'
      }
      cancelLabel="Cancel"
      maxLength={ADMIN_OWNER_STATUS_REASON_MAX_LENGTH}
      error={actionReasonError}
      requestError={actionState.requestError}
      isLoading={isMutating}
      tone={actionTarget === 'blocked' ? 'danger' : 'accent'}
      onValueChange={updateReason}
      onCancel={closeStatusAction}
      onConfirm={() => void handleStatusMutation()}
    />
  );
}
