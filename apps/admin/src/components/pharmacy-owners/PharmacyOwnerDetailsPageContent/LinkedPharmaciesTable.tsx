'use client';

import { useMemo } from 'react';

import { PHARMACY_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import type { AdminPharmacyOwnerPharmacySummary } from '@e-pharmacy/types/admin';
import { formatAmount } from '@e-pharmacy/utils/money';

import {
  DataTable,
  formatInitials,
  RatingSummary,
  TableDateTime,
  TableHeaderTitle,
  type DataTableColumn,
} from '@e-pharmacy/ui/data-display';

import { TableImagePreview } from '@e-pharmacy/ui/media';
import { TextActionButton } from '@e-pharmacy/ui/primitives';
import { OrderMetricsTooltip } from '@e-pharmacy/ui/overlays';

import {
  StatusBadge,
  PharmacyBlockSourceBadge,
} from '@e-pharmacy/ui/statistics';

import { ADMIN_ROUTES } from '@/lib/routes';

import css from './PharmacyOwnerDetailsPageContent.module.css';

//===================================================================

type LinkedPharmaciesTableProps = Readonly<{
  canViewPharmacies: boolean;
  pharmacies: readonly AdminPharmacyOwnerPharmacySummary[];
  emptyMessage: string;
  isLoading?: boolean;
}>;

//===================================================================

function buildPharmacyDetailsHref(pharmacyId: string): string {
  return `${ADMIN_ROUTES.PHARMACIES}/${encodeURIComponent(pharmacyId)}`;
}

//===================================================================

export function LinkedPharmaciesTable({
  pharmacies,
  canViewPharmacies,
  emptyMessage,
  isLoading = false,
}: LinkedPharmaciesTableProps) {
  const columns = useMemo<
    Array<DataTableColumn<AdminPharmacyOwnerPharmacySummary>>
  >(
    () => [
      {
        key: 'createdAt',
        title: <TableHeaderTitle parts={['Created', 'date']} />,
        render: (pharmacy) => <TableDateTime value={pharmacy.createdAt} />,
      },
      {
        key: 'photo',
        title: <TableHeaderTitle parts={['Pharmacy', 'photo']} />,

        render: (pharmacy) => (
          <TableImagePreview
            src={pharmacy.imageUrl}
            alt={`${pharmacy.name} photo`}
            fallback={formatInitials(pharmacy.name, 'P')}
          />
        ),
      },
      {
        key: 'id',
        title: <TableHeaderTitle parts={['Pharmacy', 'ID']} />,

        render: (pharmacy) =>
          canViewPharmacies ? (
            <TextActionButton
              className={css.breakableLink}
              href={buildPharmacyDetailsHref(pharmacy.id)}
            >
              {pharmacy.id}
            </TextActionButton>
          ) : (
            <span className={css.breakableLink}>{pharmacy.id}</span>
          ),
      },
      {
        key: 'name',
        width: '20%',
        title: <TableHeaderTitle parts={['Pharmacy', 'name']} />,

        render: (pharmacy) =>
          canViewPharmacies ? (
            <TextActionButton
              className={css.breakableName}
              href={buildPharmacyDetailsHref(pharmacy.id)}
            >
              {pharmacy.name}
            </TextActionButton>
          ) : (
            <span className={css.breakableName}>{pharmacy.name}</span>
          ),
      },
      {
        key: 'addedProductsCount',
        title: <TableHeaderTitle parts={['Added', 'products']} />,
        render: (pharmacy) => pharmacy.addedProductsCount,
      },
      {
        key: 'activeClientsCount',
        title: <TableHeaderTitle parts={['Active', 'clients']} />,
        render: (pharmacy) => pharmacy.activeClientsCount,
      },
      {
        key: 'successfulOrdersCount',

        title: (
          <span className={css.tableHeaderWithHelp}>
            <TableHeaderTitle parts={['Orders', 'count']} />
            <OrderMetricsTooltip scope="pharmacy" preferTopLayer />
          </span>
        ),

        render: (pharmacy) => pharmacy.successfulOrdersCount,
      },
      {
        key: 'successfulRevenue',
        title: <TableHeaderTitle parts={['Orders', 'amount, ₴']} />,
        render: (pharmacy) => formatAmount(pharmacy.successfulRevenue) ?? '—',
      },
      {
        key: 'rating',
        title: <TableHeaderTitle parts={['Rating /', 'reviews']} />,

        render: (pharmacy) => (
          <RatingSummary
            rating={pharmacy.rating}
            reviewsCount={pharmacy.reviewsCount}
            size="sm"
          />
        ),
      },
      {
        key: 'status',
        title: <TableHeaderTitle parts={['Pharmacy', 'status']} />,

        render: (pharmacy) => (
          <div style={{ display: 'grid', justifyItems: 'start', gap: 5 }}>
            <StatusBadge {...PHARMACY_STATUS_PRESENTATION[pharmacy.status]} />

            <PharmacyBlockSourceBadge
              status={pharmacy.status}
              blockSource={pharmacy.blockSource}
            />

            {pharmacy.reviewState === 'changes_requested' &&
            ['on_verification', 'on_moderation', 'on_reactivation'].includes(
              pharmacy.status
            ) ? (
              <StatusBadge label="Needs changes" tone="neutral" />
            ) : null}
          </div>
        ),
      },
    ],
    [canViewPharmacies]
  );

  return (
    <DataTable
      columns={columns}
      items={pharmacies}
      getItemKey={(pharmacy) => pharmacy.id}
      isLoading={isLoading}
      minWidth={960}
      ariaLabel="Linked pharmacies"
      labels={{
        loading: 'Loading linked pharmacies...',
        empty: emptyMessage,
      }}
    />
  );
}

export default LinkedPharmaciesTable;
