'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Ban, ShieldCheck, Store, Users, UsersRound } from 'lucide-react';

import { isApiError } from '@e-pharmacy/api-client/transport';

import type {
  AdminClientRegistryQuery,
  AdminClientRegistryResponse,
} from '@e-pharmacy/types/admin';

import { CountLabel } from '@e-pharmacy/ui/data-display';

import {
  RowsPerPageSelect,
  SearchableSelect,
  type RowsPerPageValue,
} from '@e-pharmacy/ui/forms';

import { PageHeader } from '@e-pharmacy/ui/layout';
import { PaginationView } from '@e-pharmacy/ui/navigation';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import { FiltersButton } from '@e-pharmacy/ui/primitives';

import {
  StatsCard,
  StatsGrid,
  StatsLoadingSkeleton,
} from '@e-pharmacy/ui/statistics';

import { getAdminClients } from '@/lib/api/browser/admin-clients.api';

import {
  buildAdminClientsPath,
  buildAdminOwnerClientsPath,
  buildAdminPharmacyClientsPath,
  resolveAdminClientsPath,
  resolveAdminOwnerClientsPath,
  resolveAdminPharmacyClientsPath,
} from '@/lib/clients/admin-clients-paths';

import { ADMIN_ROUTES } from '@/lib/routes';
import { canReuseAdminClientRegistryMetadata } from '@/lib/clients/admin-client-registry-paths';

import { PharmacyOwnerSearch } from '@/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch';
import { PharmacySearch } from '@/components/pharmacies/PharmacySearch/PharmacySearch';

import { AdminClientSearch } from '../AdminClientSearch/AdminClientSearch';
import { AdminClientsFiltersDrawer } from '../AdminClientsFiltersDrawer/AdminClientsFiltersDrawer';
import { AdminClientsTable } from '../AdminClientsTable/AdminClientsTable';

import css from './AdminClientsList.module.css';

//===================================================================

type RegistryFilters = Omit<AdminClientRegistryQuery, 'search'>;

type Resource<T> = Readonly<{
  key: string;
  data: T | null;
  error: string | null;
}> | null;

//===================================================================

function getListErrorMessage(error: unknown): string {
  if (!isApiError(error)) {
    return 'Clients could not be loaded. Please try again.';
  }

  if (error.transportCode === 'NETWORK_ERROR') {
    return 'Could not reach the server. Check your connection and try again.';
  }

  if (error.transportCode === 'TIMEOUT') {
    return 'The request took too long. Please try again.';
  }

  if (error.transportCode === 'INVALID_RESPONSE') {
    return 'The server returned an unexpected clients response. Refresh the data and try again.';
  }

  if (error.httpStatus === 403) {
    return 'You do not have permission to view clients.';
  }

  if (error.httpStatus && error.httpStatus >= 500) {
    return 'Clients are temporarily unavailable. Please try again later.';
  }

  return 'Clients could not be loaded. Please try again.';
}

//===================================================================

function getStatisticsErrorMessage(error: unknown): string {
  if (isApiError(error) && error.httpStatus === 403) {
    return 'You do not have permission to view client statistics.';
  }

  return 'Client status statistics are temporarily unavailable.';
}

//===================================================================

function toQuery(filters: RegistryFilters): AdminClientRegistryQuery {
  return {
    ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
    ...(filters.pharmacyId ? { pharmacyId: filters.pharmacyId } : {}),
    ...(filters.clientId ? { clientId: filters.clientId } : {}),
    ...(filters.status ? { status: filters.status } : {}),

    ...(filters.successfulOrders
      ? { successfulOrders: filters.successfulOrders }
      : {}),

    ...(filters.createdFrom ? { createdFrom: filters.createdFrom } : {}),
    ...(filters.createdTo ? { createdTo: filters.createdTo } : {}),

    page: filters.page ?? 1,
    perPage: filters.perPage ?? 20,
  };
}

//===================================================================

function toScopeQuery(filters: RegistryFilters): AdminClientRegistryQuery {
  return {
    ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
    ...(filters.pharmacyId ? { pharmacyId: filters.pharmacyId } : {}),

    page: 1,
    perPage: 20,
  };
}

//===================================================================

function AdminScopedClientsHeading({
  pharmacyScoped,
}: Readonly<{ pharmacyScoped: boolean }>) {
  return (
    <ProfileSectionHeader
      title="Clients"
      titleId="admin-clients-page-title"
      description={
        pharmacyScoped
          ? 'Review clients associated with this pharmacy.'
          : 'Review clients associated with this pharmacy owner and their pharmacies.'
      }
      icon={<Users size={23} aria-hidden="true" />}
    />
  );
}

//===================================================================

// The outer detail page must confirm parent identity before any client reads.
// Render the same registry layout immediately, with non-interactive controls.
export function AdminScopedClientsLoading(
  scope: Readonly<
    | { ownerId: string; pharmacyId?: never }
    | { ownerId?: never; pharmacyId: string }
  >
) {
  const pathname = usePathname();
  const pharmacyScoped = scope.pharmacyId !== undefined;

  const base =
    scope.pharmacyId !== undefined
      ? buildAdminPharmacyClientsPath(scope.pharmacyId)
      : buildAdminOwnerClientsPath(scope.ownerId);

  const segments = pathname.slice(base.length).split('/').filter(Boolean);

  const resolved =
    scope.pharmacyId !== undefined
      ? resolveAdminPharmacyClientsPath(scope.pharmacyId, segments)
      : resolveAdminOwnerClientsPath(scope.ownerId, segments);

  const perPage =
    resolved.kind === 'registry' ? (resolved.filters.perPage ?? 20) : 20;

  return (
    <div
      className={css.page}
      aria-labelledby="admin-clients-page-title"
      aria-busy="true"
    >
      <section className={css.card} aria-labelledby="admin-clients-page-title">
        <AdminScopedClientsHeading pharmacyScoped={pharmacyScoped} />

        {!pharmacyScoped ? (
          <div className={css.fixedScopeGrid}>
            <SearchableSelect
              id="admin-scoped-clients-pharmacy-loading"
              label="Select pharmacy"
              value=""
              options={[]}
              isLoading
              disabled
              onChange={() => {}}
            />
          </div>
        ) : null}

        <div className={css.statisticsBlock}>
          <StatsLoadingSkeleton
            count={3}
            columns={3}
            tabletColumns={2}
            label="Loading client status statistics"
          />
        </div>
      </section>

      <section
        className={css.card}
        aria-labelledby="admin-clients-search-title"
      >
        <h2 className={css.visuallyHidden} id="admin-clients-search-title">
          Clients search
        </h2>

        <div className={css.searchGrid}>
          <SearchableSelect
            id="admin-clients-search"
            label="Client search"
            value=""
            options={[]}
            isLoading
            disabled
            onChange={() => {}}
          />

          <div className={css.searchAction}>
            <FiltersButton
              activeCount={0}
              disabled
              className={css.filterButton}
              onClick={() => {}}
            />
          </div>
        </div>
      </section>

      <section className={css.card} aria-label="Clients table">
        <div className={css.toolbar}>
          <div className={css.rowsControl}>
            <RowsPerPageSelect
              id="admin-clients-rows-per-page"
              value={perPage as RowsPerPageValue}
              disabled
              onChange={() => {}}
            />
          </div>

          <CountLabel
            className={css.countLabel}
            shown={0}
            total={0}
            label="clients"
            fullWidthOnMobile
          />
        </div>

        <AdminClientsTable
          clients={[]}
          isLoading
          emptyMessage="No clients found yet."
        />
      </section>
    </div>
  );
}

//===================================================================

export function AdminClientsList({
  scopeOwnerId,
  scopePharmacyId,
  allowPharmacySearch = true,
}: Readonly<
  { allowPharmacySearch?: boolean } & (
    | { scopeOwnerId?: string; scopePharmacyId?: undefined }
    | { scopeOwnerId: string; scopePharmacyId: string }
  )
> = {}) {
  const pathname = usePathname();
  const router = useRouter();

  const buildPath = useCallback(
    (filters: RegistryFilters = {}) =>
      scopePharmacyId
        ? buildAdminPharmacyClientsPath(scopePharmacyId, filters)
        : scopeOwnerId
          ? buildAdminOwnerClientsPath(scopeOwnerId, filters)
          : buildAdminClientsPath(filters),
    [scopeOwnerId, scopePharmacyId]
  );

  const filters = useMemo<RegistryFilters>(() => {
    const base = scopePharmacyId
      ? buildAdminPharmacyClientsPath(scopePharmacyId)
      : scopeOwnerId
        ? buildAdminOwnerClientsPath(scopeOwnerId)
        : ADMIN_ROUTES.CLIENTS;

    const segments = pathname.slice(base.length).split('/').filter(Boolean);

    const resolved = scopePharmacyId
      ? resolveAdminPharmacyClientsPath(scopePharmacyId, segments)
      : scopeOwnerId
        ? resolveAdminOwnerClientsPath(scopeOwnerId, segments)
        : resolveAdminClientsPath(segments);

    if (resolved.kind === 'registry') {
      return scopePharmacyId
        ? {
            ...resolved.filters,
            ownerId: scopeOwnerId,
            pharmacyId: scopePharmacyId,
          }
        : resolved.filters;
    }

    // Never fall back to a global query in an embedded registry.
    return {
      ownerId: scopeOwnerId,
      pharmacyId: scopePharmacyId,
      page: 1,
      perPage: 20,
    } satisfies RegistryFilters;
  }, [pathname, scopeOwnerId, scopePharmacyId]);

  const query = useMemo(() => toQuery(filters), [filters]);
  const { ownerId, pharmacyId } = filters;

  const scopeQuery = useMemo(
    () => toScopeQuery({ ownerId, pharmacyId }),
    [ownerId, pharmacyId]
  );

  const [listRetry, setListRetry] = useState(0);
  const [statisticsRetry, setStatisticsRetry] = useState(0);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const listKey = `${pathname}|${scopeOwnerId ?? ''}|${scopePharmacyId ?? ''}|list|${listRetry}`;
  const statisticsKey = `${filters.ownerId ?? ''}|${filters.pharmacyId ?? ''}|stats|${statisticsRetry}`;

  // The list already includes scope statistics and registration-date facets.
  // Only fetch independent scope metadata when a row filter narrows the dates.
  const listStatisticsKey = canReuseAdminClientRegistryMetadata(filters)
    ? statisticsKey
    : null;

  const [listResult, setListResult] =
    useState<Resource<AdminClientRegistryResponse>>(null);

  const [statisticsResult, setStatisticsResult] =
    useState<Resource<AdminClientRegistryResponse>>(null);

  useEffect(() => {
    const controller = new AbortController();

    void getAdminClients(query, { signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;

        if (listStatisticsKey !== null) {
          setStatisticsResult({
            key: listStatisticsKey,
            data: response,
            error: null,
          });
        }

        if (response.page !== (filters.page ?? 1)) {
          router.replace(buildPath({ ...filters, page: response.page }), {
            scroll: false,
          });

          return;
        }

        setListResult({ key: listKey, data: response, error: null });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setListResult({
            key: listKey,
            data: null,
            error: getListErrorMessage(error),
          });

          if (listStatisticsKey !== null) {
            setStatisticsResult({
              key: listStatisticsKey,
              data: null,
              error: getStatisticsErrorMessage(error),
            });
          }
        }
      });

    return () => controller.abort();
  }, [buildPath, filters, listKey, listStatisticsKey, query, router]);

  useEffect(() => {
    if (listStatisticsKey !== null) return;

    const controller = new AbortController();

    void getAdminClients(scopeQuery, { signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) {
          setStatisticsResult({
            key: statisticsKey,
            data: response,
            error: null,
          });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setStatisticsResult({
            key: statisticsKey,
            data: null,
            error: getStatisticsErrorMessage(error),
          });
        }
      });

    return () => controller.abort();
  }, [scopeQuery, statisticsKey, listStatisticsKey]);

  const data = listResult?.key === listKey ? listResult.data : null;
  const listError = listResult?.key === listKey ? listResult.error : null;
  const listLoading = listResult?.key !== listKey;

  const statistics =
    statisticsResult?.key === statisticsKey ? statisticsResult.data : null;

  const statisticsError =
    statisticsResult?.key === statisticsKey ? statisticsResult.error : null;

  const hasDateFilters = Boolean(filters.createdFrom || filters.createdTo);

  const activeDrawerFiltersCount = [
    Boolean(!scopeOwnerId && filters.ownerId),
    Boolean(!scopePharmacyId && filters.pharmacyId),
    Boolean(filters.clientId),
    Boolean(filters.status),
    Boolean(filters.successfulOrders),
    hasDateFilters,
  ].filter(Boolean).length;

  const hasActiveFilters = Boolean(
    (!scopeOwnerId && filters.ownerId) ||
    (!scopePharmacyId && filters.pharmacyId) ||
    filters.clientId ||
    filters.status ||
    filters.successfulOrders ||
    filters.createdFrom ||
    filters.createdTo
  );

  const hasFatalListError = Boolean(listError && !data);

  const navigate = (nextFilters: RegistryFilters) => {
    const nextPath = buildPath(nextFilters);

    if (nextPath !== pathname) {
      router.push(nextPath, { scroll: false });
    }
  };

  const resetFilters = () => {
    navigate({
      ownerId: scopeOwnerId,
      pharmacyId: scopePharmacyId,
      perPage: filters.perPage ?? 20,
      page: 1,
    });
  };

  const Container = scopeOwnerId ? 'div' : 'main';

  return (
    <Container className={css.page} aria-labelledby="admin-clients-page-title">
      <section className={css.card} aria-labelledby="admin-clients-page-title">
        {scopeOwnerId ? (
          <AdminScopedClientsHeading
            pharmacyScoped={Boolean(scopePharmacyId)}
          />
        ) : (
          <PageHeader
            title={
              <span className={css.titleWithHelp}>
                Clients
                <InfoTooltip
                  label="About clients"
                  title="Clients"
                  icon={<UsersRound size={20} aria-hidden="true" />}
                  items={[
                    {
                      title: 'Registered clients',
                      description:
                        'The global registry includes all ordinary client accounts, even if they have not placed any orders yet.',
                      icon: <UsersRound size={17} aria-hidden="true" />,
                    },
                    {
                      title: 'Walk-in client',
                      description:
                        'Walk-in clients are shown together with all other clients, but their status cannot be changed.',
                      icon: <Store size={17} aria-hidden="true" />,
                    },
                  ]}
                />
              </span>
            }
            titleId="admin-clients-page-title"
            icon={<Users size={23} aria-hidden="true" />}
          />
        )}

        {!scopePharmacyId ? (
          <div className={scopeOwnerId ? css.fixedScopeGrid : css.scopeGrid}>
            {!scopeOwnerId ? (
              <PharmacyOwnerSearch
                requireOwnerForPharmacy
                value={filters.ownerId ?? ''}
                onChange={(ownerId) =>
                  navigate({
                    ownerId: ownerId || undefined,
                    pharmacyId: undefined,
                    clientId: undefined,
                    status: filters.status,
                    successfulOrders: filters.successfulOrders,
                    createdFrom: filters.createdFrom,
                    createdTo: filters.createdTo,
                    page: 1,
                    perPage: filters.perPage,
                  })
                }
              />
            ) : null}

            <PharmacySearch
              key={filters.ownerId || ''}
              value={filters.pharmacyId ?? ''}
              ownerId={filters.ownerId}
              label="Select pharmacy"
              statisticsScope
              disabled={!filters.ownerId || !allowPharmacySearch}
              onChange={(pharmacyId) =>
                navigate({
                  ...filters,
                  pharmacyId: pharmacyId || undefined,
                  clientId: undefined,
                  page: 1,
                })
              }
            />
          </div>
        ) : null}

        <div className={css.statisticsBlock}>
          {statistics ? (
            <StatsGrid
              className={css.statistics}
              columns={3}
              tabletColumns={2}
              ariaLabel="Client status statistics"
            >
              <StatsCard
                title="Total clients"
                value={statistics.statistics.total}
                tone="purple"
                icon={<UsersRound size={26} aria-hidden="true" />}
                href={buildPath({
                  ...filters,
                  status: undefined,
                  page: 1,
                })}
                ariaLabel={
                  filters.status
                    ? 'Show all clients'
                    : 'All clients are currently shown'
                }
              />

              <StatsCard
                title="Active clients"
                value={statistics.statistics.active}
                tone="green"
                icon={<ShieldCheck size={26} aria-hidden="true" />}
                className={
                  filters.status === 'active' ? css.activeCard : undefined
                }
                href={buildPath({
                  ...filters,
                  status: filters.status === 'active' ? undefined : 'active',
                  page: 1,
                })}
                ariaLabel={
                  filters.status === 'active'
                    ? 'Clear active client filter'
                    : 'Filter clients by active status'
                }
              />

              <StatsCard
                title="Blocked clients"
                value={statistics.statistics.blocked}
                tone="red"
                icon={<Ban size={26} aria-hidden="true" />}
                className={
                  filters.status === 'blocked' ? css.activeCard : undefined
                }
                href={buildPath({
                  ...filters,
                  status: filters.status === 'blocked' ? undefined : 'blocked',
                  page: 1,
                })}
                ariaLabel={
                  filters.status === 'blocked'
                    ? 'Clear blocked client filter'
                    : 'Filter clients by blocked status'
                }
              />
            </StatsGrid>
          ) : statisticsError ? (
            <ProfileResourceState
              variant="error"
              title="Client statistics could not be loaded"
              description={statisticsError}
              retryLabel="Try again"
              sideActionOnDesktop
              onRetry={() => {
                if (listStatisticsKey !== null) {
                  setListRetry((version) => version + 1);
                } else {
                  setStatisticsRetry((version) => version + 1);
                }
              }}
            />
          ) : (
            <StatsLoadingSkeleton
              count={3}
              columns={3}
              tabletColumns={2}
              label="Loading client status statistics"
            />
          )}
        </div>
      </section>

      <section
        className={css.card}
        aria-labelledby="admin-clients-search-title"
      >
        <h2 className={css.visuallyHidden} id="admin-clients-search-title">
          Clients search
        </h2>

        <div className={css.searchGrid}>
          <AdminClientSearch
            key={`${filters.ownerId ?? ''}:${filters.pharmacyId ?? ''}`}
            value={filters.clientId ?? ''}
            ownerId={filters.ownerId}
            pharmacyId={filters.pharmacyId}
            onChange={(clientId) =>
              navigate({
                ...filters,
                clientId: clientId || undefined,
                page: 1,
              })
            }
          />

          <div className={css.searchAction}>
            <FiltersButton
              activeCount={activeDrawerFiltersCount}
              controlsId="admin-clients-filters-panel"
              isExpanded={isFiltersOpen}
              onClick={() => setIsFiltersOpen(true)}
              className={css.filterButton}
            />
          </div>
        </div>
      </section>

      <section className={css.card} aria-label="Clients table">
        <div className={css.toolbar}>
          <div className={css.rowsControl}>
            <RowsPerPageSelect
              id="admin-clients-rows-per-page"
              value={(filters.perPage ?? 20) as RowsPerPageValue}
              onChange={(perPage) => navigate({ ...filters, perPage, page: 1 })}
            />
          </div>

          {!hasFatalListError ? (
            <CountLabel
              className={css.countLabel}
              shown={data?.items.length ?? 0}
              total={data?.total ?? 0}
              label="clients"
              fullWidthOnMobile
            />
          ) : null}
        </div>

        {hasFatalListError ? (
          <ProfileResourceState
            variant="error"
            title="Clients could not be loaded"
            description={listError ?? 'Clients could not be loaded.'}
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={() => setListRetry((version) => version + 1)}
          />
        ) : (
          <AdminClientsTable
            clients={data?.items ?? []}
            isLoading={listLoading}
            emptyMessage={
              hasActiveFilters
                ? 'No clients found for the selected filters.'
                : 'No clients found yet.'
            }
          />
        )}

        {data ? (
          <PaginationView
            currentPage={data.page}
            totalPages={data.totalPages}
            onPageChange={(page) => navigate({ ...filters, page })}
          />
        ) : null}
      </section>

      {isFiltersOpen ? (
        <AdminClientsFiltersDrawer
          filters={filters}
          hasActiveFilters={hasActiveFilters}
          minDate={statistics?.earliestCreatedAt}
          maxDate={statistics?.availableClientAddedDates.at(-1) ?? null}
          availableDates={statistics?.availableClientAddedDates}
          resetHref={buildPath({
            ownerId: scopeOwnerId,
            pharmacyId: scopePharmacyId,
            perPage: filters.perPage,
            page: 1,
          })}
          onChange={navigate}
          onClose={() => setIsFiltersOpen(false)}
          onReset={resetFilters}
        />
      ) : null}
    </Container>
  );
}
