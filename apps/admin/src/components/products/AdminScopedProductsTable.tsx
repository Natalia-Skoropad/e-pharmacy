'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';

import { FiltersButton } from '@e-pharmacy/ui/primitives';
import { CountLabel } from '@e-pharmacy/ui/data-display';
import { RowsPerPageSelect } from '@e-pharmacy/ui/forms';
import { PaginationView } from '@e-pharmacy/ui/navigation';
import { ProfileResourceState } from '@e-pharmacy/ui/profile';

import type { ProductCategoryReference } from '@e-pharmacy/types/reference-data';
import type { AdminProductListResponse } from '@e-pharmacy/types/products';

import { isValidObjectId } from '@e-pharmacy/validation/url';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { canAdmin } from '@/lib/permissions/can-admin';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import {
  getAdminProducts,
  getAdminProductCategoryOptions,
} from '@/lib/api/browser/admin-products.api';

import {
  adminScopedProductsBase,
  adminScopedProductQuery,
  buildAdminScopedProductsPath,
  parseAdminScopedProductsPath,
  countProductFilters,
  DEFAULT_PRODUCT_PAGINATION,
  type AdminProductScope as Scope,
  type ProductFilters,
  type ProductPagination,
} from '@/lib/products/admin-products-paths';

import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { PharmacySearch } from '@/components/pharmacies/PharmacySearch/PharmacySearch';

import { AdminProductsTable } from './AdminProductsTable';
import { AdminProductsFiltersDrawer } from './AdminProductsFiltersDrawer';
import { AdminProductSearch } from './AdminProductSearch';

import registry from '../product-requests/AdminProductRequestsList.module.css';
import css from './AdminProductsList.module.css';

//===================================================================

type Resource = Readonly<{
  key: string;
  data: AdminProductListResponse | null;
  error: boolean;
}>;

//===================================================================

function ScopedProductsContent({ ownerId, pharmacyId }: Scope) {
  const pathname = usePathname();
  const { access } = useAdminAuthorization();
  const mayViewPharmacies = canAdmin(access, ADMIN_PERMISSIONS.pharmacies.view);
  const showPharmacySearch = Boolean(ownerId && mayViewPharmacies);

  const scope = useMemo<Scope>(
    () => (ownerId !== undefined ? { ownerId } : { pharmacyId }),
    [ownerId, pharmacyId]
  );

  const base = adminScopedProductsBase(scope);

  const { filters, pagination } = useMemo(
    () =>
      parseAdminScopedProductsPath(
        scope,
        pathname.slice(base.length).split('/').filter(Boolean)
      ),
    [pathname, base, scope]
  );

  const { page, perPage } = pagination;
  const selectedPharmacyId = pharmacyId ?? (filters.pharmacyId || undefined);

  const forbiddenScope = Boolean(
    ownerId && filters.pharmacyId && !mayViewPharmacies
  );

  // This exact scope is also used to restore/validate a selected product.
  const fixedScope = useMemo(
    () => ({ ownerId, pharmacyId: selectedPharmacyId }),
    [ownerId, selectedPharmacyId]
  );

  const params = useMemo(
    () => adminScopedProductQuery(scope, filters, pagination),
    [scope, filters, pagination]
  );

  const searchKey = buildAdminScopedProductsPath(scope, {
    ...filters,
    productId: '',
  });

  const categoryScopeKey = buildAdminScopedProductsPath(scope, {
    ...filters,
    category: '',
  });

  const searchScope = useMemo(
    () =>
      adminScopedProductQuery(
        scope,

        parseAdminScopedProductsPath(
          scope,
          searchKey.slice(base.length).split('/').filter(Boolean)
        ).filters,

        DEFAULT_PRODUCT_PAGINATION
      ),
    [scope, searchKey, base]
  );

  const categoryScope = useMemo(
    () =>
      adminScopedProductQuery(
        scope,

        parseAdminScopedProductsPath(
          scope,
          categoryScopeKey.slice(base.length).split('/').filter(Boolean)
        ).filters,

        DEFAULT_PRODUCT_PAGINATION
      ),
    [scope, categoryScopeKey, base]
  );

  const [retry, setRetry] = useState(0);
  const [resource, setResource] = useState<Resource | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [categoryRetry, setCategoryRetry] = useState(0);

  const [categories, setCategories] = useState<Readonly<{
    key: string;
    value: readonly ProductCategoryReference[] | null;
  }> | null>(null);

  const key = `${pathname}:${retry}`;
  const categoryKey = `${categoryScopeKey}:${categoryRetry}`;

  const navigate = useCallback(
    (nextFilters: ProductFilters, next: ProductPagination, replace = false) => {
      if (window.location.pathname !== pathname) return;

      const href = buildAdminScopedProductsPath(scope, nextFilters, next);

      if (href === pathname) return;
      if (replace) window.history.replaceState(null, '', href);
      else window.history.pushState(null, '', href);
    },
    [pathname, scope]
  );

  const changeFilters = (next: ProductFilters) =>
    navigate(next, { page: 1, perPage });

  const clearMissingProduct = useCallback(
    (productId: string) => {
      if (filters.productId === productId)
        navigate({ ...filters, productId: '' }, { page: 1, perPage }, true);
    },
    [filters, navigate, perPage]
  );

  const activeCount = countProductFilters(filters);

  useEffect(() => {
    if (forbiddenScope) return;

    const controller = new AbortController();

    void getAdminProducts(params, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted || window.location.pathname !== pathname)
          return;

        if (data.page !== page) {
          navigate(filters, { page: data.page, perPage }, true);
          return;
        }

        setResource({ key, data, error: false });
      })
      .catch(() => {
        if (!controller.signal.aborted && window.location.pathname === pathname)
          setResource({ key, data: null, error: true });
      });
    return () => controller.abort();
  }, [key, params, pathname, page, perPage, filters, navigate, forbiddenScope]);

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
  }, [drawerOpen, categoryKey, categoryScope, forbiddenScope]);

  const directory = categories?.key === categoryKey ? categories.value : null;
  const current = resource?.key === key ? resource : null;
  const data = current?.data;

  // A manually supplied pharmacy filter must not bypass view permission.
  if (forbiddenScope)
    return (
      <section className={css.scopedSectionCard} aria-label="Product filters">
        <ProfileResourceState
          variant="error"
          title="Pharmacy filter is unavailable"
          description="You do not have permission to filter by the selected pharmacy."
          retryLabel="Clear pharmacy filter"
          sideActionOnDesktop
          onRetry={() => changeFilters({ ...filters, pharmacyId: '' })}
        />
      </section>
    );

  return (
    <div className={css.scopedProducts}>
      <section className={css.scopedSectionCard} aria-label="Product filters">
        <div
          className={`${registry.searchGrid} ${showPharmacySearch ? '' : registry.scopedSearchGrid}`}
        >
          {showPharmacySearch && (
            <PharmacySearch
              key={ownerId}
              ownerId={ownerId}
              id="owner-products-pharmacy-search"
              ownerScoped
              value={filters.pharmacyId}
              onChange={(nextPharmacyId) => {
                if (nextPharmacyId !== filters.pharmacyId)
                  changeFilters({ ...filters, pharmacyId: nextPharmacyId });
              }}
            />
          )}

          <AdminProductSearch
            key={searchKey}
            value={filters.productId}
            relatedFilters={searchScope}
            fixedScope={fixedScope}
            onMissingSelection={ownerId ? clearMissingProduct : undefined}
            onChange={(productId) => changeFilters({ ...filters, productId })}
          />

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

      <section className={css.scopedSectionCard} aria-label="Products table">
        <div className={registry.toolbar}>
          <div className={registry.rowsControl}>
            <RowsPerPageSelect
              value={perPage}
              onChange={(value) =>
                navigate(filters, { page: 1, perPage: value })
              }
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

        {current?.error ? (
          <ProfileResourceState
            variant="error"
            title="Products are temporarily unavailable"
            description="The product list could not be loaded. Please try again."
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={() => setRetry((value) => value + 1)}
          />
        ) : (
          <AdminProductsTable
            items={data?.items ?? []}
            loading={!current}
            singlePharmacy={Boolean(selectedPharmacyId)}
            emptyMessage={
              activeCount
                ? 'No products found for the selected filters.'
                : pharmacyId
                  ? 'No products linked to this pharmacy yet.'
                  : 'No products linked to this pharmacy owner yet.'
            }
          />
        )}

        {data ? (
          <PaginationView
            currentPage={data.page}
            totalPages={Math.max(1, data.totalPages)}
            ariaLabel="Products pagination"
            onPageChange={(nextPage) =>
              navigate(filters, { page: nextPage, perPage })
            }
          />
        ) : null}
      </section>

      {drawerOpen && (
        <AdminProductsFiltersDrawer
          scoped
          filters={filters}
          directory={directory}
          categoryError={categories?.key === categoryKey && !directory}
          onCategoryRetry={() => setCategoryRetry((value) => value + 1)}
          changeFilters={changeFilters}
          onClose={() => setDrawerOpen(false)}
        />
      )}
    </div>
  );
}

//===================================================================

export function AdminScopedProductsTable(scope: Scope) {
  // Never fall back to an unscoped catalog request if the parent ID is invalid.
  if (!isValidObjectId(scope.ownerId ?? scope.pharmacyId)) return null;

  return (
    <AdminPermissionGate
      permission={ADMIN_PERMISSIONS.products.view}
      fallback={
        <ProfileResourceState
          variant="error"
          title="Products are unavailable"
          description="You do not have permission to view products."
        />
      }
    >
      <Suspense
        fallback={
          <section
            className={css.scopedSectionCard}
            aria-label="Products table"
          >
            <AdminProductsTable
              items={[]}
              loading
              singlePharmacy={Boolean(scope.pharmacyId)}
              emptyMessage="No products yet."
            />
          </section>
        }
      >
        <ScopedProductsContent {...scope} />
      </Suspense>
    </AdminPermissionGate>
  );
}
