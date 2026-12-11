'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import {
  Building2,
  Boxes,
  PackageCheck,
  Package,
  Wallet,
  ChartNoAxesCombined,
} from 'lucide-react';

import type {
  AdminProductPharmacies,
  AdminProductPharmacyRow,
} from '@e-pharmacy/types/products';

import { PHARMACY_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { formatAmount } from '@e-pharmacy/utils/money';

import {
  DataTable,
  TableDateTime,
  TableHeaderTitle,
  CountLabel,
  formatInitials,
  type DataTableColumn,
} from '@e-pharmacy/ui/data-display';

import { RowsPerPageSelect } from '@e-pharmacy/ui/forms';
import { PaginationView } from '@e-pharmacy/ui/navigation';
import { ProductEditorSection } from '@e-pharmacy/ui/product-editor';
import { TableImagePreview } from '@e-pharmacy/ui/media';
import { TextActionButton, Button } from '@e-pharmacy/ui/primitives';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  StatsGrid,
  StatsCard,
  StatsLoadingSkeleton,
  StatusBadge,
  PharmacyBlockSourceBadge,
} from '@e-pharmacy/ui/statistics';

import {
  getAdminProductPharmacies,
  getAdminProductPharmacyOptions,
} from '@/lib/api/browser/admin-products.api';

import {
  buildAdminProductDetailPath,
  buildAdminProductPharmaciesPath,
  parseAdminProductPharmaciesPath,
} from '@/lib/products/admin-products-paths';

import { buildAdminPharmacyDetailUrl } from '@/lib/pharmacies/admin-pharmacy-url';
import { buildAdminPharmacyOwnerDetailUrl } from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { PharmacyOwnerSearch } from '@/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch';
import { PharmacySearch } from '@/components/pharmacies/PharmacySearch/PharmacySearch';

import registry from '../product-requests/AdminProductRequestsList.module.css';
import css from './AdminProductsList.module.css';

//===============================================================

export function canViewAdminProductPharmacies(
  access: Parameters<typeof canAdmin>[0]
) {
  return [
    ADMIN_PERMISSIONS.products.view,
    ADMIN_PERMISSIONS.pharmacyOwners.view,
    ADMIN_PERMISSIONS.pharmacies.view,
    ADMIN_PERMISSIONS.orders.view,
  ].every((permission) => canAdmin(access, permission));
}

//===============================================================

const columns: DataTableColumn<AdminProductPharmacyRow>[] = [
  {
    key: 'addedAt',
    title: <TableHeaderTitle parts={['Date', 'added']} />,
    render: (row) => <TableDateTime value={row.addedAt} />,
  },
  {
    key: 'owner',
    title: <TableHeaderTitle parts={['Pharmacy', 'owner']} />,

    render: (row) => (
      <TextActionButton
        className={css.breakableLink}
        href={buildAdminPharmacyOwnerDetailUrl(row.ownerId)}
      >
        {row.ownerName ?? row.ownerId}
      </TextActionButton>
    ),
  },
  {
    key: 'photo',
    title: <TableHeaderTitle parts={['Pharmacy', 'photo']} />,

    render: (row) => (
      <TableImagePreview
        src={row.imageUrl ?? undefined}
        alt={`${row.name} photo`}
        fallback={formatInitials(row.name, 'P')}
        size={34}
      />
    ),
  },
  {
    key: 'id',
    title: <TableHeaderTitle parts={['Pharmacy', 'ID']} />,
    width: '110px',

    render: (row) => (
      <TextActionButton
        className={css.breakableLink}
        href={buildAdminPharmacyDetailUrl(row.id)}
      >
        {row.id}
      </TextActionButton>
    ),
  },
  {
    key: 'name',
    title: <TableHeaderTitle parts={['Pharmacy', 'name']} />,

    render: (row) => (
      <TextActionButton
        className={css.breakableLink}
        href={buildAdminPharmacyDetailUrl(row.id)}
      >
        {row.name}
      </TextActionButton>
    ),
  },
  { key: 'region', title: 'Region', render: (row) => row.region || '—' },
  { key: 'settlement', title: 'City', render: (row) => row.settlement || '—' },
  { key: 'address', title: 'Address', render: (row) => row.address || '—' },
  {
    key: 'status',
    title: <TableHeaderTitle parts={['Pharmacy', 'status']} />,

    render: (row) => (
      <div className={css.productPharmacyStatus}>
        <StatusBadge {...PHARMACY_STATUS_PRESENTATION[row.status]} />

        <PharmacyBlockSourceBadge
          status={row.status}
          blockSource={row.blockSource ?? undefined}
        />

        {row.reviewState === 'changes_requested' &&
        ['on_verification', 'on_moderation', 'on_reactivation'].includes(
          row.status
        ) ? (
          <StatusBadge label="Needs changes" tone="neutral" />
        ) : null}
      </div>
    ),
  },
  {
    key: 'availability',
    title: <TableHeaderTitle parts={['Product', 'availability']} />,

    render: (row) => (
      <StatusBadge
        label={row.sellable ? 'Available' : 'Unavailable'}
        tone={row.sellable ? 'success' : 'neutral'}
      />
    ),
  },
  {
    key: 'price',
    title: <TableHeaderTitle parts={['Current', 'price, ₴']} />,
    render: (row) => formatAmount(row.price) ?? '—',
  },
  { key: 'stock', title: 'In stock', render: (row) => row.stock },
  { key: 'reserved', title: 'Reserved', render: (row) => row.reserved },
  { key: 'available', title: 'Available', render: (row) => row.available },
  {
    key: 'orders',
    title: <TableHeaderTitle parts={['Successful', 'orders']} />,
    render: (row) => row.ordersCount,
  },
  {
    key: 'sold',
    title: <TableHeaderTitle parts={['Products', 'sold']} />,
    render: (row) => row.soldQuantity,
  },
  {
    key: 'sales',
    title: <TableHeaderTitle parts={['Sales', 'amount, ₴']} />,
    render: (row) => formatAmount(row.salesAmount) ?? '—',
  },
  {
    key: 'lastOrder',
    title: <TableHeaderTitle parts={['Last successful', 'order date']} />,

    render: (row) =>
      row.lastOrderAt ? <TableDateTime value={row.lastOrderAt} /> : '—',
  },
];

//===============================================================

function InventoryStatistics({
  data,
}: {
  data: AdminProductPharmacies['statistics'];
}) {
  return (
    <StatsGrid
      columns={3}
      tabletColumns={3}
      ariaLabel="Product inventory statistics"
    >
      <StatsCard
        title="Pharmacies"
        value={data.pharmacies}
        tone="blue"
        icon={<Building2 size={26} aria-hidden="true" />}
      />

      <StatsCard
        title="Average price"
        value={
          data.averagePrice === null
            ? '—'
            : `${formatAmount(data.averagePrice) ?? '0.00'} ₴`
        }
        tone="mustard"
        icon={<Wallet size={26} aria-hidden="true" />}
      />

      <StatsCard
        title="Stock quantity"
        value={data.stock}
        tone="purple"
        icon={<Boxes size={26} aria-hidden="true" />}
      />

      <StatsCard
        title="Reserved quantity"
        value={data.reserved}
        tone="orange"
        icon={<PackageCheck size={26} aria-hidden="true" />}
      />

      <StatsCard
        title="Available quantity"
        value={data.available}
        tone="green"
        icon={<Package size={26} aria-hidden="true" />}
      />

      <StatsCard
        title="Stock value"
        value={`${formatAmount(data.stockValue) ?? '0.00'} ₴`}
        tone="blue"
        icon={<ChartNoAxesCombined size={26} aria-hidden="true" />}
      />
    </StatsGrid>
  );
}

//===============================================================

export function AdminProductPharmaciesTab({
  productId,
}: Readonly<{ productId: string }>) {
  const pathname = usePathname();
  const router = useRouter();
  const { access } = useAdminAuthorization();
  const allowed = canViewAdminProductPharmacies(access);
  const base = buildAdminProductDetailPath(productId, 'pharmacies');

  const state = parseAdminProductPharmaciesPath(
    pathname.startsWith(`${base}/`)
      ? pathname.slice(base.length + 1).split('/')
      : []
  );

  const { ownerId, pharmacyId, page, perPage } = state;
  const [retry, setRetry] = useState(0);

  const [snapshot, setSnapshot] = useState<{
    key: string;
    data: AdminProductPharmacies | null;
  } | null>(null);

  const key = `${productId}:${ownerId}:${pharmacyId}:${page}:${perPage}:${retry}:${allowed}`;
  const current = allowed && snapshot?.key === key ? snapshot : null;
  const data = current?.data;

  const navigate = (next: Partial<typeof state>) =>
    router.push(
      buildAdminProductPharmaciesPath(productId, {
        ...state,
        page: 1,
        ...next,
      }),

      { scroll: false }
    );

  const loadPharmacies = useCallback(
    async (search: string, signal: AbortSignal, page = 1) => {
      if (!ownerId) return [];

      const result = await getAdminProductPharmacyOptions(
        { productId, ownerId, search: search || undefined, page, perPage: 20 },
        { signal }
      );

      return result.items;
    },
    [ownerId, productId]
  );

  useEffect(() => {
    if (!allowed) return;

    const controller = new AbortController();

    void getAdminProductPharmacies(
      productId,
      {
        ownerId: ownerId || undefined,
        pharmacyId: pharmacyId || undefined,
        page,
        perPage,
      },
      { signal: controller.signal }
    )
      .then((data) => {
        if (controller.signal.aborted) return;

        if (data.page !== page) {
          router.replace(
            buildAdminProductPharmaciesPath(productId, {
              ownerId,
              pharmacyId,
              page: data.page,
              perPage,
            }),
            { scroll: false }
          );
          return;
        }
        setSnapshot({ key, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSnapshot({ key, data: null });
      });

    return () => controller.abort();
  }, [allowed, productId, ownerId, pharmacyId, page, perPage, key, router]);

  return (
    <ProductEditorSection titleId="product-pharmacies-title">
      <ProfileSectionHeader
        title="Product pharmacies"
        titleId="product-pharmacies-title"
        description="Review inherited inventory in all pharmacies of the owners who selected this product, regardless of pharmacy status. Sales use historical order prices."
        icon={<Building2 size={23} aria-hidden="true" />}
      />

      {!allowed ? (
        <ProfileResourceState
          variant="error"
          title="Permission required"
          description="You need access to products, pharmacies, pharmacy owners and orders."
        />
      ) : (
        <div className={css.scopedProducts}>
          <section
            className={css.scopedSectionCard}
            aria-label="Product pharmacy filters"
          >
            <div className={css.scopeGrid}>
              <PharmacyOwnerSearch
                requireOwnerForPharmacy
                value={ownerId}
                onChange={(value) =>
                  navigate({ ownerId: value, pharmacyId: '' })
                }
              />

              <PharmacySearch
                key={ownerId}
                id="admin-product-pharmacies-search"
                ownerId={ownerId || undefined}
                disabled={!ownerId}
                loadOptions={loadPharmacies}
                value={pharmacyId}
                onChange={(value) => {
                  if (ownerId) navigate({ pharmacyId: value });
                }}
              />
            </div>

            {ownerId ? (
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => navigate({ ownerId: '', pharmacyId: '' })}
                >
                  Reset filters
                </Button>
              </div>
            ) : null}
          </section>

          {data ? (
            <InventoryStatistics data={data.statistics} />
          ) : !current ? (
            <StatsLoadingSkeleton
              count={6}
              columns={3}
              tabletColumns={3}
              label="Loading inventory statistics"
            />
          ) : null}

          <section
            className={css.scopedSectionCard}
            aria-label="Product pharmacies table"
          >
            <div className={registry.toolbar}>
              <div className={registry.rowsControl}>
                <RowsPerPageSelect
                  value={perPage}
                  onChange={(value) => navigate({ perPage: value })}
                />
              </div>

              <CountLabel
                className={registry.countLabel}
                shown={data?.items.length ?? 0}
                total={data?.total ?? 0}
                label="pharmacies"
                fullWidthOnMobile
              />
            </div>

            {current && !data ? (
              <ProfileResourceState
                variant="error"
                title="Product pharmacies could not be loaded"
                description="Please try again. If the issue persists, verify the owner catalog and pharmacy offer links."
                retryLabel="Try again"
                sideActionOnDesktop
                onRetry={() => setRetry((value) => value + 1)}
              />
            ) : (
              <DataTable
                className={css.table}
                columns={columns}
                items={data?.items ?? []}
                isLoading={!current}
                getItemKey={(row) => row.id}
                minWidth={1800}
                ariaLabel="Pharmacies carrying this product"
                labels={{
                  loading: 'Loading product pharmacies...',

                  empty: ownerId
                    ? 'No pharmacies match the selected filters.'
                    : 'No pharmacies have inherited this product yet.',
                }}
              />
            )}

            {data ? (
              <PaginationView
                currentPage={data.page}
                totalPages={Math.max(1, data.totalPages)}
                ariaLabel="Product pharmacies pagination"
                onPageChange={(page) => navigate({ page })}
              />
            ) : null}
          </section>
        </div>
      )}
    </ProductEditorSection>
  );
}
