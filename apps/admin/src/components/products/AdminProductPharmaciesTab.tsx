'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Building2 } from 'lucide-react';

import type {
  AdminProductPharmacies,
  AdminProductPharmacyRow,
} from '@e-pharmacy/types/products';

import { PHARMACY_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { formatAmount } from '@e-pharmacy/utils/money';

import {
  DataTable,
  EntityTableCell,
  EntityTableCellSkeleton,
  TableDateTime,
  TableHeaderTitle,
  CountLabel,
  formatInitials,
  type DataTableColumn,
} from '@e-pharmacy/ui/data-display';

import { RowsPerPageSelect } from '@e-pharmacy/ui/forms';
import { PaginationView } from '@e-pharmacy/ui/navigation';
import { ProductEditorSection } from '@e-pharmacy/ui/product-editor';
import { TextActionButton, FiltersButton } from '@e-pharmacy/ui/primitives';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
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
  DEFAULT_ADMIN_PRODUCT_PHARMACIES_ROUTE,
  countAdminProductPharmacyFilters,
} from '@/lib/products/admin-products-paths';

import { normalizePharmacyLocationSlug } from '@/lib/pharmacies/pharmacy-location-filter-options';
import { buildAdminPharmacyDetailUrl } from '@/lib/pharmacies/admin-pharmacy-url';

import { buildAdminPharmacyOwnerDetailUrl } from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { PharmacyOwnerSearch } from '@/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch';
import { PharmacySearch } from '@/components/pharmacies/PharmacySearch/PharmacySearch';

import { AdminProductPharmaciesFiltersDrawer } from './AdminProductPharmaciesFiltersDrawer';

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
  ].every((permission) => canAdmin(access, permission));
}

//===============================================================

const columns: DataTableColumn<AdminProductPharmacyRow>[] = [
  {
    key: 'addedAt',
    title: <TableHeaderTitle parts={['Date', 'added']} />,
    width: '50px',
    render: (row) => <TableDateTime value={row.addedAt} />,
  },
  {
    key: 'id',
    title: <TableHeaderTitle parts={['Pharm', 'ID']} />,
    width: '80px',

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
    width: '170px',
    skeleton: <EntityTableCellSkeleton photoSize={30} />,

    render: (row) => (
      <EntityTableCell
        name={row.name}
        href={buildAdminPharmacyDetailUrl(row.id)}
        photo={{
          src: row.imageUrl ?? undefined,
          alt: `${row.name} photo`,
          fallback: formatInitials(row.name, 'P'),
          size: 30,
        }}
      />
    ),
  },
  {
    key: 'owner',
    title: <TableHeaderTitle parts={['Pharm', 'owner']} />,
    width: '160px',
    skeleton: <EntityTableCellSkeleton photoSize={30} />,

    render: (row) => (
      <EntityTableCell
        name={row.ownerName ?? row.ownerId}
        href={buildAdminPharmacyOwnerDetailUrl(row.ownerId)}
        photo={{
          src: row.ownerPictureUrl ?? undefined,
          alt: `${row.ownerName ?? row.ownerId} photo`,
          fallback: formatInitials(row.ownerName, 'O'),
          size: 30,
        }}
      />
    ),
  },
  {
    key: 'price',
    title: <TableHeaderTitle parts={['Current', 'price, ₴']} />,
    width: '60px',
    render: (row) => formatAmount(row.price) ?? '—',
  },
  {
    key: 'lastPriceUpdate',
    title: <TableHeaderTitle parts={['Last price', 'update']} />,
    width: '80px',

    render: (row) =>
      row.lastPriceUpdate ? (
        <span
          title={
            row.lastPriceUpdateReconstructed
              ? 'Reconstructed from the original demo stock arrival. The exact price correction time is unavailable.'
              : undefined
          }
        >
          <TableDateTime value={row.lastPriceUpdate} />
        </span>
      ) : (
        '—'
      ),
  },
  {
    key: 'stock',
    title: <TableHeaderTitle parts={['In', 'stock']} />,
    width: '80px',
    render: (row) => row.stock,
  },
  {
    key: 'reserved',
    title: 'Reserved',
    width: '80px',
    render: (row) => row.reserved,
  },
  {
    key: 'available',
    title: 'Available',
    width: '80px',
    render: (row) => row.available,
  },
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
];

//===============================================================

export function AdminProductPharmaciesTab({
  productId,
}: Readonly<{ productId: string }>) {
  const pathname = usePathname();
  const router = useRouter();
  const { access } = useAdminAuthorization();
  const allowed = canViewAdminProductPharmacies(access);
  const base = buildAdminProductDetailPath(productId, 'pharmacies');

  const state = useMemo(
    () =>
      parseAdminProductPharmaciesPath(
        pathname.startsWith(`${base}/`)
          ? pathname.slice(base.length + 1).split('/')
          : []
      ),
    [pathname, base]
  );

  const { ownerId, pharmacyId, page, perPage } = state;
  const [retry, setRetry] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [snapshot, setSnapshot] = useState<{
    key: string;
    data: AdminProductPharmacies | null;
  } | null>(null);

  const key = `${productId}:${pathname}:${retry}:${allowed}`;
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
        status: state.status === 'all' ? undefined : state.status,
        stock: state.stock === 'all' ? undefined : state.stock,
        region: state.region || undefined,
        settlement: state.settlement || undefined,
        dateFrom: state.date.from || undefined,
        dateTo: state.date.to || undefined,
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
              ...state,
              page: data.page,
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
  }, [
    allowed,
    productId,
    ownerId,
    pharmacyId,
    page,
    perPage,
    key,
    router,
    state,
  ]);

  return (
    <ProductEditorSection titleId="product-pharmacies-title">
      <ProfileSectionHeader
        title="Product pharmacies"
        titleId="product-pharmacies-title"
        description="Review the price, stock and sale availability of this product across pharmacies."
        icon={<Building2 size={23} aria-hidden="true" />}
      />

      {!allowed ? (
        <ProfileResourceState
          variant="error"
          title="Permission required"
          description="You need access to products, pharmacies and pharmacy owners."
        />
      ) : (
        <div className={css.scopedProducts}>
          <section
            className={css.scopedSectionCard}
            aria-label="Product pharmacy filters"
          >
            <div
              className={`${css.scopeGrid} ${css.productPharmacyFilterGrid}`}
            >
              <PharmacyOwnerSearch
                requireOwnerForPharmacy
                value={ownerId}
                onChange={(value) =>
                  navigate({
                    ...DEFAULT_ADMIN_PRODUCT_PHARMACIES_ROUTE,
                    ownerId: value,
                    perPage,
                  })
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

              <div className={registry.searchAction}>
                <FiltersButton
                  controlsId="admin-product-pharmacies-filters-panel"
                  isExpanded={filtersOpen}
                  onClick={() => setFiltersOpen(true)}
                  className={registry.filterButton}
                  activeCount={countAdminProductPharmacyFilters(state)}
                />
              </div>
            </div>
          </section>

          {filtersOpen ? (
            <AdminProductPharmaciesFiltersDrawer
              state={state}
              dates={data?.filterOptions.dates ?? []}
              locationOptions={{
                regions: [
                  ...new Set(
                    data?.filterOptions.locations.map((row) => row.region) ?? []
                  ),
                ].sort(),

                settlements: [
                  ...new Set(
                    data?.filterOptions.locations
                      .filter(
                        (row) =>
                          normalizePharmacyLocationSlug(row.region) ===
                            state.region && row.settlement
                      )
                      .map((row) => row.settlement) ?? []
                  ),
                ].sort(),
              }}
              locationsLoading={!current}
              onChange={navigate}
              onReset={() =>
                navigate({
                  ...DEFAULT_ADMIN_PRODUCT_PHARMACIES_ROUTE,
                  perPage,
                })
              }
              onClose={() => setFiltersOpen(false)}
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
                minWidth={980}
                ariaLabel="Pharmacies carrying this product"
                labels={{
                  loading: 'Loading product pharmacies...',

                  empty:
                    countAdminProductPharmacyFilters(state) > 0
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
