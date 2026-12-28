'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Building2, ListOrdered, ShoppingBag, Wallet } from 'lucide-react';

import { PHARMACY_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';

import {
  loadCompletePharmacyLocations,
  type PharmacyLocationRow,
} from '@e-pharmacy/utils/collections';

import { formatAmount } from '@e-pharmacy/utils/money';

import type {
  AdminPharmacyOption,
  AdminPharmacyListItem,
} from '@e-pharmacy/types/admin';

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

import { RowsPerPageSelect, type RowsPerPageValue } from '@e-pharmacy/ui/forms';
import { PaginationView } from '@e-pharmacy/ui/navigation';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';
import { FiltersButton, TextActionButton } from '@e-pharmacy/ui/primitives';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  StatusBadge,
  PharmacyBlockSourceBadge,
} from '@e-pharmacy/ui/statistics';

import { getAdminClientPharmacies } from '@/lib/api/browser/admin-clients.api';

import {
  ADMIN_PHARMACIES_LIST_URL_DEFAULTS,
  buildAdminPharmacyDetailUrl,
  type AdminPharmacyListUrlState,
} from '@/lib/pharmacies/admin-pharmacy-url';

import { getPharmacyLocationFilterOptions } from '@/lib/pharmacies/pharmacy-location-filter-options';

import { buildAdminPharmacyOwnerDetailUrl } from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import {
  buildAdminClientPharmaciesPath,
  parseAdminClientPharmaciesSegments,
} from '@/lib/clients/admin-client-pharmacies-path';

import { PharmacySearch } from '@/components/pharmacies/PharmacySearch/PharmacySearch';
import { PharmacyOwnerSearch } from '@/components/pharmacy-owners/PharmacyOwnerSearch/PharmacyOwnerSearch';
import { PharmaciesFiltersDrawer } from '@/components/pharmacies/PharmaciesFiltersDrawer/PharmaciesFiltersDrawer';

import css from './AdminClientPharmaciesTab.module.css';

//===================================================================

const ZERO_DATA_TEXT = 'No pharmacies match the selected filters.';

//===============================================================

export function AdminClientPharmaciesTab({
  clientId,
  canViewOwners,
  canViewPharmacies,
}: Readonly<{
  clientId: string;
  canViewOwners: boolean;
  canViewPharmacies: boolean;
}>) {
  const pathname = usePathname();

  // Next App Router can preserve the client tab across sibling filter routes.
  // Resolve the state from the *current URL*, not the first mounted props.
  // useMemo also keeps API request dependencies stable while client details load.
  const state = useMemo(() => {
    const base = `/admin/clients/${clientId}/pharmacies`;

    if (pathname === base) {
      return parseAdminClientPharmaciesSegments();
    }

    if (pathname.startsWith(`${base}/`)) {
      return parseAdminClientPharmaciesSegments(
        pathname.slice(base.length + 1).split('/')
      );
    }

    return ADMIN_PHARMACIES_LIST_URL_DEFAULTS;
  }, [clientId, pathname]);

  const navigate = useCallback(
    (value: AdminPharmacyListUrlState) => {
      const path = buildAdminClientPharmaciesPath(clientId, value);

      if (path !== pathname) window.history.pushState(null, '', path);
    },
    [clientId, pathname]
  );

  const [isFiltersOpen, setIsFiltersOpen] = useState(false);

  const [locations, setLocations] = useState<
    readonly PharmacyLocationRow[] | null
  >(null);

  const [retry, setRetry] = useState(0);

  const query = useMemo(
    () => ({
      ownerId: state.ownerId || undefined,
      pharmacyId: state.pharmacyId || undefined,
      region: state.region || undefined,
      settlement: state.settlement || undefined,
      status: state.status === 'all' ? undefined : state.status,
      createdFrom: state.createdFrom || undefined,
      createdTo: state.createdTo || undefined,
      sort: state.sort,
      page: state.page,
      perPage: state.perPage,
    }),
    [state]
  );

  const key = `${clientId}:${JSON.stringify(query)}:${retry}`;

  const [snapshot, setSnapshot] = useState<Readonly<{
    key: string;
    data: Awaited<ReturnType<typeof getAdminClientPharmacies>> | null;
    error: boolean;
  }> | null>(null);

  const current = snapshot?.key === key ? snapshot : null;
  const data = current?.data ?? null;
  const isLoading = !current;

  useEffect(() => {
    const controller = new AbortController();

    void getAdminClientPharmacies(clientId, query, {
      signal: controller.signal,
    })
      .then((response) => {
        if (controller.signal.aborted) return;

        setSnapshot({ key, data: response, error: false });

        if (response.page !== state.page) {
          window.history.replaceState(
            null,
            '',

            buildAdminClientPharmaciesPath(clientId, {
              ...state,
              page: response.page,
            })
          );
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSnapshot({ key, data: null, error: true });
        }
      });

    return () => controller.abort();
  }, [clientId, key, query, state]);

  useEffect(() => {
    if (!isFiltersOpen || locations !== null) return;

    const controller = new AbortController();

    void loadCompletePharmacyLocations(
      (page) =>
        getAdminClientPharmacies(
          clientId,
          { page, perPage: 100 },
          {
            signal: controller.signal,
          }
        ),

      controller.signal
    )
      .then((rows) => {
        if (!controller.signal.aborted) setLocations(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLocations([]);
      });

    return () => controller.abort();
  }, [clientId, isFiltersOpen, locations]);

  const loadSearchOptions = useCallback(
    async (
      search: string,
      signal: AbortSignal,
      page = 1
    ): Promise<readonly AdminPharmacyOption[]> => {
      const response = await getAdminClientPharmacies(
        clientId,
        {
          ownerId: state.ownerId || undefined,
          pharmacySearch: search || undefined,
          perPage: 20,
          page,
        },
        { signal }
      );

      return response.items;
    },
    [clientId, state.ownerId]
  );

  const columns = useMemo<Array<DataTableColumn<AdminPharmacyListItem>>>(
    () => [
      {
        key: 'createdAt',
        title: <TableHeaderTitle parts={['Created', 'date']} />,
        width: '60px',
        render: (item) => <TableDateTime value={item.createdAt} />,
      },
      {
        key: 'pharmacyId',
        title: <TableHeaderTitle parts={['Pharmacy', 'ID']} />,
        width: '150px',

        render: (item) =>
          canViewPharmacies ? (
            <TextActionButton
              className={css.breakableLink}
              href={buildAdminPharmacyDetailUrl(item.id)}
            >
              {item.id}
            </TextActionButton>
          ) : (
            <span className={css.breakableLink}>{item.id}</span>
          ),
      },
      {
        key: 'name',
        title: <TableHeaderTitle parts={['Pharmacy', 'name']} />,
        width: '190px',
        skeleton: <EntityTableCellSkeleton photoSize={30} />,

        render: (item) => (
          <EntityTableCell
            name={item.name}
            href={
              canViewPharmacies
                ? buildAdminPharmacyDetailUrl(item.id)
                : undefined
            }
            photo={{
              src: item.imageUrl,
              alt: `${item.name} photo`,
              fallback: formatInitials(item.name, 'P'),
              size: 30,
            }}
          />
        ),
      },
      {
        key: 'owner',
        title: <TableHeaderTitle parts={['Pharmacy', 'owner']} />,
        width: '160px',

        skeleton: (
          <EntityTableCellSkeleton photoSize={canViewOwners ? 30 : undefined} />
        ),

        render: (item) =>
          item.owner ? (
            <EntityTableCell
              name={item.owner.name}
              href={
                canViewOwners
                  ? buildAdminPharmacyOwnerDetailUrl(item.owner.id)
                  : undefined
              }
              photo={
                canViewOwners
                  ? {
                      src: item.owner.pictureUrl,
                      alt: `${item.owner.name} photo`,
                      fallback: formatInitials(item.owner.name, 'O'),
                      size: 30,
                    }
                  : undefined
              }
            />
          ) : (
            '—'
          ),
      },
      {
        key: 'successfulOrdersCount',
        width: '120px',

        title: (
          <span className={css.headerWithHelp}>
            <TableHeaderTitle parts={['Orders', 'count']} />

            <InfoTooltip
              label="About this client's successful orders"
              title="Successful orders – this client"
              icon={<ShoppingBag size={18} aria-hidden="true" />}
              escapeOverflow
              preferTopLayer
              items={[
                {
                  title: 'Orders count',
                  description:
                    'Number of Successful orders this specific client placed at this pharmacy. Orders from other clients and other statuses are excluded.',
                  icon: <ListOrdered size={17} />,
                },
                {
                  title: 'Orders amount',
                  description:
                    'Total value (₴) of this specific client’s Successful orders at this pharmacy. Orders from other clients, pending and rejected orders are excluded.',
                  icon: <Wallet size={17} />,
                },
              ]}
            />
          </span>
        ),

        render: (item) => item.successfulOrdersCount,
      },
      {
        key: 'successfulOrdersAmount',
        title: <TableHeaderTitle parts={['Orders', 'amount, ₴']} />,
        width: '120px',
        render: (item) => formatAmount(item.successfulRevenue) ?? '0.00',
      },
      {
        key: 'status',
        title: <TableHeaderTitle parts={['Pharmacy', 'status']} />,

        render: (item) => (
          <div className={css.statusCell}>
            <StatusBadge {...PHARMACY_STATUS_PRESENTATION[item.status]} />

            <PharmacyBlockSourceBadge
              status={item.status}
              blockSource={item.blockSource}
            />

            {item.reviewState === 'changes_requested' &&
            ['on_verification', 'on_moderation', 'on_reactivation'].includes(
              item.status
            ) ? (
              <StatusBadge label="Needs changes" tone="neutral" />
            ) : null}
          </div>
        ),
      },
    ],
    [canViewOwners, canViewPharmacies]
  );

  const hasActiveFilters = Boolean(
    state.sort !== 'created_desc' ||
    state.ownerId ||
    state.pharmacyId ||
    state.settlement ||
    state.region ||
    state.status !== 'all' ||
    state.createdFrom ||
    state.createdTo
  );

  const activeFiltersCount = [
    Boolean(state.ownerId),
    Boolean(state.pharmacyId),
    Boolean(state.settlement),
    Boolean(state.region),
    Boolean(state.createdFrom || state.createdTo),
    state.status !== 'all',
  ].filter(Boolean).length;

  const resetFilters = () =>
    navigate({
      ...ADMIN_PHARMACIES_LIST_URL_DEFAULTS,
      perPage: state.perPage,
    });

  return (
    <div className={css.page}>
      <ProfileSectionHeader
        title="Pharmacies"
        description="View this client's pharmacies and successful orders at each location."
        icon={<Building2 size={21} aria-hidden="true" />}
      />

      <section
        className={css.card}
        aria-label="Client pharmacy search and filters"
      >
        <div className={css.searchGrid}>
          <PharmacyOwnerSearch
            requireOwnerForPharmacy
            disabled={!canViewOwners}
            value={state.ownerId}
            onChange={(ownerId) =>
              navigate({ ...state, ownerId, pharmacyId: '', page: 1 })
            }
          />

          <PharmacySearch
            key={state.ownerId || ''}
            id={`client-${clientId}-pharmacy-search`}
            value={state.pharmacyId}
            loadOptions={loadSearchOptions}
            disabled={!state.ownerId || !canViewOwners || !canViewPharmacies}
            ownerId={state.ownerId || undefined}
            onChange={(pharmacyId) =>
              navigate({ ...state, pharmacyId, page: 1 })
            }
          />

          <div className={css.searchAction}>
            <FiltersButton
              className={css.filterButton}
              activeCount={activeFiltersCount}
              controlsId="pharmacies-filters-panel"
              isExpanded={isFiltersOpen}
              onClick={() => setIsFiltersOpen(true)}
            />
          </div>
        </div>
      </section>

      <section className={css.card} aria-label="Client pharmacies list">
        <div className={css.toolbar}>
          <RowsPerPageSelect
            id={`client-${clientId}-pharmacies-rows-per-page`}
            value={state.perPage}
            onChange={(perPage: RowsPerPageValue) =>
              navigate({ ...state, perPage, page: 1 })
            }
          />

          <CountLabel
            className={css.countLabel}
            shown={data?.items.length ?? 0}
            total={data?.total ?? 0}
            label="pharmacies"
            fullWidthOnMobile
          />
        </div>

        {current?.error ? (
          <ProfileResourceState
            variant="error"
            title="Client pharmacies could not be loaded"
            description="Please try again to view this client's pharmacies."
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={() => setRetry((value) => value + 1)}
          />
        ) : (
          <>
            <DataTable
              ariaLabel="Pharmacies related to this client"
              columns={columns}
              items={data?.items ?? []}
              getItemKey={(item) => item.id}
              isLoading={isLoading}
              minWidth={960}
              labels={{
                loading: 'Loading client pharmacies...',

                empty: hasActiveFilters
                  ? ZERO_DATA_TEXT
                  : 'This client is not associated with any pharmacies.',
              }}
            />

            {data && data.totalPages > 1 ? (
              <PaginationView
                currentPage={data.page}
                totalPages={data.totalPages}
                disabled={isLoading}
                ariaLabel="Client pharmacies pagination"
                onPageChange={(page) => navigate({ ...state, page })}
              />
            ) : null}
          </>
        )}
      </section>

      {isFiltersOpen ? (
        <PharmaciesFiltersDrawer
          showRating={false}
          state={state}
          hasActiveFilters={hasActiveFilters}
          minDate={data?.earliestCreatedAt ?? undefined}
          availableDates={data?.availableCreatedDates}
          locationsLoading={locations === null}
          locationOptions={getPharmacyLocationFilterOptions(
            locations?.length ? locations : (data?.items ?? []),
            state.settlement,
            state.region
          )}
          onChange={navigate}
          onReset={resetFilters}
          onClose={() => setIsFiltersOpen(false)}
        />
      ) : null}
    </div>
  );
}
