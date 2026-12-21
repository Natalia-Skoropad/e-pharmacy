import Link from 'next/link';
import { Clock, ShoppingBag } from 'lucide-react';

import type {
  AdminOrderDetailResponse,
  AdminOrderRelation,
} from '@e-pharmacy/types/admin';

import { ORDER_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { formatTableDateTimeParts } from '@e-pharmacy/utils/date';

import { PageHeader } from '@e-pharmacy/ui/layout';
import { formatInitials } from '@e-pharmacy/ui/data-display';
import { TableImagePreview } from '@e-pharmacy/ui/media';

import {
  OrderRejectionSourceBadge,
  StatusBanner,
} from '@e-pharmacy/ui/statistics';

import { buildAdminClientDetailPath } from '@/lib/clients/admin-clients-paths';
import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';

import { ADMIN_ROUTES } from '@/lib/routes';

import css from './AdminOrderDetailsPageContent.module.css';

//===================================================================

function formatOrderInstant(value: string): string {
  const parts = formatTableDateTimeParts(value);

  return parts ? `${parts.dayMonth} ${parts.year} at ${parts.time}` : '—';
}

//===================================================================

const STATUS_SUMMARY = {
  new: {
    title: 'This order is new',
    message: 'The order is waiting to be taken into work by the pharmacy.',
  },

  in_progress: {
    title: 'This order is in progress',
    message: 'The pharmacy is processing this order.',
  },

  successful: {
    title: 'This order was completed successfully',
    message: 'This order has a final status and can no longer be edited.',
  },

  rejected: {
    title: 'This order was rejected',
    message: 'This order has a final status and can no longer be edited.',
  },
} as const;

//===================================================================

function OrderRelationBadge({
  relation,
  kind,
  canView,
}: Readonly<{
  relation: AdminOrderRelation;
  kind: 'client' | 'pharmacy';
  canView: boolean;
}>) {
  const content = (
    <>
      <TableImagePreview
        src={getProductRequestImageSrc(relation.photoUrl)}
        alt={`${relation.name} photo`}
        fallback={formatInitials(relation.name, kind === 'client' ? 'C' : 'P')}
        size={36}
      />

      <span>
        <small>Selected {kind}</small>
        <strong>{relation.name}</strong>
      </span>
    </>
  );

  if (!relation.exists || !relation.canOpen || !canView)
    return <div className={css.relationBadge}>{content}</div>;

  const href =
    kind === 'client'
      ? buildAdminClientDetailPath(relation.id)
      : `${ADMIN_ROUTES.PHARMACIES}/${relation.id}`;

  return (
    <Link
      className={css.relationBadge}
      href={href}
      prefetch={false}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open ${relation.name} ${kind} details in a new tab`}
    >
      {content}
    </Link>
  );
}

//===================================================================

export function AdminOrderDetailHeader({
  order,
  canViewClient,
  canViewPharmacy,
}: Readonly<{
  order: AdminOrderDetailResponse;
  canViewClient: boolean;
  canViewPharmacy: boolean;
}>) {
  return (
    <section className={`${css.contentCard} ${css.headerCard}`}>
      <div className={css.titleBlock}>
        <PageHeader
          title={`Order ${order.orderNumber}`}
          titleId="admin-order-details-title"
          icon={<ShoppingBag size={23} aria-hidden="true" />}
        />
      </div>

      <div className={css.selectedClient}>
        <OrderRelationBadge
          relation={order.client}
          kind="client"
          canView={canViewClient}
        />
      </div>

      <StatusBanner
        {...ORDER_STATUS_PRESENTATION[order.status]}
        {...STATUS_SUMMARY[order.status]}
        inlineMeta
        labelSupplement={
          <OrderRejectionSourceBadge
            status={order.status}
            rejectedByType={order.rejectedByType}
          />
        }
        headerMeta={
          <span className={css.orderHeaderMeta}>
            <Clock size={16} aria-hidden="true" />
            Created {formatOrderInstant(order.createdAt)}
          </span>
        }
        meta={
          <OrderRelationBadge
            relation={order.pharmacy}
            kind="pharmacy"
            canView={canViewPharmacy}
          />
        }
      />

      {order.status === 'rejected' &&
      (order.rejectionReason || order.rejectedAt) ? (
        <div className={css.rejectionReason}>
          {order.rejectionReason ? (
            <p>
              <strong>Rejection reason:</strong> {order.rejectionReason}
            </p>
          ) : null}

          {order.rejectedAt ? (
            <p>Rejected {formatOrderInstant(order.rejectedAt)}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
