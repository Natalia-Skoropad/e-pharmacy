'use client';

import { useMemo, useState } from 'react';

import {
  Ban,
  ShieldCheck,
  UserCog,
  UserRoundPlus,
  UsersRound,
} from 'lucide-react';

import { isApiError } from '@e-pharmacy/api-client/transport';

import { CountLabel } from '@e-pharmacy/ui/data-display';
import { RowsPerPageSelect } from '@e-pharmacy/ui/forms';
import { PageHeader } from '@e-pharmacy/ui/layout';
import { PaginationView } from '@e-pharmacy/ui/navigation';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';
import { ProfileResourceState } from '@e-pharmacy/ui/profile';
import { FiltersButton } from '@e-pharmacy/ui/primitives';

import {
  StatsCard,
  StatsGrid,
  StatsLoadingSkeleton,
} from '@e-pharmacy/ui/statistics';

import { getAdminPharmacyOwners } from '@/lib/api/browser/admin-pharmacy-owners.api';

import {
  buildAdminPharmacyOwnerListApiParams,
  buildAdminPharmacyOwnersListUrl,
  type AdminPharmacyOwnersListUrlState,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import { useOwnerRegistry } from '@/lib/pharmacy-owners/use-owner-registry';

import { useAdminPharmacyOwnerNavigationBadge } from '@/providers/AdminPharmacyOwnerNavigationBadgeProvider';

import { PharmacyOwnerSearch } from '../PharmacyOwnerSearch/PharmacyOwnerSearch';
import { PharmacyOwnersFiltersDrawer } from '../PharmacyOwnersFiltersDrawer/PharmacyOwnersFiltersDrawer';
import { PharmacyOwnersTable } from '../PharmacyOwnersTable/PharmacyOwnersTable';

import css from './PharmacyOwnersPageContent.module.css';

//===================================================================

type PharmacyOwnersPageContentProps = Readonly<{
  initialState: AdminPharmacyOwnersListUrlState;
}>;

//===================================================================

function getOwnersErrorMessage(error: unknown): string {
  if (!isApiError(error)) {
    return 'Pharmacy owners could not be loaded. Please try again.';
  }

  if (error.transportCode === 'NETWORK_ERROR') {
    return 'Could not reach the server. Check your connection and try again.';
  }

  if (error.transportCode === 'TIMEOUT') {
    return 'The request took too long. Please try again.';
  }

  if (error.transportCode === 'INVALID_RESPONSE') {
    return 'The server returned an unexpected pharmacy owners response. Refresh the data and try again.';
  }

  if (error.httpStatus === 403) {
    return 'You do not have permission to view pharmacy owners.';
  }

  if (error.httpStatus && error.httpStatus >= 500) {
    return 'Pharmacy owners are temporarily unavailable. Please try again later.';
  }

  return 'Pharmacy owners could not be loaded. Please try again.';
}

//===================================================================

function loadOwners(
  state: AdminPharmacyOwnersListUrlState,
  signal: AbortSignal
) {
  return getAdminPharmacyOwners(buildAdminPharmacyOwnerListApiParams(state), {
    signal,
  });
}

//===================================================================

export function PharmacyOwnersPageContent({
  initialState,
}: PharmacyOwnersPageContentProps) {
  const {
    state,
    data,
    isLoading,
    listError,
    navigate,
    retry,
    changePage,
    changeRowsPerPage,
  } = useOwnerRegistry({
    scopeKey: 'pharmacy-owners',
    initialState,
    buildUrl: buildAdminPharmacyOwnersListUrl,
    load: loadOwners,
    getErrorMessage: getOwnersErrorMessage,
  });

  const {
    statistics,
    statisticsError,
    retry: retryStatistics,
  } = useAdminPharmacyOwnerNavigationBadge();

  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const hasDateFilters = Boolean(state.registeredFrom || state.registeredTo);

  const hasActiveFilters = Boolean(
    state.search || state.status !== 'all' || hasDateFilters
  );

  const activeFiltersCount = [
    Boolean(state.search),
    state.status !== 'all',
    hasDateFilters,
  ].filter(Boolean).length;

  const resetFilters = () => {
    navigate({
      search: '',
      status: 'all',
      registeredFrom: '',
      registeredTo: '',
      page: 1,
      perPage: state.perPage,
    });
  };

  const analytics = useMemo(
    () => [
      {
        key: 'all' as const,
        title: 'All owners',
        value: statistics?.all,
        tone: 'purple' as const,
        icon: <UsersRound size={26} aria-hidden="true" />,
        status: 'all' as const,
      },
      {
        key: 'new' as const,
        title: 'New',
        value: statistics?.new,
        tone: 'blue' as const,
        icon: <UserRoundPlus size={26} aria-hidden="true" />,
        status: 'new' as const,
      },
      {
        key: 'active' as const,
        title: 'Active',
        value: statistics?.active,
        tone: 'green' as const,
        icon: <ShieldCheck size={26} aria-hidden="true" />,
        status: 'active' as const,
      },
      {
        key: 'blocked' as const,
        title: 'Blocked',
        value: statistics?.blocked,
        tone: 'red' as const,
        icon: <Ban size={26} aria-hidden="true" />,
        status: 'blocked' as const,
      },
    ],
    [statistics]
  );

  const hasFatalListError = Boolean(listError && !data);

  return (
    <main className={css.page} aria-labelledby="pharmacy-owners-page-title">
      <section
        className={css.card}
        aria-labelledby="pharmacy-owners-page-title"
      >
        <PageHeader
          title={
            <span className={css.titleWithHelp}>
              Pharmacy Owners
              <InfoTooltip
                label="About Pharmacy Owners"
                title="Pharmacy Owners"
                icon={<UserCog size={20} aria-hidden="true" />}
                items={[
                  {
                    title: 'New',
                    description:
                      'A newly registered owner whose first pharmacy has not been activated yet.',
                    icon: <UserRoundPlus size={17} aria-hidden="true" />,
                  },
                  {
                    title: 'Active',
                    description:
                      'An owner with active access to the pharmacy cabinet. Owner status is separate from each pharmacy moderation status.',
                    icon: <ShieldCheck size={17} aria-hidden="true" />,
                  },
                  {
                    title: 'Blocked',
                    description:
                      'An owner whose account access has been deactivated by Admin.',
                    icon: <Ban size={17} aria-hidden="true" />,
                  },
                ]}
              />
            </span>
          }
          titleId="pharmacy-owners-page-title"
          icon={<UserCog size={23} aria-hidden="true" />}
        />

        <div className={css.statisticsBlock}>
          {statistics ? (
            <StatsGrid
              className={css.statistics}
              columns={4}
              tabletColumns={2}
              ariaLabel="Pharmacy owner status statistics"
            >
              {analytics.map((item) => (
                <StatsCard
                  key={item.key}
                  title={item.title}
                  value={item.value ?? 0}
                  tone={item.tone}
                  icon={item.icon}
                  className={
                    state.status === item.status ? css.activeCard : undefined
                  }
                  href={buildAdminPharmacyOwnersListUrl({
                    ...state,
                    status: state.status === item.status ? 'all' : item.status,
                    page: 1,
                  })}
                  ariaLabel={
                    state.status === item.status
                      ? `Clear ${item.title.toLowerCase()} pharmacy owner filter`
                      : `Filter pharmacy owners by ${item.title.toLowerCase()}`
                  }
                />
              ))}
            </StatsGrid>
          ) : statisticsError ? (
            <ProfileResourceState
              variant="error"
              title="Owner statistics could not be loaded"
              description={statisticsError}
              retryLabel="Try again"
              sideActionOnDesktop
              onRetry={retryStatistics}
            />
          ) : (
            <StatsLoadingSkeleton
              count={4}
              columns={4}
              tabletColumns={2}
              label="Loading owner status statistics"
            />
          )}
        </div>
      </section>

      {hasFatalListError ? (
        <section className={css.card} aria-label="Pharmacy owners error">
          <ProfileResourceState
            variant="error"
            title="Pharmacy owners could not be loaded"
            description={listError}
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={retry}
          />
        </section>
      ) : (
        <>
          <section
            className={css.card}
            aria-labelledby="pharmacy-owners-search-title"
          >
            <h2
              className={css.visuallyHidden}
              id="pharmacy-owners-search-title"
            >
              Pharmacy owners search and filters
            </h2>

            <div className={css.searchGrid}>
              <PharmacyOwnerSearch
                value={state.search}
                disabled={isLoading && !data}
                onChange={(ownerId) => {
                  navigate({ ...state, search: ownerId, page: 1 });
                }}
              />

              <div className={css.searchAction}>
                <FiltersButton
                  activeCount={activeFiltersCount}
                  controlsId="pharmacy-owners-filters-panel"
                  isExpanded={isFiltersOpen}
                  className={css.filterButton}
                  onClick={() => setIsFiltersOpen(true)}
                />
              </div>
            </div>
          </section>

          <section className={css.card} aria-label="Pharmacy owners table">
            <div className={css.toolbar}>
              <div className={css.rowsControl}>
                <RowsPerPageSelect
                  id="pharmacy-owners-rows-per-page"
                  value={state.perPage}
                  disabled={isLoading && !data}
                  onChange={changeRowsPerPage}
                />
              </div>

              {isLoading || (data && !listError) ? (
                <CountLabel
                  className={css.countLabel}
                  shown={isLoading ? 0 : (data?.items.length ?? 0)}
                  total={isLoading ? 0 : (data?.total ?? 0)}
                  label="owners"
                  fullWidthOnMobile
                />
              ) : null}
            </div>

            <PharmacyOwnersTable
              owners={data?.items ?? []}
              isLoading={isLoading}
              emptyMessage={
                hasActiveFilters
                  ? 'No pharmacy owners match the selected filters.'
                  : 'No pharmacy owners have registered yet.'
              }
            />

            {data && !listError ? (
              <PaginationView
                currentPage={data.page}
                totalPages={data.totalPages}
                disabled={isLoading}
                ariaLabel="Pharmacy owners pagination"
                onPageChange={changePage}
              />
            ) : null}
          </section>
        </>
      )}

      {isFiltersOpen && !hasFatalListError ? (
        <PharmacyOwnersFiltersDrawer
          state={state}
          hasActiveFilters={hasActiveFilters}
          minDate={data?.earliestCreatedAt ?? undefined}
          onChange={navigate}
          onReset={resetFilters}
          onClose={() => setIsFiltersOpen(false)}
        />
      ) : null}
    </main>
  );
}

export default PharmacyOwnersPageContent;
