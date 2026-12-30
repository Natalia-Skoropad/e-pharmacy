'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2 } from 'lucide-react';

import type { PharmacyLocationRow } from '@e-pharmacy/utils/collections';

import { isApiError } from '@e-pharmacy/api-client/transport';

import { CountLabel } from '@e-pharmacy/ui/data-display';
import { RowsPerPageSelect } from '@e-pharmacy/ui/forms';
import { PaginationView } from '@e-pharmacy/ui/navigation';
import { FiltersButton } from '@e-pharmacy/ui/primitives';
import { StatsLoadingSkeleton } from '@e-pharmacy/ui/statistics';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  getAdminPharmacyOwnerPharmacies,
  getAdminPharmacyOwnerLinkedPharmacyLocations,
} from '@/lib/api/browser/admin-pharmacy-owners.api';

import {
  buildAdminPharmacyOwnerPharmaciesApiParams,
  buildAdminPharmacyOwnerPharmaciesUrl,
  type AdminPharmacyOwnerPharmaciesUrlState,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import {
  createOwnerRequestSlot,
  readOwnerResource,
} from '@/lib/pharmacy-owners/owner-async-operation';

import { useOwnerRegistry } from '@/lib/pharmacy-owners/use-owner-registry';

import { subscribeToOwnerResourceRefresh } from '@/lib/pharmacy-owners/owner-resource-refresh';

import { subscribeToPharmacyModerationRefresh } from '@/lib/pharmacies/pharmacy-moderation-refresh';
import { getPharmacyLocationFilterOptions } from '@/lib/pharmacies/pharmacy-location-filter-options';

import { PharmacySearch } from '../../pharmacies/PharmacySearch/PharmacySearch';
import { PharmacyStatusCards } from '../../pharmacies/PharmacyStatusCards/PharmacyStatusCards';

import { LinkedPharmaciesTable } from './LinkedPharmaciesTable';
import { LinkedPharmaciesFiltersDrawer } from './LinkedPharmaciesFiltersDrawer';

import css from './PharmacyOwnerDetailsPageContent.module.css';

//===================================================================

type LinkedPharmaciesTabProps = Readonly<{
  ownerId: string;
  canViewPharmacies: boolean;
  initialState: AdminPharmacyOwnerPharmaciesUrlState;
}>;

//===================================================================

function getPharmaciesErrorMessage(error: unknown): string {
  if (!isApiError(error)) {
    return 'Linked pharmacies could not be loaded. Please try again.';
  }

  if (error.transportCode === 'NETWORK_ERROR') {
    return 'Could not reach the server. Check your connection and try again.';
  }

  if (error.transportCode === 'TIMEOUT') {
    return 'The request took too long. Please try again.';
  }

  if (error.transportCode === 'INVALID_RESPONSE') {
    return 'The server returned an unexpected linked pharmacies response. Refresh the data and try again.';
  }

  if (error.httpStatus === 403) {
    return 'You do not have permission to view linked pharmacies.';
  }

  if (error.httpStatus === 404) {
    return 'This pharmacy owner no longer exists.';
  }

  if (error.httpStatus && error.httpStatus >= 500) {
    return 'Linked pharmacies are temporarily unavailable. Please try again later.';
  }

  return 'Linked pharmacies could not be loaded. Please try again.';
}

//===================================================================

export function LinkedPharmaciesTab({
  ownerId,
  canViewPharmacies,
  initialState,
}: LinkedPharmaciesTabProps) {
  const buildUrl = useCallback(
    (state: AdminPharmacyOwnerPharmaciesUrlState) =>
      buildAdminPharmacyOwnerPharmaciesUrl(ownerId, state),
    [ownerId]
  );

  const load = useCallback(
    (state: AdminPharmacyOwnerPharmaciesUrlState, signal: AbortSignal) =>
      getAdminPharmacyOwnerPharmacies(
        ownerId,
        buildAdminPharmacyOwnerPharmaciesApiParams(state),
        { signal }
      ),
    [ownerId]
  );

  const {
    state,
    data,
    dataState,
    isLoading,
    listError,
    navigate,
    retry,
    changePage,
    changeRowsPerPage,
  } = useOwnerRegistry({
    scopeKey: ownerId,
    initialState,
    buildUrl,
    load,
    getErrorMessage: getPharmaciesErrorMessage,
  });

  const [locationsVersion, setLocationsVersion] = useState(0);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [locationRequests] = useState(createOwnerRequestSlot);

  const retryLocations = useCallback(() => {
    locationRequests.cancel();
    setLocationsVersion((version) => version + 1);
  }, [locationRequests]);

  useEffect(
    () =>
      subscribeToPharmacyModerationRefresh(() => {
        retry();
        retryLocations();
      }),
    [retry, retryLocations]
  );

  useEffect(
    () =>
      subscribeToOwnerResourceRefresh(ownerId, (resource) => {
        if (resource === 'status') retry();
      }),
    [ownerId, retry]
  );

  const locationsKey = useMemo(
    () => ({ ownerId, version: locationsVersion }),
    [ownerId, locationsVersion]
  );

  const [locationsSnapshot, setLocationsSnapshot] = useState<Readonly<{
    key: typeof locationsKey;
    rows: readonly PharmacyLocationRow[] | null;
    error: string | null;
  }> | null>(null);

  const locations =
    locationsSnapshot?.key === locationsKey ? locationsSnapshot : null;

  // Fetch the lightweight, complete facet set only when the drawer needs it.
  // An empty successful snapshot is valid; an error is retryable.
  useEffect(() => {
    if (!isFiltersOpen || locations) return;

    const request = locationRequests.start();

    void readOwnerResource(
      request,

      (signal) =>
        getAdminPharmacyOwnerLinkedPharmacyLocations(ownerId, { signal }),

      (rows) => setLocationsSnapshot({ key: locationsKey, rows, error: null }),

      () =>
        setLocationsSnapshot({
          key: locationsKey,
          rows: null,
          error: 'Pharmacy locations could not be loaded.',
        })
    );

    return request.cancel;
  }, [isFiltersOpen, locations, locationsKey, ownerId, locationRequests]);

  // The API returns counts for the selected pharmacy (or all owned
  // pharmacies), not for the current status/page/other row filters.
  // Reuse them during same-scope navigation, never across pharmacy changes
  // or explicit refreshes.
  const statistics =
    dataState?.search === state.search ? (data?.statistics ?? null) : null;

  const hasDateFilters = Boolean(state.createdFrom || state.createdTo);

  const hasActiveFilters = Boolean(
    state.search ||
    state.settlement ||
    state.region ||
    state.status !== 'all' ||
    state.rating !== 'all' ||
    hasDateFilters
  );

  const activeFiltersCount = [
    Boolean(state.search),
    Boolean(state.settlement),
    Boolean(state.region),
    state.status !== 'all',
    state.rating !== 'all',
    hasDateFilters,
  ].filter(Boolean).length;

  const resetFilters = () => {
    navigate({
      search: '',
      settlement: '',
      region: '',
      status: 'all',
      createdFrom: '',
      createdTo: '',
      rating: 'all',
      page: 1,
      perPage: state.perPage,
    });
  };

  return (
    <div className={css.linkedPharmaciesStack}>
      <section
        className={css.tabSectionCard}
        aria-labelledby="owner-linked-pharmacies-title"
      >
        <ProfileSectionHeader
          title="Linked pharmacies"
          titleId="owner-linked-pharmacies-title"
          description="Review every pharmacy linked to this owner and narrow the list by pharmacy details, status, rating, or creation date."
          icon={<Building2 size={22} />}
        />

        {listError ? (
          <ProfileResourceState
            variant="error"
            title="Linked pharmacies could not be loaded"
            description={listError}
            sideActionOnDesktop
            retryLabel="Try again"
            onRetry={retry}
          />
        ) : (
          <div className={css.statisticsSection}>
            {statistics ? (
              <PharmacyStatusCards
                statistics={statistics}
                status={state.status}
                onChange={(status) => navigate({ ...state, status, page: 1 })}
              />
            ) : (
              <StatsLoadingSkeleton
                count={6}
                columns={3}
                tabletColumns={3}
                label="Loading pharmacy status statistics"
              />
            )}
          </div>
        )}
      </section>

      <section
        className={css.tabSectionCard}
        aria-label="Search and filter linked pharmacies"
      >
        <div className={css.linkedPharmaciesSearchGrid}>
          <PharmacySearch
            key={ownerId}
            ownerId={ownerId}
            id="owner-linked-pharmacy-search"
            value={state.search}
            disabled={isLoading && !data}
            ownerScoped
            onChange={(pharmacyId) =>
              navigate({ ...state, search: pharmacyId, page: 1 })
            }
          />

          <div className={css.linkedPharmaciesSearchAction}>
            <FiltersButton
              activeCount={activeFiltersCount}
              controlsId="owner-linked-pharmacies-filters-panel"
              isExpanded={isFiltersOpen}
              className={css.linkedPharmaciesFilterButton}
              onClick={() => setIsFiltersOpen(true)}
            />
          </div>
        </div>
      </section>

      {!listError ? (
        <section
          className={css.tabSectionCard}
          aria-label="Linked pharmacies table"
        >
          <div className={css.linkedPharmaciesTableStack}>
            <div className={css.linkedPharmaciesToolbar}>
              <div className={css.linkedPharmaciesRowsControl}>
                <RowsPerPageSelect
                  id="owner-linked-pharmacies-rows-per-page"
                  value={state.perPage}
                  disabled={isLoading && !data}
                  onChange={changeRowsPerPage}
                />
              </div>

              {isLoading || data ? (
                <CountLabel
                  className={css.linkedPharmaciesCountLabel}
                  shown={isLoading ? 0 : (data?.items.length ?? 0)}
                  total={isLoading ? 0 : (data?.total ?? 0)}
                  label="pharmacies"
                  fullWidthOnMobile
                />
              ) : null}
            </div>

            <LinkedPharmaciesTable
              canViewPharmacies={canViewPharmacies}
              pharmacies={data?.items ?? []}
              isLoading={isLoading}
              emptyMessage={
                hasActiveFilters
                  ? 'No linked pharmacies match the selected filters.'
                  : 'No pharmacies are linked to this owner yet.'
              }
            />

            {data ? (
              <PaginationView
                currentPage={data.page}
                totalPages={data.totalPages}
                disabled={isLoading}
                ariaLabel="Linked pharmacies pagination"
                onPageChange={changePage}
              />
            ) : null}
          </div>
        </section>
      ) : null}

      {isFiltersOpen ? (
        <LinkedPharmaciesFiltersDrawer
          state={state}
          locationsLoading={!locations}
          locationsError={locations?.error ?? undefined}
          onRetryLocations={retryLocations}
          locationOptions={getPharmacyLocationFilterOptions(
            locations?.rows ?? [],
            state.settlement,
            state.region
          )}
          hasActiveFilters={hasActiveFilters}
          onChange={navigate}
          onReset={resetFilters}
          onClose={() => setIsFiltersOpen(false)}
        />
      ) : null}
    </div>
  );
}

export default LinkedPharmaciesTab;
