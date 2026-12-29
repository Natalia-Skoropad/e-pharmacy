import { ReasonModal } from '@e-pharmacy/ui/overlays';
import { StatusBadge } from '@e-pharmacy/ui/statistics';

import { PRODUCT_REQUEST_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { ADMIN_PRODUCT_REQUEST_REJECTION_REASONS } from '@e-pharmacy/config/reasons';

import activityCss from '@/components/activity/StatusActivityCard.module.css';

//===================================================================

export type ModerationAction = 'rejected' | 'changes_requested';

//===================================================================

const COPY = {
  changes_requested: {
    title: 'Request corrections?',
    confirmLabel: 'Request corrections',
    description:
      'The owner can correct the request and resubmit it. Moderation remains locked until then.',
    tone: 'moderation',
  },

  rejected: {
    title: 'Reject this product request?',
    confirmLabel: 'Reject request',
    description: 'The request becomes Rejected / Cancelled by Admin.',
    tone: 'danger',
  },
} as const;

//===================================================================

export function AdminProductRequestModerationModal({
  action,
  reason,
  busy,
  onReasonChange,
  onConfirm,
  onCancel,
}: Readonly<{
  action: ModerationAction;
  reason: string;
  busy: boolean;
  onReasonChange: (value: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}>) {
  const copy = COPY[action];

  const common = {
    eyebrow: 'Product request status',
    ...copy,
    cancelLabel: 'Cancel',
    isLoading: busy,
    onCancel,
    onConfirm,

    headerDetails: (
      <div className={activityCss.activityTransition}>
        <StatusBadge {...PRODUCT_REQUEST_STATUS_PRESENTATION.on_moderation} />
        <span aria-hidden="true">→</span>

        <StatusBadge
          {...PRODUCT_REQUEST_STATUS_PRESENTATION[
            action === 'changes_requested' ? 'on_moderation' : action
          ]}
        />
        {action === 'changes_requested' ? (
          <StatusBadge label="Needs changes" tone="neutral" />
        ) : null}

        {action === 'rejected' ? (
          <StatusBadge
            label="Cancelled by Admin"
            tone="neutral"
            className={activityCss.activityCancellationBadge}
          />
        ) : null}
      </div>
    ),
  };

  return (
    <ReasonModal
      {...common}
      reasonOptions={
        action === 'rejected'
          ? ADMIN_PRODUCT_REQUEST_REJECTION_REASONS
          : undefined
      }
      value={reason}
      fieldName="productRequestModerationReason"
      fieldLabel="Reason for Admin feedback"
      placeholder="Explain why this moderation decision is necessary..."
      maxLength={1000}
      error={reason.trim() ? '' : 'Reason is required.'}
      onValueChange={onReasonChange}
    />
  );
}
