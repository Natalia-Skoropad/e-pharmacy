'use client';

import { useEffect, useRef, useState } from 'react';

import {
  Ban,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Package,
  Info,
  Globe,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';

import { Button } from '@e-pharmacy/ui/primitives';

import {
  ConfirmationModal,
  InfoTooltip,
  ReasonModal,
} from '@e-pharmacy/ui/overlays';

import { StatusBadge } from '@e-pharmacy/ui/statistics';
import { PRODUCT_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { ADMIN_PRODUCT_DEACTIVATION_REASONS } from '@e-pharmacy/config/reasons';
import type { AdminProductDetail } from '@e-pharmacy/types/products';

import {
  getProductStatusActions,
  type ProductStatusAction,
} from '@/lib/products/admin-product-status';

import { productPublicationChanges } from '@/lib/products/admin-product-editor';

import menuCss from '../pharmacies/PharmacyDetailsPageContent/PharmacyModerationActions.module.css';
import css from './AdminCreateProduct.module.css';

//===============================================================

const actionIcons = {
  activate: CheckCircle2,
  deactivate: Ban,
  reactivate: RefreshCw,
  delete: Trash2,
  publish: Globe,
};

//===============================================================

const descriptions = {
  publish:
    'All saved unpublished changes will become visible to clients on the website. Supporting documents and internal comments remain private.',
  activate:
    'The product will become Active and available in the global catalog.',
  deactivate:
    'The product will become Blocked. It will no longer be available for new purchases or additions to pharmacies. Existing history will be preserved.',
  reactivate:
    'The product will become Active again. Any saved unpublished changes will be published. Existing offers, prices and historical records will be preserved.',
  delete:
    'This draft, its private files and internal comments will be permanently deleted. Any unsaved changes will be lost. The audit history will be retained.',
};

//===============================================================

export function AdminProductStatusActions({
  detail,
  canEdit,
  canDelete,
  unavailable,
  deleteUnavailable,
  busy,
  onConfirm,
}: Readonly<{
  detail: AdminProductDetail;
  canEdit: boolean;
  canDelete: boolean;
  unavailable: string;
  deleteUnavailable: string;
  busy: boolean;
  onConfirm: (action: ProductStatusAction, reason: string) => Promise<void>;
}>) {
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<ProductStatusAction | null>(null);
  const [reason, setReason] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function closeOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target)
      )
        setOpen(false);
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const choices = getProductStatusActions(
    detail,
    canEdit,
    canDelete,
    unavailable,
    deleteUnavailable
  );

  const selected = choices.find((choice) => choice.action === action);
  const changes = productPublicationChanges(detail);

  if (!choices.length) return null;

  const closeModal = () => {
    if (!busy) {
      setAction(null);
      setReason('');
    }
  };

  const submit = async () => {
    if (
      !action ||
      !selected ||
      selected.problems.length ||
      busy ||
      (action === 'deactivate' &&
        (!reason.trim() || reason.trim().length > 1000))
    )
      return;

    await onConfirm(action, reason.trim());

    setAction(null);
    setReason('');
  };

  const header =
    action && action !== 'delete' && action !== 'publish' ? (
      <div className={menuCss.statusTransition}>
        <StatusBadge {...PRODUCT_STATUS_PRESENTATION[detail.status]} />
        <span aria-hidden="true">→</span>
        <StatusBadge
          {...PRODUCT_STATUS_PRESENTATION[
            action === 'deactivate' ? 'blocked' : 'active'
          ]}
        />
      </div>
    ) : undefined;

  const common =
    action && selected
      ? {
          eyebrow:
            action === 'publish' ? 'Product publication' : 'Product status',

          title: `${selected.label}?`,
          confirmLabel: selected.label,
          cancelLabel: 'Cancel',

          description:
            descriptions[action] +
            (detail.sourceRequestId && action === 'activate'
              ? ' The linked product request will also be approved.'
              : detail.sourceRequestId && action === 'delete'
                ? ' The linked request will remain on moderation and its original files will be preserved.'
                : ''),

          headerDetails: header,
          isLoading: busy,
          confirmDisabled: Boolean(selected.problems.length),
          onCancel: closeModal,
          onConfirm: () => void submit(),
        }
      : null;

  return (
    <div className={`${menuCss.menuWrapper} ${css.statusMenu}`} ref={menuRef}>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        fullWidth
        iconLeft={<ClipboardCheck size={17} aria-hidden="true" />}
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen((previous) => !previous)}
      >
        Manage product status <ChevronDown size={16} aria-hidden="true" />
      </Button>

      {open ? (
        <div className={`${menuCss.menu} ${css.statusMenuOptions}`}>
          {choices.map((choice) => {
            const Icon = actionIcons[choice.action];
            const disabled = Boolean(choice.problems.length || busy);

            return (
              <div key={choice.action} className={menuCss.menuActionRow}>
                <button
                  type="button"
                  className={
                    choice.action === 'delete' || choice.action === 'deactivate'
                      ? menuCss.dangerAction
                      : menuCss.approveAction
                  }
                  disabled={disabled}
                  onClick={() => {
                    setOpen(false);
                    setReason('');
                    setAction(choice.action);
                  }}
                >
                  <Icon size={17} aria-hidden="true" />
                  {choice.label}
                </button>
                {disabled ? (
                  <InfoTooltip
                    label={`Why ${choice.label} is unavailable`}
                    title={choice.label}
                    icon={<Info size={17} aria-hidden="true" />}
                    escapeOverflow
                    preferTopLayer
                    items={[
                      {
                        title: 'Action unavailable',
                        description: choice.problems.length
                          ? choice.problems.join(' • ')
                          : 'A status operation is being saved.',
                      },
                    ]}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {common && action === 'deactivate' ? (
        <ReasonModal
          {...common}
          tone="danger"
          reasonOptions={ADMIN_PRODUCT_DEACTIVATION_REASONS}
          value={reason}
          fieldName="productDeactivationReason"
          fieldLabel="Reason for deactivation"
          placeholder="Explain why this product is being deactivated..."
          maxLength={1000}
          error={
            !reason.trim()
              ? 'Reason is required.'
              : reason.trim().length > 1000
                ? 'Use at most 1000 characters.'
                : ''
          }
          onValueChange={setReason}
        />
      ) : common && action === 'delete' ? (
        <ConfirmationModal
          eyebrow={common.eyebrow}
          title={common.title}
          text={common.description}
          confirmLabel={common.confirmLabel}
          cancelLabel={common.cancelLabel}
          destructive
          confirmIconLeft={<Trash2 size={17} aria-hidden="true" />}
          cancelIconLeft={<X size={17} aria-hidden="true" />}
          isLoading={busy}
          closeOnBackdrop={!busy}
          closeOnEscape={!busy}
          onCancel={common.onCancel}
          onConfirm={common.onConfirm}
        />
      ) : common && action === 'publish' ? (
        <ReasonModal
          {...common}
          withoutReason
          tone="accent"
          details={
            <div className={css.publicationDetails}>
              <strong>Sections with unpublished changes</strong>

              <ul>
                {(detail.unpublishedSections ?? []).map((section) => {
                  const Icon =
                    section === 'Product data'
                      ? Package
                      : section === 'Characteristics'
                        ? ClipboardList
                        : FileText;

                  const fields = changes.filter(
                    (change) => change.section === section
                  );

                  return (
                    <li key={section}>
                      <span
                        className={css.publicationTabIcon}
                        aria-hidden="true"
                      >
                        <Icon size={18} />
                      </span>

                      <div>
                        <strong>{section}</strong>
                        {fields.length ? (
                          <span>
                            {' '}
                            ({fields.map((change) => change.label).join(', ')})
                          </span>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          }
        />
      ) : common && action ? (
        <ReasonModal
          {...common}
          withoutReason
          tone={action === 'reactivate' ? 'reactivation' : 'accent'}
        />
      ) : null}
    </div>
  );
}
