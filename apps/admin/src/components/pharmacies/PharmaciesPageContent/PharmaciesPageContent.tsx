'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  Ban,
  Building2,
  ClipboardCheck,
  Clock3,
  RotateCcw,
  ShieldCheck,
  Store,
} from 'lucide-react';

import { useRouter } from 'next/navigation';

import { isApiError } from '@e-pharmacy/api-client/transport';
import { PHARMACY_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';

import { formatAmount } from '@e-pharmacy/utils/money';
import type { PharmacyLocationRow } from '@e-pharmacy/utils/collections';

import type {
  AdminPharmacyListItem,
  AdminPharmacyListResponse,
  AdminPharmacyStatistics,
} from '@e-pharmacy/types/admin';

import {
  CountLabel,
  DataTable,
  EntityTableCell,
  EntityTableCellSkeleton,
  formatInitials,
  RatingSummary,
  TableDateTime,
  TableHeaderTitle,
  type DataTableColumn,
} from '@e-pharmacy/ui/data-display';

import { RowsPerPageSelect, type RowsPerPageValue } from '@e-pharmacy/ui/forms';
import { PageHeader } from '@e-pharmacy/ui/layout';
import { PaginationView } from '@e-pharmacy/ui/navigation';
import { InfoTooltip, OrderMetricsTooltip } from '@e-pharmacy/ui/overlays';
import { ProfileResourceState } from '@e-pharmacy/ui/profile';
import { FiltersButton, TextActionButton } from '@e-pharmacy/ui/primitives';

import {
  StatsCard,
  StatsGrid,
  StatsLoadingSkeleton,
  StatusBadge,
  PharmacyBlockSourceBadge,
} from '@e-pharmacy/ui/statistics';

import {
  getAdminPharmacies,
  getAdminPharmacySummary,
  getAdminPharmacyLocationRows,
  getAdminPharmacyRegistryOwnerOptions,
} from '@/lib/api/browser/admin-pharmacy-registry.api';

import { subscribeToPharmacyModerationRefresh } from '@/lib/pharmacies/pharmacy-moderation-refresh';
import { getPharmacyLocationFilterOptions } from '@/lib/pharmacies/pharmacy-location-filter-options';

import {
  buildAdminPharmaciesListApiParams,
  buildAdminPharmaciesListUrl,
  buildAdminPharmacyDetailUrl,
  type AdminPharmacyListUrlState,
} from '@/lib/pharmacies/admin-pharmacy-url';

import { buildAdminPharmacyOwnerDetailUrl } from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

// Reuse the Owners registry shell classes: no parallel container CSS.
import shellCss from '@/components/pharmacy-owners/PharmacyOwnersPageContent/PharmacyOwnersPageContent.module.css';
import { PharmacyOwnerSearch } from '@/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch';

import { PharmacySearch } from '../PharmacySearch/PharmacySearch';
import { PharmaciesFiltersDrawer } from '../PharmaciesFiltersDrawer/PharmaciesFiltersDrawer';

import css from './PharmaciesPageContent.module.css';

//===================================================================

type PharmaciesPageContentProps = Readonly<{
  initialState: AdminPharmacyListUrlState;
}>;

type StatusKey = Exclude<AdminPharmacyListUrlState['status'], 'all'>;

//===================================================================

function getListErrorMessage(error: unknown): string {
  if (!isApiError(error))
    return 'Pharmacies could not be loaded. Please try again.';

  if (error.transportCode === 'NETWORK_ERROR')
    return 'Could not reach the server. Check your connection and try again.';

  if (error.transportCode === 'TIMEOUT')
    return 'The request took too long. Please try again.';

  if (error.transportCode === 'INVALID_RESPONSE')
    return 'The server returned an unexpected pharmacies response. Refresh the data and try again.';

  if (error.httpStatus === 403)
    return 'You do not have permission to view pharmacies.';

  if (error.httpStatus && error.httpStatus >= 500)
    return 'Pharmacies are temporarily unavailable. Please try again later.';

  return 'Pharmacies could not be loaded. Please try again.';
}

//===================================================================

function getStatsErrorMessage(error: unknown): string {
  if (isApiError(error) && error.httpStatus === 403)
    return 'You do not have permission to view pharmacy statistics.';

  return 'Pharmacy status statistics are temporarily unavailable.';
}

//===================================================================

function getListKey(state: AdminPharmacyListUrlState): string {
  return buildAdminPharmaciesListUrl(state);
}

//===================================================================

export function PharmaciesPageContent({
  initialState,
}: PharmaciesPageContentProps) {
  const router = useRouter();
  const state = initialState;
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);

  const [allLocationRows, setAllLocationRows] = useState<
    readonly PharmacyLocationRow[] | null
  >(null);

  useEffect(() => {
    if (!isFiltersOpen || allLocationRows !== null) return;

    const controller = new AbortController();

    void getAdminPharmacyLocationRows({ signal: controller.signal })
      .then((rows) => {
        if (!controller.signal.aborted) setAllLocationRows(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAllLocationRows([]);
      });

    return () => controller.abort();
  }, [isFiltersOpen, allLocationRows]);

  const navigate = useCallback(
    (nextState: AdminPharmacyListUrlState) => {
      router.replace(buildAdminPharmaciesListUrl(nextState), { scroll: false });
    },
    [router]
  );

  const [listRetry, setListRetry] = useState(0);
  const [statsRetry, setStatsRetry] = useState(0);

  useEffect(
    () =>
      subscribeToPharmacyModerationRefresh(() => {
        setListRetry((value) => value + 1);
        setStatsRetry((value) => value + 1);
      }),
    []
  );

  const listKey = `${getListKey(state)}|${listRetry}`;

  const [listResult, setListResult] = useState<
    Readonly<{
      key: string;
      data: AdminPharmacyListResponse | null;
      error: string | null;
    }>
  >({ key: '', data: null, error: null });

  const [statsResult, setStatsResult] = useState<Readonly<{
    retry: number;
    data: AdminPharmacyStatistics | null;
    error: string | null;
  }> | null>(null);

  const isLoadingList = listResult.key !== listKey;
  const data = isLoadingList ? null : listResult.data;
  const listError = isLoadingList ? null : listResult.error;

  const statistics =
    statsResult?.retry === statsRetry ? statsResult.data : null;

  const statsError =
    statsResult?.retry === statsRetry ? statsResult.error : null;

  // Registry rows and global totals are independent requests. A failure in one
  // must never suppress the other, and stale/aborted pages cannot overwrite new ones.
  useEffect(() => {
    const controller = new AbortController();
    const key = listKey;

    void getAdminPharmacies(buildAdminPharmaciesListApiParams(state), {
      signal: controller.signal,
    })
      .then((response) => {
        if (controller.signal.aborted) return;

        if (state.page > 1 && state.page > Math.max(1, response.totalPages)) {
          navigate({ ...state, page: Math.max(1, response.totalPages) });
          return;
        }

        setListResult({ key, data: response, error: null });
      })

      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          if (process.env.NODE_ENV !== 'production') {
            console.warn('Admin pharmacies registry request failed', {
              transportCode: isApiError(error)
                ? error.transportCode
                : undefined,

              httpStatus: isApiError(error) ? error.httpStatus : undefined,
              message: error instanceof Error ? error.message : undefined,
            });
          }

          setListResult({ key, data: null, error: getListErrorMessage(error) });
        }
      });

    return () => controller.abort();
  }, [listKey, navigate, state]);

  useEffect(() => {
    const controller = new AbortController();
    const retry = statsRetry;

    void getAdminPharmacySummary({ signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted)
          setStatsResult({ retry, data: response, error: null });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setStatsResult({
            retry,
            data: null,
            error: getStatsErrorMessage(error),
          });
      });

    return () => controller.abort();
  }, [statsRetry]);

  const loadScopedOwnerOptions = useCallback(
    (
      params: Readonly<{ search?: string; limit?: number; page?: number }>,
      options?: Readonly<{ signal?: AbortSignal }>
    ) =>
      getAdminPharmacyRegistryOwnerOptions(
        {
          ...params,
          ...(state.pharmacyId ? { pharmacyId: state.pharmacyId } : {}),
        },
        options
      ),
    [state.pharmacyId]
  );

  const hasActiveFilters = Boolean(
    state.pharmacyId ||
    state.ownerId ||
    state.settlement ||
    state.region ||
    state.status !== 'all' ||
    state.createdFrom ||
    state.createdTo ||
    state.rating !== 'all'
  );

  const activeFiltersCount = [
    Boolean(state.pharmacyId),
    Boolean(state.ownerId),
    Boolean(state.settlement),
    Boolean(state.region),
    Boolean(state.createdFrom || state.createdTo),
    state.status !== 'all',
    state.rating !== 'all',
  ].filter(Boolean).length;

  const resetFilters = () =>
    navigate({
      pharmacyId: '',
      ownerId: '',
      settlement: '',
      region: '',
      status: 'all',
      createdFrom: '',
      createdTo: '',
      rating: 'all',
      sort: 'created_desc',
      page: 1,
      perPage: state.perPage,
    });

  const changeRowsPerPage = (perPage: RowsPerPageValue) =>
    navigate({ ...state, perPage, page: 1 });

  const cards = useMemo(
    () => [
      {
        key: 'new' as StatusKey,
        title: 'New',
        value: statistics?.new ?? 0,
        tone: 'blue' as const,
        icon: <Store size={26} aria-hidden="true" />,
      },
      {
        key: 'on_verification' as StatusKey,
        title: 'On verification',
        value: statistics?.onVerification ?? 0,
        tone: 'purple' as const,
        icon: <ClipboardCheck size={26} aria-hidden="true" />,
      },
      {
        key: 'active' as StatusKey,
        title: 'Active',
        value: statistics?.active ?? 0,
        tone: 'green' as const,
        icon: <ShieldCheck size={26} aria-hidden="true" />,
      },
      {
        key: 'on_moderation' as StatusKey,
        title: 'On moderation',
        value: statistics?.onModeration ?? 0,
        tone: 'orange' as const,
        icon: <Clock3 size={26} aria-hidden="true" />,
      },
      {
        key: 'on_reactivation' as StatusKey,
        title: 'Reactivation requested',
        value: statistics?.onReactivation ?? 0,
        tone: 'mustard' as const,
        icon: <RotateCcw size={26} aria-hidden="true" />,
      },
      {
        key: 'blocked' as StatusKey,
        title: 'Blocked',
        value: statistics?.blocked ?? 0,
        tone: 'red' as const,
        icon: <Ban size={26} aria-hidden="true" />,
      },
    ],
    [statistics]
  );

  // The same server aggregation used by Owner > Linked pharmacies supplies
  // all row metrics; no per-row client requests or inferred counters.
  const columns = useMemo<Array<DataTableColumn<AdminPharmacyListItem>>>(
    () => [
      {
        key: 'createdAt',
        title: <TableHeaderTitle parts={['Created', 'date']} />,
        render: (pharmacy) => <TableDateTime value={pharmacy.createdAt} />,
      },
      {
        key: 'id',
        title: <TableHeaderTitle parts={['Pharmacy', 'ID']} />,

        render: (pharmacy) => (
          <TextActionButton
            className={css.breakableLink}
            href={buildAdminPharmacyDetailUrl(pharmacy.id)}
          >
            {pharmacy.id}
          </TextActionButton>
        ),
      },
      {
        key: 'name',
        title: <TableHeaderTitle parts={['Pharmacy', 'name']} />,
        width: '20%',
        skeleton: <EntityTableCellSkeleton photoSize={30} />,

        render: (pharmacy) => (
          <EntityTableCell
            name={pharmacy.name || 'Unnamed pharmacy'}
            href={buildAdminPharmacyDetailUrl(pharmacy.id)}
            photo={{
              src: pharmacy.imageUrl,
              alt: `${pharmacy.name || 'Pharmacy'} photo`,
              fallback: formatInitials(pharmacy.name || 'Pharmacy', 'P'),
              size: 30,
            }}
          />
        ),
      },
      {
        key: 'owner',
        title: <TableHeaderTitle parts={['Pharmacy', 'owner']} />,
        skeleton: <EntityTableCellSkeleton photoSize={30} />,

        render: (pharmacy) =>
          pharmacy.owner ? (
            <EntityTableCell
              name={pharmacy.owner.name || pharmacy.owner.id}
              href={buildAdminPharmacyOwnerDetailUrl(pharmacy.owner.id)}
              photo={{
                src: pharmacy.owner.pictureUrl,
                alt: `${pharmacy.owner.name || 'Owner'} photo`,
                fallback: formatInitials(pharmacy.owner.name, 'O'),
                size: 30,
              }}
            />
          ) : (
            '—'
          ),
      },
      {
        key: 'addedProductsCount',
        title: <TableHeaderTitle parts={['Added', 'products']} />,
        render: (pharmacy) => pharmacy.addedProductsCount,
      },
      {
        key: 'activeClientsCount',
        title: <TableHeaderTitle parts={['Active', 'clients']} />,
        render: (pharmacy) => pharmacy.activeClientsCount,
      },
      {
        key: 'successfulOrdersCount',

        title: (
          <span className={css.headerWithHelp}>
            <TableHeaderTitle parts={['Orders', 'count']} />
            <OrderMetricsTooltip scope="pharmacy" preferTopLayer />
          </span>
        ),

        render: (pharmacy) => pharmacy.successfulOrdersCount,
      },
      {
        key: 'successfulRevenue',
        title: <TableHeaderTitle parts={['Orders', 'amount, ₴']} />,
        render: (pharmacy) => formatAmount(pharmacy.successfulRevenue) ?? '—',
      },
      {
        key: 'rating',
        title: <TableHeaderTitle parts={['Rating /', 'reviews']} />,

        render: (pharmacy) =>
          pharmacy.reviewsCount ? (
            <RatingSummary
              rating={pharmacy.rating}
              reviewsCount={pharmacy.reviewsCount}
              size="sm"
            />
          ) : (
            'No reviews'
          ),
      },
      {
        key: 'status',
        title: <TableHeaderTitle parts={['Pharmacy', 'status']} />,

        render: (pharmacy) => (
          <div style={{ display: 'grid', justifyItems: 'start', gap: 5 }}>
            <StatusBadge {...PHARMACY_STATUS_PRESENTATION[pharmacy.status]} />

            <PharmacyBlockSourceBadge
              status={pharmacy.status}
              blockSource={pharmacy.blockSource}
            />

            {pharmacy.reviewState === 'changes_requested' &&
            ['on_verification', 'on_moderation', 'on_reactivation'].includes(
              pharmacy.status
            ) ? (
              <StatusBadge label="Needs changes" tone="neutral" />
            ) : null}
          </div>
        ),
      },
    ],
    []
  );

  return (
    <main className={shellCss.page} aria-labelledby="pharmacies-page-title">
      <section
        className={shellCss.card}
        aria-labelledby="pharmacies-page-title"
      >
        <PageHeader
          title={
            <span className={shellCss.titleWithHelp}>
              Pharmacies
              <InfoTooltip
                label="About Pharmacies"
                title="Pharmacies"
                icon={<Building2 size={20} aria-hidden="true" />}
                items={[
                  {
                    title: 'New',
                    description:
                      'A pharmacy draft that has not yet been submitted for verification.',
                    icon: <Store size={17} aria-hidden="true" />,
                  },
                  {
                    title: 'On verification',
                    description:
                      'A new pharmacy undergoing its first review before publication.',
                    icon: <ClipboardCheck size={17} aria-hidden="true" />,
                  },
                  {
                    title: 'Active',
                    description: 'An approved pharmacy available to clients.',
                    icon: <ShieldCheck size={17} aria-hidden="true" />,
                  },
                  {
                    title: 'On moderation',
                    description:
                      'An already activated pharmacy with changes under review. Previously approved data can remain public and operational.',
                    icon: <Clock3 size={17} aria-hidden="true" />,
                  },
                  {
                    title: 'Reactivation requested',
                    description:
                      'A blocked pharmacy whose owner has requested a new administrative review before reopening.',
                    icon: <RotateCcw size={17} aria-hidden="true" />,
                  },
                  {
                    title: 'Blocked',
                    description:
                      'A blocked pharmacy not currently available to clients. Status decisions are managed from its detail view.',
                    icon: <Ban size={17} aria-hidden="true" />,
                  },
                ]}
              />
            </span>
          }
          titleId="pharmacies-page-title"
          icon={<Building2 size={23} aria-hidden="true" />}
        />

        <div className={shellCss.statisticsBlock}>
          {statistics ? (
            <StatsGrid
              className={shellCss.statistics}
              columns={3}
              tabletColumns={3}
              ariaLabel="Pharmacy status statistics"
            >
              {cards.map((card) => {
                const active = state.status === card.key;
                const target = active ? 'all' : card.key;

                return (
                  <StatsCard
                    key={card.key}
                    title={card.title}
                    value={card.value}
                    tone={card.tone}
                    icon={card.icon}
                    className={active ? css.activeCard : undefined}
                    href={buildAdminPharmaciesListUrl({
                      ...state,
                      status: target,
                      page: 1,
                    })}
                    ariaLabel={
                      active
                        ? `Clear ${card.title.toLowerCase()} pharmacy status filter`
                        : `Filter pharmacies by ${card.title.toLowerCase()}`
                    }
                  />
                );
              })}
            </StatsGrid>
          ) : statsError ? (
            <ProfileResourceState
              variant="error"
              title="Pharmacy statistics could not be loaded"
              description={statsError}
              retryLabel="Try again"
              sideActionOnDesktop
              onRetry={() => setStatsRetry((retry) => retry + 1)}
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
      </section>

      <section
        className={shellCss.card}
        aria-label="Pharmacies search and filters"
      >
        <h2 className={shellCss.visuallyHidden}>
          Pharmacies search and filters
        </h2>

        <div className={css.searchGrid}>
          <PharmacyOwnerSearch
            key={`owner-search:${state.pharmacyId}`}
            requireOwnerForPharmacy
            loadOptions={loadScopedOwnerOptions}
            value={state.ownerId}
            onChange={(ownerId) => {
              if (ownerId === state.ownerId) return;
              navigate({ ...state, ownerId, pharmacyId: '', page: 1 });
            }}
          />

          <PharmacySearch
            key={`pharmacy-search:${state.ownerId}`}
            disabled={!state.ownerId}
            ownerId={state.ownerId}
            value={state.pharmacyId}
            onChange={(pharmacyId) => {
              if (state.ownerId) navigate({ ...state, pharmacyId, page: 1 });
            }}
          />

          <div className={shellCss.searchAction}>
            <FiltersButton
              activeCount={activeFiltersCount}
              controlsId="pharmacies-filters-panel"
              isExpanded={isFiltersOpen}
              className={shellCss.filterButton}
              onClick={() => setIsFiltersOpen(true)}
            />
          </div>
        </div>
      </section>

      <section className={shellCss.card} aria-label="Pharmacies list">
        <div className={shellCss.toolbar}>
          <div className={shellCss.rowsControl}>
            <RowsPerPageSelect
              id="pharmacies-rows-per-page"
              value={state.perPage}
              onChange={changeRowsPerPage}
            />
          </div>

          {!listError ? (
            <CountLabel
              className={shellCss.countLabel}
              shown={data?.items.length ?? 0}
              total={data?.total ?? 0}
              label="pharmacies"
              fullWidthOnMobile
            />
          ) : null}
        </div>

        {listError ? (
          <ProfileResourceState
            variant="error"
            title="Pharmacies could not be loaded"
            description={listError}
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={() => setListRetry((retry) => retry + 1)}
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              items={data?.items ?? []}
              getItemKey={(pharmacy) => pharmacy.id}
              isLoading={isLoadingList}
              minWidth={960}
              ariaLabel="Pharmacies"
              labels={{
                loading: 'Loading pharmacies...',

                empty: hasActiveFilters
                  ? 'No pharmacies match the selected filters.'
                  : 'No pharmacies have registered yet.',
              }}
            />

            {data ? (
              <PaginationView
                currentPage={data.page}
                totalPages={data.totalPages}
                disabled={isLoadingList}
                ariaLabel="Pharmacies pagination"
                onPageChange={(page) => navigate({ ...state, page })}
              />
            ) : null}
          </>
        )}
      </section>

      {isFiltersOpen ? (
        <PharmaciesFiltersDrawer
          state={state}
          locationsLoading={allLocationRows === null}
          locationOptions={getPharmacyLocationFilterOptions(
            allLocationRows?.length ? allLocationRows : (data?.items ?? []),
            state.settlement,
            state.region
          )}
          hasActiveFilters={hasActiveFilters}
          minDate={
            data?.earliestCreatedAt ??
            listResult.data?.earliestCreatedAt ??
            undefined
          }
          onChange={navigate}
          onReset={resetFilters}
          onClose={() => setIsFiltersOpen(false)}
        />
      ) : null}
    </main>
  );
}

export default PharmaciesPageContent;
