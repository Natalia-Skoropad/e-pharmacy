'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';

import {
  PackageSearch,
  Star,
  Plus,
  FilePlus2,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

import { Button, FiltersButton } from '@e-pharmacy/ui/primitives';
import { LinkButton, PaginationView } from '@e-pharmacy/ui/navigation';
import { CountLabel } from '@e-pharmacy/ui/data-display';
import { ProfileResourceState } from '@e-pharmacy/ui/profile';

import {
  StatsLoadingSkeleton,
  StatsCard,
  StatsGrid,
  StatusBadge,
} from '@e-pharmacy/ui/statistics';

import {
  DateFilter,
  RowsPerPageSelect,
  SelectField,
} from '@e-pharmacy/ui/forms';

import { FilterDrawer } from '@e-pharmacy/ui/overlays';
import { ProductRequestCategoryLabel } from '@e-pharmacy/ui/cabinet';
import { PageHeader } from '@e-pharmacy/ui/layout';

import { PRODUCT_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import type { AdminProductListResponse } from '@e-pharmacy/types/products';
import type { ProductCategoryReference } from '@e-pharmacy/types/reference-data';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { canAdmin } from '@/lib/permissions/can-admin';

import { useScopedAdminProductStatistics } from '@/providers/AdminProductStatisticsProvider';
import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import {
  getAdminProducts,
  getAdminProductCategoryOptions,
} from '@/lib/api/browser/admin-products.api';

import {
  adminProductQuery,
  buildAdminProductsPath,
  countProductFilters,
  DEFAULT_PRODUCT_FILTERS,
  DEFAULT_PRODUCT_PAGINATION,
  parseAdminProductsPath,
  type ProductFilters,
  type ProductPagination,
} from '@/lib/products/admin-products-paths';

import { ADMIN_ROUTES } from '@/lib/routes';
import { getAdminPharmacyRegistryOwnerOptions } from '@/lib/api/browser/admin-pharmacy-registry.api';
import { ADMIN_PHARMACY_RATINGS } from '@/lib/pharmacies/admin-pharmacy';

import { PharmacyOwnerSearch } from '@/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch';
import { PharmacySearch } from '@/components/pharmacies/PharmacySearch/PharmacySearch';

import { AdminProductSearch } from './AdminProductSearch';
import { AdminProductsTable } from './AdminProductsTable';

import registry from '../product-requests/AdminProductRequestsList.module.css';
import css from './AdminProductsList.module.css';
import ratingStyles from '../pharmacies/PharmaciesFiltersDrawer/PharmaciesFiltersDrawer.module.css';

//===============================================================

const STAT_CARDS = [
  { status: 'new', key: 'new', title: 'New', tone: 'blue', icon: FilePlus2 },
  {
    status: 'active',
    key: 'active',
    title: 'Active',
    tone: 'green',
    icon: CheckCircle2,
  },
  {
    status: 'blocked',
    key: 'blocked',
    title: 'Blocked',
    tone: 'red',
    icon: XCircle,
  },
] as const;

//===============================================================

function navigate(
  filters: ProductFilters,
  pagination: ProductPagination,
  replace = false
) {
  const next = buildAdminProductsPath(filters, pagination);

  if (window.location.pathname === next) return;
  if (replace) window.history.replaceState(null, '', next);
  else window.history.pushState(null, '', next);
}

//===============================================================

type Resource<T> = Readonly<{ key: string; value: T | null }>;

//===============================================================

export function AdminProductsList() {
  const pathname = usePathname();
  const { access } = useAdminAuthorization();
  const mayViewPharmacies = canAdmin(access, ADMIN_PERMISSIONS.pharmacies.view);
  const mayViewOwners = canAdmin(access, ADMIN_PERMISSIONS.pharmacyOwners.view);
  const mayCreate = canAdmin(access, ADMIN_PERMISSIONS.products.create);

  const { filters, pagination } = useMemo(
    () =>
      parseAdminProductsPath(
        pathname.slice(ADMIN_ROUTES.PRODUCTS.length).split('/').filter(Boolean)
      ),
    [pathname]
  );

  const forbiddenScope = Boolean(
    (filters.pharmacyId && !mayViewPharmacies) ||
    (filters.ownerId && !mayViewOwners)
  );

  const selectedPharmacyId = filters.pharmacyId;

  const loadScopedOwnerOptions = useCallback(
    (
      params: Readonly<{ search?: string; limit?: number; page?: number }>,
      options?: Readonly<{ signal?: AbortSignal }>
    ) =>
      getAdminPharmacyRegistryOwnerOptions(
        { ...params, pharmacyId: selectedPharmacyId },
        options
      ),
    [selectedPharmacyId]
  );

  const params = useMemo(
    () => adminProductQuery(filters, pagination),
    [filters, pagination]
  );

  const scopeKey = buildAdminProductsPath({ ...filters, productId: '' });

  const searchScope = useMemo(
    () =>
      adminProductQuery(
        parseAdminProductsPath(
          scopeKey
            .slice(ADMIN_ROUTES.PRODUCTS.length)
            .split('/')
            .filter(Boolean)
        ).filters,
        DEFAULT_PRODUCT_PAGINATION
      ),
    [scopeKey]
  );

  const categoryScopeKey = buildAdminProductsPath({
    ...filters,
    category: '',
  });

  const categoryScope = useMemo(
    () =>
      adminProductQuery(
        parseAdminProductsPath(
          categoryScopeKey
            .slice(ADMIN_ROUTES.PRODUCTS.length)
            .split('/')
            .filter(Boolean)
        ).filters,
        DEFAULT_PRODUCT_PAGINATION
      ),
    [categoryScopeKey]
  );

  const [listRetry, setListRetry] = useState(0);

  const {
    statistics,
    loading: statisticsLoading,
    retry: retryStatistics,
  } = useScopedAdminProductStatistics(
    filters.ownerId,
    filters.pharmacyId,
    !forbiddenScope
  );

  const [categoryRetry, setCategoryRetry] = useState(0);

  const [list, setList] = useState<Resource<AdminProductListResponse> | null>(
    null
  );

  const [categories, setCategories] = useState<Resource<
    readonly ProductCategoryReference[]
  > | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const listKey = `${pathname}|${listRetry}`;
  const categoryKey = `${categoryScopeKey}|${categoryRetry}`;

  useEffect(() => {
    if (forbiddenScope) return;

    const controller = new AbortController();

    void getAdminProducts(params, { signal: controller.signal })
      .then((value) => {
        if (controller.signal.aborted || window.location.pathname !== pathname)
          return;

        if (value.page !== pagination.page) {
          navigate(filters, { ...pagination, page: value.page }, true);
          return;
        }

        setList({ key: listKey, value });
      })
      .catch(() => {
        if (!controller.signal.aborted) setList({ key: listKey, value: null });
      });

    return () => controller.abort();
  }, [forbiddenScope, params, pathname, filters, pagination, listKey]);

  useEffect(() => {
    if (!drawerOpen || forbiddenScope) return;

    const controller = new AbortController();

    void getAdminProductCategoryOptions(categoryScope, {
      signal: controller.signal,
    })
      .then((value) => {
        if (!controller.signal.aborted)
          setCategories({ key: categoryKey, value });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setCategories({ key: categoryKey, value: null });
      });

    return () => controller.abort();
  }, [categoryKey, categoryScope, drawerOpen, forbiddenScope]);

  const changeFilters = (next: ProductFilters) =>
    navigate(next, { ...pagination, page: 1 });

  const activeCount = countProductFilters(filters);
  const hasActiveFilters = activeCount > 0;
  const data = !forbiddenScope && list?.key === listKey ? list.value : null;
  const loading = !forbiddenScope && list?.key !== listKey;
  const listError = !forbiddenScope && !loading && !data;

  const directory =
    !forbiddenScope && categories?.key === categoryKey
      ? categories.value
      : null;

  const categoryOptions = [
    { value: '', label: 'All categories' },

    ...(directory ?? []).map((item) => ({
      value: item.slug,
      label: item.name,

      content: (
        <ProductRequestCategoryLabel name={item.name} icon={item.icon} />
      ),
    })),

    ...(filters.category &&
    !directory?.some((item) => item.slug === filters.category)
      ? [
          {
            value: filters.category,
            label: `Selected category (${filters.category})`,
          },
        ]
      : []),
  ];

  return (
    <main className={registry.page} aria-labelledby="admin-products-title">
      <section
        className={registry.heroCard}
        aria-labelledby="admin-products-title"
      >
        <PageHeader
          title="Products"
          titleId="admin-products-title"
          icon={<PackageSearch size={23} aria-hidden="true" />}
        />

        {(mayViewOwners || mayViewPharmacies) && (
          <div className={css.scopeGrid}>
            {mayViewOwners && (
              <PharmacyOwnerSearch
                key={`owner-search:${filters.pharmacyId}`}
                requireOwnerForPharmacy
                loadOptions={
                  mayViewPharmacies && selectedPharmacyId
                    ? loadScopedOwnerOptions
                    : undefined
                }
                value={filters.ownerId}
                onChange={(ownerId) => {
                  if (ownerId === filters.ownerId) return;

                  changeFilters({ ...filters, ownerId, pharmacyId: '' });
                }}
              />
            )}

            {mayViewPharmacies && (
              <PharmacySearch
                key={`pharmacy-search:${filters.ownerId}`}
                disabled={!mayViewOwners || !filters.ownerId}
                id="products-pharmacy-search"
                ownerId={filters.ownerId || undefined}
                value={filters.pharmacyId}
                onChange={(pharmacyId) => {
                  if (mayViewOwners && filters.ownerId)
                    changeFilters({ ...filters, pharmacyId });
                }}
              />
            )}
          </div>
        )}

        {!forbiddenScope && (
          <div className={registry.requestStatistics}>
            {statisticsLoading ? (
              <StatsLoadingSkeleton
                count={3}
                columns={3}
                tabletColumns={2}
                label="Loading product statistics"
              />
            ) : statistics ? (
              <StatsGrid
                columns={3}
                tabletColumns={2}
                ariaLabel="Product statistics"
              >
                {STAT_CARDS.map(({ status, key, title, tone, icon: Icon }) => (
                  <StatsCard
                    key={status}
                    title={title}
                    value={statistics[key]}
                    tone={tone}
                    icon={<Icon size={26} aria-hidden="true" />}
                    className={
                      filters.status === status
                        ? registry.activeCard
                        : undefined
                    }
                    ariaLabel={`Filter products by ${title}`}
                    onClick={() =>
                      changeFilters({
                        ...filters,
                        status: filters.status === status ? 'all' : status,
                      })
                    }
                  />
                ))}
              </StatsGrid>
            ) : (
              <ProfileResourceState
                variant="error"
                title="Product statistics could not be loaded"
                description="The product statistics are temporarily unavailable."
                retryLabel="Try again"
                sideActionOnDesktop
                onRetry={retryStatistics}
              />
            )}
          </div>
        )}
      </section>

      <section
        className={registry.heroCard}
        aria-label="Search and filter products"
      >
        <div className={`${registry.searchGrid} ${registry.scopedSearchGrid}`}>
          {forbiddenScope ? (
            <Button
              variant="secondary"
              onClick={() =>
                changeFilters({ ...filters, pharmacyId: '', ownerId: '' })
              }
            >
              Clear restricted scope
            </Button>
          ) : (
            <AdminProductSearch
              key={scopeKey}
              value={filters.productId}
              relatedFilters={searchScope}
              onChange={(productId) => changeFilters({ ...filters, productId })}
            />
          )}
          <div className={registry.searchAction}>
            <FiltersButton
              activeCount={activeCount}
              controlsId="admin-products-filters"
              isExpanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className={registry.filterButton}
            />
          </div>
        </div>
      </section>

      <section className={registry.tableCard} aria-label="Products table">
        <div className={`${registry.toolbar} ${css.toolbar}`}>
          <div className={registry.rowsControl}>
            <RowsPerPageSelect
              id="products-rows-per-page"
              value={pagination.perPage}
              onChange={(perPage) => navigate(filters, { page: 1, perPage })}
            />
          </div>

          <CountLabel
            className={registry.countLabel}
            shown={data?.items.length ?? 0}
            total={data?.total ?? 0}
            label="products"
            fullWidthOnMobile
          />

          {mayCreate && (
            <LinkButton
              className={css.createButton}
              href={`${ADMIN_ROUTES.PRODUCTS}/new`}
              size="md"
              iconLeft={<Plus size={17} aria-hidden="true" />}
            >
              Create product
            </LinkButton>
          )}
        </div>

        {forbiddenScope ? (
          <p role="alert">
            You do not have permission to filter by the selected owner or
            pharmacy. Clear the scope to view products.
          </p>
        ) : listError ? (
          <ProfileResourceState
            variant="error"
            title="Products are temporarily unavailable"
            description="Products are temporarily unavailable. Please try again."
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={() => setListRetry((v) => v + 1)}
          />
        ) : null}

        {!forbiddenScope && (
          <AdminProductsTable
            items={data?.items ?? []}
            loading={loading}
            singlePharmacy={Boolean(filters.pharmacyId)}
            emptyMessage={
              listError
                ? 'Products are temporarily unavailable.'
                : hasActiveFilters
                  ? 'No products found for the selected filters.'
                  : 'No products yet.'
            }
          />
        )}

        {!forbiddenScope && (
          <PaginationView
            currentPage={data?.page ?? 1}
            totalPages={Math.max(1, data?.totalPages ?? 1)}
            ariaLabel="Products pagination"
            onPageChange={(page) => navigate(filters, { ...pagination, page })}
          />
        )}
      </section>

      {drawerOpen && (
        <FilterDrawer
          id="admin-products-filters"
          eyebrow="Products"
          hasActiveFilters={activeCount > 0}
          onClose={() => setDrawerOpen(false)}
          onReset={() => {
            changeFilters(DEFAULT_PRODUCT_FILTERS);
            setDrawerOpen(false);
          }}
        >
          <DateFilter
            id="products-created-date"
            label="Created date"
            value={filters.created}
            isActive={Boolean(filters.created.from || filters.created.to)}
            applyOnSubmit
            applyLabel="Apply"
            onChange={(created) => changeFilters({ ...filters, created })}
          />

          <SelectField
            id="products-category"
            label="Product category"
            value={filters.category}
            options={categoryOptions}
            disabled={!directory}
            isActive={Boolean(filters.category)}
            onChange={(category) => changeFilters({ ...filters, category })}
          />

          {!forbiddenScope && categories?.key === categoryKey && !directory ? (
            <div role="alert">
              <p>Product categories could not be loaded.</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setCategoryRetry((v) => v + 1)}
              >
                Try again
              </Button>
            </div>
          ) : null}

          <SelectField<ProductFilters['status']>
            id="products-status"
            label="Product status"
            value={filters.status}
            options={[
              { value: 'all', label: 'All statuses' },

              ...(['new', 'active', 'blocked'] as const).map((status) => ({
                value: status,
                label: PRODUCT_STATUS_PRESENTATION[status].label,

                content: (
                  <StatusBadge {...PRODUCT_STATUS_PRESENTATION[status]} />
                ),
              })),
            ]}
            isActive={filters.status !== 'all'}
            onChange={(status) => changeFilters({ ...filters, status })}
          />

          <SelectField<ProductFilters['rating']>
            id="products-rating"
            label="Rating"
            value={filters.rating}
            options={[
              { value: 'all', label: 'All ratings' },
              ...ADMIN_PHARMACY_RATINGS.map((rating) => ({
                value: rating,
                label: rating,

                content: (
                  <span className={ratingStyles.ratingOption}>
                    <span
                      className={ratingStyles.ratingIcon}
                      aria-hidden="true"
                    >
                      <Star size={15} fill="currentColor" />
                    </span>
                    <span>{rating}</span>
                  </span>
                ),
              })),
            ]}
            isActive={filters.rating !== 'all'}
            onChange={(rating) => changeFilters({ ...filters, rating })}
          />
        </FilterDrawer>
      )}
    </main>
  );
}
