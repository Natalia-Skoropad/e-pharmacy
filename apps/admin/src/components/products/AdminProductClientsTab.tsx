'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Ban, ShieldCheck, Users, UsersRound } from 'lucide-react';

import { useAuth } from '@e-pharmacy/auth/react';
import type { AdminProductClientsResponse } from '@e-pharmacy/types/admin';
import { isApiError } from '@e-pharmacy/api-client/transport';

import { CountLabel } from '@e-pharmacy/ui/data-display';
import { RowsPerPageSelect } from '@e-pharmacy/ui/forms';
import { PaginationView } from '@e-pharmacy/ui/navigation';
import { ProductEditorSection } from '@e-pharmacy/ui/product-editor';
import { FiltersButton } from '@e-pharmacy/ui/primitives';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  StatsCard,
  StatsGrid,
  StatsLoadingSkeleton,
} from '@e-pharmacy/ui/statistics';

import { getAdminProductClients } from '@/lib/api/browser/admin-products.api';

import {
  buildAdminProductDetailPath,
  buildAdminProductClientsPath,
  parseAdminProductClientsPath,
  countAdminProductClientFilters,
  DEFAULT_ADMIN_PRODUCT_CLIENTS_ROUTE,
  type AdminProductClientsRouteState,
} from '@/lib/products/admin-products-paths';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { PharmacyOwnerSearch } from '@/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch';
import { PharmacySearch } from '@/components/pharmacies/PharmacySearch/PharmacySearch';
import { AdminClientSearch } from '@/components/clients/AdminClientSearch/AdminClientSearch';
import { AdminClientsTable } from '@/components/clients/AdminClientsTable/AdminClientsTable';
import { AdminClientsFiltersDrawer } from '@/components/clients/AdminClientsFiltersDrawer/AdminClientsFiltersDrawer';

import registry from '../clients/AdminClientsList/AdminClientsList.module.css';
import css from './AdminProductsList.module.css';

//===============================================================

export function canViewAdminProductClients(
  access: Parameters<typeof canAdmin>[0]
) {
  return [
    ADMIN_PERMISSIONS.products.view,
    ADMIN_PERMISSIONS.clients.view,
    ADMIN_PERMISSIONS.pharmacyOwners.view,
    ADMIN_PERMISSIONS.pharmacies.view,
  ].every((permission) => canAdmin(access, permission));
}

//===============================================================

export function AdminProductClientsTab({
  productId,
}: Readonly<{ productId: string }>) {
  const { access } = useAdminAuthorization();
  const { user } = useAuth();

  return (
    <ProductEditorSection titleId="product-clients-title">
      <ProfileSectionHeader
        title="Clients"
        titleId="product-clients-title"
        description="Review clients who successfully purchased this product across pharmacies or within the selected owner and pharmacy."
        icon={<Users size={23} aria-hidden="true" />}
      />

      {user?.id && canViewAdminProductClients(access) ? (
        <ProductClientsResource
          key={`${user.id}:${productId}`}
          productId={productId}
        />
      ) : (
        <ProfileResourceState
          variant="error"
          title="Permission required"
          description="You need access to products, clients, pharmacy owners and pharmacies."
        />
      )}
    </ProductEditorSection>
  );
}

//===============================================================

function ProductClientsResource({
  productId,
}: Readonly<{ productId: string }>) {
  const pathname = usePathname();
  const router = useRouter();
  const base = buildAdminProductDetailPath(productId, 'clients');

  const state = useMemo(
    () =>
      parseAdminProductClientsPath(
        pathname.startsWith(`${base}/`)
          ? pathname.slice(base.length + 1).split('/')
          : []
      ),
    [pathname, base]
  );

  const { ownerId, pharmacyId, clientId, status, perPage } = state;
  const [retry, setRetry] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [snapshot, setSnapshot] = useState<Readonly<{
    key: string;
    scopeKey: string;
    datesKey: string;
    data: AdminProductClientsResponse | null;
    error?: string;
  }> | null>(null);

  const key = `${productId}:${pathname}:${retry}`;
  const scopeKey = JSON.stringify([productId, ownerId, pharmacyId]);

  // The server's date facet ignores page and date range, but not client/status.
  const datesKey = JSON.stringify([scopeKey, clientId, status]);
  const current = snapshot?.key === key ? snapshot : null;
  const data = current?.data;
  const loading = !current;
  const activeCount = countAdminProductClientFilters(state);

  const navigate = (updates: Partial<AdminProductClientsRouteState>) => {
    const path = buildAdminProductClientsPath(productId, {
      ...state,
      page: 1,
      ...updates,
    });

    if (path !== pathname) router.push(path, { scroll: false });
  };

  const resetState = { ...DEFAULT_ADMIN_PRODUCT_CLIENTS_ROUTE, perPage };

  const resetFilters = () =>
    navigate({
      ...resetState,
      ownerId: undefined,
      pharmacyId: undefined,
      clientId: undefined,
      status: undefined,
      firstOrderFrom: undefined,
      firstOrderTo: undefined,
    });

  useEffect(() => {
    const controller = new AbortController();

    void getAdminProductClients(productId, state, { signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;

        if (response.page !== state.page) {
          router.replace(
            buildAdminProductClientsPath(productId, {
              ...state,
              page: response.page,
            }),
            { scroll: false }
          );

          return;
        }

        setSnapshot({ key, scopeKey, datesKey, data: response });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        setSnapshot({
          key,
          scopeKey,
          datesKey,
          data: null,

          error:
            isApiError(error) && error.httpStatus === 403
              ? 'You do not have permission to view product clients.'
              : 'Please try loading the product clients again.',
        });
      });

    return () => controller.abort();
  }, [key, productId, state, router, scopeKey, datesKey]);

  // Keep metadata for the same scope while paging or filtering, never the old rows.
  const stats =
    snapshot?.scopeKey === scopeKey ? snapshot.data?.statistics : undefined;

  const statusHref = (next?: 'active' | 'blocked') =>
    buildAdminProductClientsPath(productId, {
      ...state,
      status: status === next ? undefined : next,
      page: 1,
    });

  const dates =
    snapshot?.datesKey === datesKey
      ? snapshot.data?.availableFirstOrderDates
      : undefined;

  return (
    <div className={css.scopedProducts}>
      <section
        className={css.scopedSectionCard}
        aria-label="Product client scope"
      >
        <div className={registry.scopeGrid}>
          <PharmacyOwnerSearch
            requireOwnerForPharmacy
            value={ownerId ?? ''}
            onChange={(value) =>
              navigate({
                ownerId: value || undefined,
                pharmacyId: undefined,
                clientId: undefined,
              })
            }
          />

          <PharmacySearch
            key={ownerId ?? ''}
            id="admin-product-clients-pharmacy-search"
            ownerId={ownerId}
            disabled={!ownerId}
            value={pharmacyId ?? ''}
            onChange={(value) => {
              if (ownerId)
                navigate({
                  pharmacyId: value || undefined,
                  clientId: undefined,
                });
            }}
          />
        </div>

        <div className={registry.statisticsBlock}>
          {stats ? (
            <StatsGrid
              columns={3}
              tabletColumns={2}
              ariaLabel="Product client status statistics"
            >
              <StatsCard
                title="Total clients"
                value={stats.total}
                tone="purple"
                icon={<UsersRound size={26} aria-hidden="true" />}
                href={statusHref()}
                ariaLabel="Show all client statuses"
              />

              <StatsCard
                title="Active clients"
                value={stats.active}
                tone="green"
                icon={<ShieldCheck size={26} aria-hidden="true" />}
                href={statusHref('active')}
                ariaLabel={
                  status === 'active'
                    ? 'Clear active client filter'
                    : 'Filter active clients'
                }
                className={
                  status === 'active' ? registry.activeCard : undefined
                }
              />

              <StatsCard
                title="Blocked clients"
                value={stats.blocked}
                tone="red"
                icon={<Ban size={26} aria-hidden="true" />}
                href={statusHref('blocked')}
                ariaLabel={
                  status === 'blocked'
                    ? 'Clear blocked client filter'
                    : 'Filter blocked clients'
                }
                className={
                  status === 'blocked' ? registry.activeCard : undefined
                }
              />
            </StatsGrid>
          ) : loading ? (
            <StatsLoadingSkeleton
              count={3}
              columns={3}
              tabletColumns={2}
              label="Loading product client statistics"
            />
          ) : (
            <ProfileResourceState
              variant="error"
              title="Product client statistics could not be loaded"
              description={
                current?.error ?? 'Client statistics are unavailable.'
              }
            />
          )}
        </div>
      </section>

      <section
        className={css.scopedSectionCard}
        aria-label="Search product clients"
      >
        <div className={registry.searchGrid}>
          <AdminClientSearch
            key={`${productId}:${ownerId ?? ''}:${pharmacyId ?? ''}`}
            productId={productId}
            value={clientId ?? ''}
            ownerId={ownerId}
            pharmacyId={pharmacyId}
            onChange={(value) => navigate({ clientId: value || undefined })}
          />

          <div className={registry.searchAction}>
            <FiltersButton
              className={registry.filterButton}
              activeCount={activeCount}
              controlsId="admin-clients-filters-panel"
              isExpanded={filtersOpen}
              onClick={() => setFiltersOpen(true)}
            />
          </div>
        </div>
      </section>

      <section
        className={css.scopedSectionCard}
        aria-label="Product clients table"
      >
        <div className={registry.toolbar}>
          <div className={registry.rowsControl}>
            <RowsPerPageSelect
              id="admin-product-clients-rows-per-page"
              value={perPage}
              onChange={(value) => navigate({ perPage: value })}
            />
          </div>

          {!current?.error ? (
            <CountLabel
              className={registry.countLabel}
              shown={data?.items.length ?? 0}
              total={data?.total ?? 0}
              label="clients"
              fullWidthOnMobile
            />
          ) : null}
        </div>

        {current?.error ? (
          <ProfileResourceState
            variant="error"
            title="Product clients could not be loaded"
            description={current.error}
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={() => setRetry((value) => value + 1)}
          />
        ) : (
          <AdminClientsTable
            productScoped
            clients={data?.items ?? []}
            isLoading={loading}
            emptyMessage="No clients have successfully purchased this product for the selected filters."
          />
        )}

        {data ? (
          <PaginationView
            currentPage={data.page}
            totalPages={Math.max(1, data.totalPages)}
            onPageChange={(page) => navigate({ page })}
          />
        ) : null}
      </section>

      {filtersOpen ? (
        <AdminClientsFiltersDrawer
          productScoped
          filters={{
            ...state,
            createdFrom: state.firstOrderFrom,
            createdTo: state.firstOrderTo,
          }}
          minDate={dates?.[0]}
          maxDate={dates?.at(-1)}
          availableDates={dates ?? []}
          hasActiveFilters={activeCount > 0}
          resetHref={buildAdminProductClientsPath(productId, resetState)}
          onChange={(next) =>
            navigate({
              status: next.status,
              firstOrderFrom: next.createdFrom,
              firstOrderTo: next.createdTo,
            })
          }
          onReset={resetFilters}
          onClose={() => setFiltersOpen(false)}
        />
      ) : null}
    </div>
  );
}
