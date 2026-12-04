'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Boxes, Plus, FilePlus2, CheckCircle2, XCircle } from 'lucide-react';

import { Button, FiltersButton } from '@e-pharmacy/ui/primitives';
import { PaginationView } from '@e-pharmacy/ui/navigation';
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

import type {
  AdminProductListResponse,
  AdminProductStatistics,
} from '@e-pharmacy/types/products';

import type { ProductCategoryReference } from '@e-pharmacy/types/reference-data';

import { ADMIN_ROUTES } from '@/lib/routes';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { canAdmin } from '@/lib/permissions/can-admin';

import {
  getAdminProducts,
  getAdminProductStatistics,
  getAdminProductCategoryOptions,
  getAdminProductPharmacyOptions,
} from '@/lib/api/browser/admin-products.api';

import {
  adminProductQuery,
  buildAdminProductsPath,
  countProductFilters,
  DEFAULT_PRODUCT_FILTERS,
  DEFAULT_PRODUCT_PAGINATION,
  parseAdminProductsPath,
  PRODUCT_PAGE_SIZES,
  type ProductFilters,
  type ProductPagination,
} from '@/lib/products/admin-products-paths';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { PharmacySearch } from '@/components/pharmacies/PharmacySearch/PharmacySearch';

import { AdminProductSearch } from './AdminProductSearch';
import { AdminProductsTable } from './AdminProductsTable';

import registry from '../product-requests/AdminProductRequestsList.module.css';
import css from './AdminProductsList.module.css';

//===============================================================

const STAT_CARDS = [
  {
    status: 'all',
    key: 'total',
    title: 'Total products',
    tone: 'neutral',
    icon: Boxes,
  },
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
  const mayCreate = canAdmin(access, ADMIN_PERMISSIONS.products.create);

  const { filters, pagination } = useMemo(
    () =>
      parseAdminProductsPath(
        pathname.slice(ADMIN_ROUTES.PRODUCTS.length).split('/').filter(Boolean)
      ),
    [pathname]
  );

  const forbiddenScope = Boolean(filters.pharmacyId && !mayViewPharmacies);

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
    categoryId: '',
  });

  const pharmacyScopeKey = buildAdminProductsPath({
    ...filters,
    pharmacyId: '',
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

  const pharmacyScope = useMemo(
    () =>
      adminProductQuery(
        parseAdminProductsPath(
          pharmacyScopeKey
            .slice(ADMIN_ROUTES.PRODUCTS.length)
            .split('/')
            .filter(Boolean)
        ).filters,
        DEFAULT_PRODUCT_PAGINATION
      ),
    [pharmacyScopeKey]
  );

  const loadPharmacyOptions = useCallback(
    async (search: string, signal: AbortSignal, page = 1) => {
      const response = await getAdminProductPharmacyOptions(
        { ...pharmacyScope, page, perPage: 20, search: search || undefined },
        { signal }
      );

      return response.items;
    },
    [pharmacyScope]
  );

  const [listRetry, setListRetry] = useState(0);
  const [statsRetry, setStatsRetry] = useState(0);
  const [categoryRetry, setCategoryRetry] = useState(0);

  const [list, setList] = useState<Resource<AdminProductListResponse> | null>(
    null
  );

  const [stats, setStats] = useState<Resource<AdminProductStatistics> | null>(
    null
  );

  const [categories, setCategories] = useState<Resource<
    readonly ProductCategoryReference[]
  > | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const listKey = `${pathname}|${listRetry}`;
  const statsKey = String(statsRetry);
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
    const controller = new AbortController();

    void getAdminProductStatistics({ signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setStats({ key: statsKey, value });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setStats({ key: statsKey, value: null });
      });

    return () => controller.abort();
  }, [statsKey]);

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
      value: item.id,
      label: item.name,

      content: (
        <ProductRequestCategoryLabel name={item.name} icon={item.icon} />
      ),
    })),

    ...(filters.categoryId &&
    !directory?.some((item) => item.id === filters.categoryId)
      ? [
          {
            value: filters.categoryId,
            label: `Selected category (${filters.categoryId})`,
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
          icon={<Boxes size={23} aria-hidden="true" />}
          actionsLayout="responsive"
          actions={
            mayCreate ? (
              <div className={css.createAction}>
                <Button
                  disabled
                  iconLeft={<Plus size={18} aria-hidden="true" />}
                  aria-describedby="create-product-unavailable"
                >
                  Create product
                </Button>
                <span
                  id="create-product-unavailable"
                  className={css.createHint}
                >
                  Product creation is not available yet.
                </span>
              </div>
            ) : undefined
          }
        />

        <div className={registry.requestStatistics}>
          {stats?.key !== statsKey ? (
            <StatsLoadingSkeleton
              count={4}
              columns={4}
              tabletColumns={2}
              label="Loading product statistics"
            />
          ) : stats.value ? (
            <StatsGrid
              columns={4}
              tabletColumns={2}
              ariaLabel="Product statistics"
            >
              {STAT_CARDS.map(({ status, key, title, tone, icon: Icon }) => (
                <StatsCard
                  key={status}
                  title={title}
                  value={stats.value?.[key] ?? 0}
                  tone={tone}
                  icon={<Icon size={26} aria-hidden="true" />}
                  className={
                    filters.status === status ? registry.activeCard : undefined
                  }
                  ariaLabel={
                    status === 'all'
                      ? 'Clear product status filter'
                      : `Filter products by ${title}`
                  }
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
              description="Product statistics are temporarily unavailable."
              retryLabel="Try again"
              sideActionOnDesktop
              onRetry={() => setStatsRetry((v) => v + 1)}
            />
          )}
        </div>
      </section>

      <section
        className={registry.heroCard}
        aria-label="Search and filter products"
      >
        <div className={`${registry.searchGrid} ${registry.scopedSearchGrid}`}>
          {forbiddenScope ? (
            <Button
              variant="secondary"
              onClick={() => changeFilters({ ...filters, pharmacyId: '' })}
            >
              Clear restricted pharmacy filter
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
        <div className={registry.toolbar}>
          <div className={registry.rowsControl}>
            <RowsPerPageSelect
              id="products-rows-per-page"
              value={pagination.perPage}
              options={PRODUCT_PAGE_SIZES}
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
        </div>

        {forbiddenScope ? (
          <p role="alert">
            You do not have permission to filter by pharmacy. Clear the pharmacy
            filter to view products.
          </p>
        ) : listError ? (
          <ProfileResourceState
            variant="error"
            title="Products could not be loaded"
            description="Products are temporarily unavailable. Please try again."
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={() => setListRetry((v) => v + 1)}
          />
        ) : (
          <AdminProductsTable
            items={data?.items ?? []}
            loading={loading}
            emptyMessage={
              activeCount
                ? 'No products found for the selected filters.'
                : 'No products yet.'
            }
          />
        )}
        {!forbiddenScope && !listError && !loading && (
          <PaginationView
            currentPage={pagination.page}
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
          <SelectField
            id="products-category"
            label="Product category"
            value={filters.categoryId}
            options={categoryOptions}
            disabled={!directory}
            isActive={Boolean(filters.categoryId)}
            onChange={(categoryId) => changeFilters({ ...filters, categoryId })}
          />
          {forbiddenScope ? null : categories?.key !== categoryKey ? (
            <p role="status">Loading product categories...</p>
          ) : !directory ? (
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
          {mayViewPharmacies && (
            <PharmacySearch
              key={pharmacyScopeKey}
              id="products-pharmacy-search"
              loadOptions={loadPharmacyOptions}
              value={filters.pharmacyId}
              onChange={(pharmacyId) =>
                changeFilters({ ...filters, pharmacyId })
              }
            />
          )}

          <SelectField<ProductFilters['addedToPharmacies']>
            id="products-added"
            label="Added to pharmacies"
            value={filters.addedToPharmacies}
            options={[
              { value: 'all', label: 'All products' },
              { value: 'added', label: 'Added' },
              { value: 'not-added', label: 'Not added' },
            ]}
            isActive={filters.addedToPharmacies !== 'all'}
            onChange={(addedToPharmacies) =>
              changeFilters({ ...filters, addedToPharmacies })
            }
          />

          <DateFilter
            id="products-created-date"
            label="Created date"
            value={filters.created}
            isActive={Boolean(filters.created.from || filters.created.to)}
            applyOnSubmit
            applyLabel="Apply"
            onChange={(created) => changeFilters({ ...filters, created })}
          />

          <DateFilter
            id="products-updated-date"
            label="Last update date"
            value={filters.updated}
            isActive={Boolean(filters.updated.from || filters.updated.to)}
            applyOnSubmit
            applyLabel="Apply"
            onChange={(updated) => changeFilters({ ...filters, updated })}
          />
        </FilterDrawer>
      )}
    </main>
  );
}
