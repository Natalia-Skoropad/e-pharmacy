'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Boxes } from 'lucide-react';

import { PRODUCT_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { formatAmount } from '@e-pharmacy/utils/money';

import {
  CountLabel,
  DataTable,
  EntityTableCell,
  EntityTableCellSkeleton,
  formatInitials,
  TableDateTime,
  TableHeaderTitle,
  type DataTableColumn,
} from '@e-pharmacy/ui/data-display';

import {
  DateFilter,
  RowsPerPageSelect,
  SelectField,
} from '@e-pharmacy/ui/forms';

import { PaginationView } from '@e-pharmacy/ui/navigation';
import { FilterDrawer } from '@e-pharmacy/ui/overlays';
import { FiltersButton, TextActionButton } from '@e-pharmacy/ui/primitives';
import { ProductStatusBadges, StatusBadge } from '@e-pharmacy/ui/statistics';
import { ProductRequestCategoryLabel } from '@e-pharmacy/ui/cabinet';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import { getAdminClientProducts } from '@/lib/api/browser/admin-clients.api';
import { getAdminProductCategories } from '@/lib/api/browser/admin-products.api';

import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';
import { buildAdminProductDetailPath } from '@/lib/products/admin-products-paths';

import {
  buildAdminClientProductsPath,
  changeAdminClientProductsOwner,
  DEFAULT_CLIENT_PRODUCTS_STATE,
  parseAdminClientProductsSegments,
  type AdminClientProductsState,
} from '@/lib/clients/admin-client-products-path';

import { PharmacyOwnerSearch } from '@/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch';

import { ClientPurchasedProductSearch } from './ClientPurchasedProductSearch';

import css from '../AdminClientPharmaciesTab/AdminClientPharmaciesTab.module.css';

//===================================================================

type Response = Awaited<ReturnType<typeof getAdminClientProducts>>;
type Product = Response['items'][number];

//===================================================================

export function AdminClientProductsTab({
  clientId,
  canViewOwners,
  canViewProducts,
}: Readonly<{
  clientId: string;
  canViewOwners: boolean;
  canViewProducts: boolean;
}>) {
  const pathname = usePathname();

  const state = useMemo(() => {
    const base = `/admin/clients/${clientId}/products`;

    return pathname.startsWith(`${base}/`)
      ? parseAdminClientProductsSegments(
          pathname.slice(base.length + 1).split('/')
        )
      : DEFAULT_CLIENT_PRODUCTS_STATE;
  }, [pathname, clientId]);

  const navigate = (next: AdminClientProductsState) => {
    const path = buildAdminClientProductsPath(clientId, next);

    if (path !== pathname) window.history.pushState(null, '', path);
  };

  const change = (next: Partial<AdminClientProductsState>) =>
    navigate({ ...state, ...next, page: 1 });

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [retry, setRetry] = useState(0);

  const [snapshot, setSnapshot] = useState<{
    key: string;
    data: Response | null;
    error: boolean;
  } | null>(null);

  const [directory, setDirectory] = useState<Awaited<
    ReturnType<typeof getAdminProductCategories>
  > | null>(null);

  const query = useMemo(
    () => ({
      ownerId: state.ownerId || undefined,
      productId: state.productId || undefined,
      category: state.category || undefined,
      status: state.status === 'all' ? undefined : state.status,
      dateFrom: state.dateFrom || undefined,
      dateTo: state.dateTo || undefined,
      page: state.page,
      perPage: state.perPage,
    }),
    [state]
  );

  const key = `${clientId}:${JSON.stringify(query)}:${retry}`;
  const current = snapshot?.key === key ? snapshot : null;
  const data = current?.data;

  useEffect(() => {
    const controller = new AbortController();

    void getAdminClientProducts(clientId, query, { signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;

        setSnapshot({ key, data: response, error: false });

        if (response.page !== state.page)
          window.history.replaceState(
            null,
            '',

            buildAdminClientProductsPath(clientId, {
              ...state,
              page: response.page,
            })
          );
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setSnapshot({ key, data: null, error: true });
      });

    return () => controller.abort();
  }, [clientId, query, key, state]);

  useEffect(() => {
    if (!canViewProducts) return;

    const controller = new AbortController();

    void getAdminProductCategories({ signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) setDirectory(response);
      })
      .catch(() => {
        /* Historical category names remain available. */
      });

    return () => controller.abort();
  }, [canViewProducts]);

  const icons = useMemo(
    () =>
      new Map(
        (directory ?? []).map((category) => [category.slug, category.icon])
      ),
    [directory]
  );

  const columns = useMemo<DataTableColumn<Product>[]>(() => {
    const link = (item: Product, text: string) =>
      canViewProducts && item.currentProductExists ? (
        <TextActionButton
          className={css.breakableName}
          href={buildAdminProductDetailPath(item.productId)}
        >
          {text}
        </TextActionButton>
      ) : (
        <span className={css.breakableName}>{text}</span>
      );

    return [
      {
        key: 'firstOrderDate',
        width: '60px',
        title: <TableHeaderTitle parts={['First', 'addition']} />,
        render: (item) => <TableDateTime value={item.firstOrderDate} />,
      },
      {
        key: 'productId',
        width: '90px',
        title: <TableHeaderTitle parts={['Product', 'ID']} />,
        render: (item) => link(item, item.productId),
      },
      {
        key: 'article',
        width: '90px',
        title: <TableHeaderTitle parts={['Product', 'article']} />,
        render: (item) => link(item, item.article),
      },
      {
        key: 'name',
        width: '210px',
        title: <TableHeaderTitle parts={['Product', 'name']} />,
        skeleton: <EntityTableCellSkeleton photoSize={30} />,

        render: (item) => (
          <EntityTableCell
            name={item.name}
            href={
              canViewProducts && item.currentProductExists
                ? buildAdminProductDetailPath(item.productId)
                : undefined
            }
            photo={{
              src: getProductRequestImageSrc(item.photoUrl ?? undefined),
              alt: `${item.name} photo`,
              fallback: formatInitials(item.name, 'P'),
              size: 30,
            }}
          />
        ),
      },
      {
        key: 'category',
        width: '150px',
        title: <TableHeaderTitle parts={['Product', 'category']} />,

        render: (item) =>
          item.category ? (
            <ProductRequestCategoryLabel
              name={item.category.name}
              icon={icons.get(item.category.slug)}
            />
          ) : (
            '—'
          ),
      },
      {
        key: 'quantity',
        title: <TableHeaderTitle parts={['Purchased', 'quantity']} />,
        width: '80px',
        render: (item) => item.quantity,
      },
      {
        key: 'amount',
        title: <TableHeaderTitle parts={['Purchased', 'amount, ₴']} />,
        width: '80px',
        render: (item) => formatAmount(item.totalAmount) ?? '0.00',
      },
      {
        key: 'ordersCount',
        title: <TableHeaderTitle parts={['Orders', 'count']} />,
        width: '80px',
        render: (item) => item.ordersCount,
      },
      {
        key: 'status',
        title: <TableHeaderTitle parts={['Product', 'status']} />,

        render: (item) =>
          item.currentStatus ? (
            <ProductStatusBadges
              status={item.currentStatus}
              presentation={PRODUCT_STATUS_PRESENTATION[item.currentStatus]}
              hasUnpublishedChanges={item.hasUnpublishedChanges}
            />
          ) : (
            '—'
          ),
      },
    ];
  }, [canViewProducts, icons]);

  const filterCount = [
    state.ownerId,
    state.productId,
    state.category,
    state.status !== 'all',
    state.dateFrom || state.dateTo,
  ].filter(Boolean).length;

  const categories = data?.categories ?? [];

  const categoryOptions = [
    { value: '', label: 'All categories' },

    ...categories.map((category) => ({
      value: category.slug,
      label: category.name,

      content: (
        <ProductRequestCategoryLabel
          name={category.name}
          icon={icons.get(category.slug)}
        />
      ),
    })),

    ...(state.category &&
    !categories.some((category) => category.slug === state.category)
      ? [{ value: state.category, label: state.category }]
      : []),
  ];

  return (
    <div className={css.page}>
      <ProfileSectionHeader
        title="Purchased products"
        description="Products in this client's successful orders across all pharmacies or a selected pharmacy owner."
        icon={<Boxes size={21} aria-hidden="true" />}
      />

      <section
        className={css.card}
        aria-label="Purchased product search and filters"
      >
        <div className={css.searchGrid}>
          <PharmacyOwnerSearch
            value={state.ownerId}
            disabled={!canViewOwners}
            onChange={(ownerId) =>
              navigate(changeAdminClientProductsOwner(state, ownerId))
            }
          />

          <ClientPurchasedProductSearch
            key={`${clientId}:${state.ownerId}`}
            clientId={clientId}
            ownerId={state.ownerId || undefined}
            value={state.productId}
            onChange={(productId) => change({ productId })}
          />

          <div className={css.searchAction}>
            <FiltersButton
              className={css.filterButton}
              activeCount={filterCount}
              controlsId="admin-client-products-filters"
              isExpanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            />
          </div>
        </div>
      </section>

      <section className={css.card} aria-label="Purchased products list">
        <div className={css.toolbar}>
          <RowsPerPageSelect
            id="admin-client-products-rows"
            value={state.perPage}
            onChange={(perPage) => change({ perPage })}
          />

          {!current?.error && (
            <CountLabel
              className={css.countLabel}
              shown={data?.items.length ?? 0}
              total={data?.total ?? 0}
              label="products"
              fullWidthOnMobile
            />
          )}
        </div>

        {current?.error ? (
          <ProfileResourceState
            variant="error"
            title="Purchased products could not be loaded"
            description="Please try again to view this client's purchased products."
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={() => setRetry((value) => value + 1)}
          />
        ) : (
          <>
            <DataTable
              ariaLabel="Purchased products"
              columns={columns}
              items={data?.items ?? []}
              getItemKey={(item) => item.id}
              isLoading={!current}
              minWidth={960}
              labels={{
                loading: 'Loading purchased products...',
                empty: 'No successful-order products match the filters.',
              }}
            />

            {data && data.totalPages > 1 && (
              <PaginationView
                currentPage={data.page}
                totalPages={data.totalPages}
                onPageChange={(page) => navigate({ ...state, page })}
              />
            )}
          </>
        )}
      </section>

      {drawerOpen && (
        <FilterDrawer
          id="admin-client-products-filters"
          eyebrow="Purchased products"
          hasActiveFilters={filterCount > 0}
          onClose={() => setDrawerOpen(false)}
          onReset={() => {
            navigate({
              ...DEFAULT_CLIENT_PRODUCTS_STATE,
              perPage: state.perPage,
            });

            setDrawerOpen(false);
          }}
        >
          <DateFilter
            id="admin-client-products-first-order"
            label="First order date"
            value={{ from: state.dateFrom, to: state.dateTo }}
            minDate={data?.availableFirstOrderDates[0]}
            maxDate={data?.availableFirstOrderDates.at(-1)}
            availableDates={data?.availableFirstOrderDates ?? []}
            disabled={!data?.availableFirstOrderDates.length}
            isActive={Boolean(state.dateFrom || state.dateTo)}
            applyOnSubmit
            applyLabel="Apply"
            onChange={(range) =>
              change({ dateFrom: range.from, dateTo: range.to })
            }
          />

          <SelectField
            id="admin-client-products-category"
            label="Product category"
            value={state.category}
            options={categoryOptions}
            isActive={Boolean(state.category)}
            onChange={(category) => change({ category })}
          />

          <SelectField<AdminClientProductsState['status']>
            id="admin-client-products-status"
            label="Product status"
            value={state.status}
            options={[
              { value: 'all', label: 'All statuses' },

              ...(['active', 'blocked'] as const).map((status) => ({
                value: status,
                label: PRODUCT_STATUS_PRESENTATION[status].label,

                content: (
                  <StatusBadge {...PRODUCT_STATUS_PRESENTATION[status]} />
                ),
              })),
            ]}
            isActive={state.status !== 'all'}
            onChange={(status) => change({ status })}
          />
        </FilterDrawer>
      )}
    </div>
  );
}
