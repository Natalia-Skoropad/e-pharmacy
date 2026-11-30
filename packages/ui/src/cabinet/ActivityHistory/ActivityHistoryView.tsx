'use client';

import { useMemo, useState, type ReactNode } from 'react';

import {
  CirclePlus,
  Eye,
  History,
  ListFilter,
  Palette,
  PencilLine,
  RefreshCw,
  ScanSearch,
  Search,
  ShieldCheck,
  Trash2,
  UsersRound,
  UserCog,
} from 'lucide-react';

import {
  type AdminAuditActor,
  type AdminAuditDetails,
  type AdminAuditListResponse,
  type AdminAuditAction,
  type AdminAuditActorType,
  type AdminAuditSection,
  getAdminAuditDisplayType,
  getAdminAuditActorTypeLabel,
  getAdminAuditChangeTone,
  getAdminAuditFieldLabel,
  getProductRequestAuditFieldLabels,
} from '@e-pharmacy/validation/audit';

import type { AuditNavigation } from '@e-pharmacy/validation/audit';

import {
  CountLabel,
  DataTable,
  formatInitials,
  TableDateTime,
  TableHeaderTitle,
  type DataTableColumn,
} from '../../data-display';

import {
  RowsPerPageSelect,
  SearchableSelect,
  type RowsPerPageValue,
  type SearchableSelectOption,
} from '../../forms';

import { PageHeader } from '../../layout';
import { TableImagePreview } from '../../media';
import { PaginationView } from '../../navigation';
import { InfoTooltip } from '../../overlays';
import { Button, FiltersButton } from '../../primitives';
import { ProfileResourceState } from '../../profile';

import {
  ActivityFiltersDrawer,
  type ActivityHistoryFilters,
} from './ActivityFiltersDrawer';

import { AuditDetailsModal } from './AuditDetailsModal';
import { AuditDetailsRenderBoundary } from './AuditDetailsRenderBoundary';
import { ActivityActorIdentity } from './ActivityActorIdentity';
import { ActivitySectionLink } from './ActivitySectionLink';
import { getChangeToneClassName } from './activity-change-tone';

import css from './ActivityHistory.module.css';

//===================================================================

function createEmployeeOptions(
  actors: readonly AdminAuditActor[],
  actorType: AdminAuditActorType
): Array<SearchableSelectOption<string>> {
  return [
    { value: '', label: 'All employees' },
    ...actors
      .filter((actor) => actor.actorType === actorType)

      .map((actor) => ({
        value: actor.id,
        label: actor.name,

        leading: (
          <TableImagePreview
            src={actor.pictureUrl}
            alt={`${actor.name} photo`}
            fallback={formatInitials(actor.name, 'A')}
            size={30}
          />
        ),

        searchText: [actor.id, actor.email, actor.phone]
          .filter(Boolean)
          .join(' '),
      })),
  ];
}

//===================================================================

function createOwnerOptions(
  actors: readonly AdminAuditActor[]
): Array<SearchableSelectOption<string>> {
  return [
    { value: '', label: 'All pharmacy owners' },
    ...actors
      .filter((actor) => actor.actorType === 'pharmacyOwner')

      .map((actor) => ({
        value: actor.id,
        label: actor.name,

        leading: (
          <TableImagePreview
            src={actor.pictureUrl}
            alt={`${actor.name} photo`}
            fallback={formatInitials(actor.name, 'O')}
            size={30}
          />
        ),

        searchText: [actor.id, actor.email, actor.phone]
          .filter(Boolean)
          .join(' '),
      })),
  ];
}

//===================================================================

type ActivityHistoryViewProps = Readonly<{
  navigation: AuditNavigation;
  cabinetLabel: 'Admin' | 'Pharmacy';
  isScoped?: boolean;
  pharmacyScoped?: boolean;
  productRequestScoped?: boolean;
  showOwnerSearch?: boolean;
  unifiedActorSearch?: boolean;
  employeeActorType?: AdminAuditActorType;
  historicalActorOptions?: readonly SearchableSelectOption<string>[];
  unavailableActors?: readonly Readonly<{ id: string; name: string }>[];
  historicalActorPhotos?: Readonly<Record<string, string | undefined>>;
  extraSearch?: ReactNode;
  ownerSearchScopeId?: string;
  filters: ActivityHistoryFilters;
  perPage: RowsPerPageValue;
  data: AdminAuditListResponse | null;
  isLoading: boolean;
  listError: string | null;
  actors: readonly AdminAuditActor[];
  areActorsLoading: boolean;
  actorError?: string | null;
  activeFiltersCount: number;
  availableActions?: readonly AdminAuditAction[];
  availableSections?: readonly AdminAuditSection[];
  availableActorTypes?: readonly AdminAuditActorType[];
  sectionLabel?: (section: AdminAuditSection) => string;
  selectedAuditId: string | null;
  details: AdminAuditDetails | null;
  detailsReloadVersion: number;
  isDetailsLoading: boolean;
  detailsError: string | null;
  pagePhotoUrl?: string;
  pageName?: string;

  loadLegacyComment?: (
    pharmacyId: string,
    entityId: string,
    signal: AbortSignal
  ) => Promise<string | undefined>;

  openDetails: (id: string) => void;
  closeDetails: () => void;
  retryDetails: () => void;
  retryList: () => void;
  updateFilters: (filters: ActivityHistoryFilters) => void;
  updateEmployee: (employeeUserId: string) => void;
  updateOwner: (ownerUserId: string) => void;
  updatePerPage: (value: RowsPerPageValue) => void;
  updatePage: (page: number) => void;
  resetFilters: () => void;
}>;

//===================================================================

export function ActivityHistoryView({
  navigation,
  cabinetLabel,
  isScoped = false,
  pharmacyScoped = false,
  productRequestScoped = false,
  showOwnerSearch = true,
  unifiedActorSearch = false,
  employeeActorType = 'employee',
  historicalActorOptions,
  unavailableActors,
  historicalActorPhotos,
  extraSearch,
  ownerSearchScopeId,
  filters,
  perPage,
  data,
  isLoading,
  listError,
  actors,
  areActorsLoading,
  actorError,
  activeFiltersCount,
  availableActions,
  availableSections,
  availableActorTypes,
  sectionLabel,
  selectedAuditId,
  details,
  detailsReloadVersion,
  isDetailsLoading,
  detailsError,
  pagePhotoUrl,
  pageName,
  loadLegacyComment,
  openDetails,
  closeDetails,
  retryDetails,
  retryList,
  updateFilters,
  updateEmployee,
  updateOwner,
  updatePerPage,
  updatePage,
  resetFilters,
}: ActivityHistoryViewProps) {
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const hasFilters = activeFiltersCount > 0;

  const actorById = useMemo(
    () => new Map(actors.map((actor) => [actor.id, actor] as const)),
    [actors]
  );

  const employeeOptions = useMemo(
    () => createEmployeeOptions(actors, employeeActorType),
    [actors, employeeActorType]
  );

  const changedByOptions = useMemo<Array<SearchableSelectOption<string>>>(
    () => [
      { value: '', label: 'All authors' },

      ...actors.map((actor) => ({
        value: actor.id,
        label: `${actor.name} (${getAdminAuditActorTypeLabel(actor.actorType)})`,

        leading: (
          <TableImagePreview
            src={actor.pictureUrl}
            alt={`${actor.name} photo`}
            fallback={formatInitials(actor.name, 'A')}
            size={30}
          />
        ),

        searchText: [
          actor.id,
          getAdminAuditActorTypeLabel(actor.actorType),

          ...(cabinetLabel === 'Admin' ? [actor.email, actor.phone] : []),
        ]
          .filter(Boolean)
          .join(' '),
      })),

      ...(unavailableActors ?? []).map((actor) => ({
        value: actor.id,
        label: `${actor.name} (Account unavailable)`,

        leading: (
          <TableImagePreview
            alt={`${actor.name} photo`}
            fallback={formatInitials(actor.name, 'A')}
            size={30}
          />
        ),

        searchText: actor.id,
      })),
    ],
    [actors, cabinetLabel, unavailableActors]
  );

  const ownerOptions = useMemo(
    () =>
      createOwnerOptions(
        ownerSearchScopeId
          ? actors.filter((actor) => actor.id === ownerSearchScopeId)
          : actors
      ),
    [actors, ownerSearchScopeId]
  );

  const columns = useMemo<
    Array<DataTableColumn<AdminAuditListResponse['items'][number]>>
  >(
    () => [
      {
        key: 'createdAt',
        title: <TableHeaderTitle parts={['Date /', 'time']} />,
        render: (item) => <TableDateTime value={item.createdAt} />,
      },
      {
        key: 'photo',
        title: <TableHeaderTitle parts={['Profile', 'photo']} />,

        render: (item) => {
          const actor = actorById.get(item.actorUserId);

          return (
            <TableImagePreview
              src={
                actor?.pictureUrl ?? historicalActorPhotos?.[item.actorUserId]
              }
              alt={`${item.actorNameSnapshot} photo`}
              fallback={formatInitials(item.actorNameSnapshot, 'A')}
            />
          );
        },
      },
      {
        key: 'actor',
        title: <TableHeaderTitle parts={['Changed', 'by']} />,

        render: (item) => {
          const actor = actorById.get(item.actorUserId);

          return (
            <ActivityActorIdentity
              actor={actor}
              navigation={navigation}
              actorNameSnapshot={item.actorNameSnapshot}
            />
          );
        },
      },
      {
        key: 'entity',
        title: 'Entity',

        render: (item) => (
          <span className={css.breakableEntity}>
            {item.entityLabelSnapshot}
          </span>
        ),
      },
      {
        key: 'action',
        width: '15%',

        title: (
          <span className={css.changeHeader}>
            <TableHeaderTitle parts={['Changed', 'type']} />
            <InfoTooltip
              label="Change color help"
              title="Change colors"
              icon={<Palette size={20} aria-hidden="true" />}
              escapeOverflow
              preferTopLayer
              scrollable
              items={[
                {
                  title: 'Added',

                  description:
                    'Green marks newly created records and other successful additions.',

                  icon: (
                    <CirclePlus
                      className={css.legendSuccess}
                      size={17}
                      aria-hidden="true"
                    />
                  ),
                },
                {
                  title: 'Updated',

                  description:
                    'Yellow marks edits and replacements to existing records.',

                  icon: (
                    <PencilLine
                      className={css.legendPending}
                      size={17}
                      aria-hidden="true"
                    />
                  ),
                },
                {
                  title: 'Deleted',
                  description: 'Red marks deleted or revoked records.',

                  icon: (
                    <Trash2
                      className={css.legendDanger}
                      size={17}
                      aria-hidden="true"
                    />
                  ),
                },
                {
                  title: 'Status changes',
                  description:
                    'Status changes use the color of the new status, so the result is visible at a glance.',
                  icon: <RefreshCw size={17} aria-hidden="true" />,
                },
              ]}
            />
          </span>
        ),

        render: (item) => {
          const tone = getAdminAuditChangeTone(item);
          const toneClassName = getChangeToneClassName(tone);

          return (
            <span className={css.changeCell}>
              <strong className={`${css.changeAction} ${toneClassName}`}>
                {getAdminAuditDisplayType(item.action)}
              </strong>
            </span>
          );
        },
      },
      {
        key: 'location',
        width: '19%',
        title: <TableHeaderTitle parts={['Section', 'name']} />,

        render: (item) => {
          return <ActivitySectionLink item={item} navigation={navigation} />;
        },
      },
      {
        key: 'fields',
        title: <TableHeaderTitle parts={['Changed', 'fields']} />,

        render: (item) => {
          const changedFields =
            item.entityType === 'productRequest'
              ? getProductRequestAuditFieldLabels(item)
              : item.changedFields
                  .filter(
                    (field) =>
                      item.entityType !== 'pharmacy' ||
                      (field !== 'revision' && field !== 'editedSections')
                  )
                  .map(getAdminAuditFieldLabel);

          return (
            <span className={css.changedFields}>
              <span className={css.changedFieldsPreview}>
                {changedFields.slice(0, 3).join(', ') || '—'}
              </span>

              {changedFields.length > 3 ? (
                <span className={css.moreFields}>
                  +{changedFields.length - 3} more changes
                </span>
              ) : null}
            </span>
          );
        },
      },
      {
        key: 'details',
        title: 'Actions',

        render: (item) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={css.detailsButton}
            iconLeft={<Eye size={16} aria-hidden="true" />}
            onClick={() => openDetails(item.id)}
          >
            Details
          </Button>
        ),
      },
    ],
    [actorById, openDetails, navigation, historicalActorPhotos]
  );

  const Container = isScoped ? 'section' : 'main';

  return (
    <Container className={css.page} aria-label="Activity history">
      {!isScoped ? (
        <section
          className={css.card}
          aria-labelledby="activity-history-page-title"
        >
          <PageHeader
            title={
              <span className={css.titleWithHelp}>
                Activity history
                <InfoTooltip
                  label="About Activity history"
                  title="Activity history"
                  icon={<History size={20} aria-hidden="true" />}
                  items={[
                    {
                      title: 'Immutable audit trail',
                      description: `Critical ${cabinetLabel} Cabinet changes are recorded as immutable history entries, so the original record remains available for review even when related data changes later.`,
                      icon: <ShieldCheck size={17} aria-hidden="true" />,
                    },
                    {
                      title: 'What each record shows',
                      description:
                        'See who made the change, what was affected, where it happened, which fields changed, and the request trace. Open Details to compare the saved before and after values.',
                      icon: <ScanSearch size={17} aria-hidden="true" />,
                    },
                    {
                      title: 'Find the records you need',
                      description: unifiedActorSearch
                        ? 'Search by author or select a pharmacy, then narrow the history by actor type, date, change type, or section.'
                        : showOwnerSearch
                          ? 'Search separately by employee or pharmacy owner, then narrow the history by actor type, date, change type, or Admin Cabinet section.'
                          : 'Search by employee or select a pharmacy, then narrow the history by actor type, date, change type, or section.',
                      icon: <ListFilter size={17} aria-hidden="true" />,
                    },
                  ]}
                />
              </span>
            }
            titleId="activity-history-page-title"
            icon={<History size={23} aria-hidden="true" />}
          />
        </section>
      ) : null}

      <section className={css.card} aria-labelledby="activity-search-title">
        {actorError ? (
          <ProfileResourceState
            variant="error"
            title="Activity authors are unavailable"
            description={actorError}
            sideActionOnDesktop
            retryLabel="Try again"
            onRetry={retryList}
          />
        ) : null}
        <h2 className={css.visuallyHidden} id="activity-search-title">
          Activity history search
        </h2>

        <div
          className={`${css.searchGrid} ${(unifiedActorSearch || !showOwnerSearch) && !extraSearch ? css.singleSearchGrid : ''}`}
        >
          {unifiedActorSearch ? (
            <SearchableSelect
              id="activity-changed-by-search"
              label="Changed by"
              labelAccessory={
                <InfoTooltip
                  label="Changed by search help"
                  title="Changed by search"
                  icon={<UsersRound size={20} aria-hidden="true" />}
                  items={[
                    {
                      title: 'Search fields',
                      description:
                        cabinetLabel === 'Admin'
                          ? 'Search by author name, ID, role, email, or phone number. Only authors with recorded changes in this history are listed.'
                          : 'Search by author name, ID, or role. Only authors with recorded changes in this history are listed.',
                      icon: <Search size={17} aria-hidden="true" />,
                    },
                  ]}
                />
              }
              value={filters.employeeUserId || filters.ownerUserId}
              options={changedByOptions}
              placeholder={
                cabinetLabel === 'Admin'
                  ? 'Name, ID, role, email, or phone'
                  : 'Name, ID, or role'
              }
              emptyMessage="No authors found"
              isActive={Boolean(filters.employeeUserId || filters.ownerUserId)}
              isLoading={areActorsLoading}
              onChange={updateEmployee}
            />
          ) : (
            <SearchableSelect
              id="activity-employee-search"
              label={
                historicalActorOptions
                  ? 'Search by actor'
                  : 'Search by employee'
              }
              labelAccessory={
                historicalActorOptions ? undefined : (
                  <InfoTooltip
                    label="Employee search help"
                    title="Employee search"
                    icon={<UsersRound size={20} aria-hidden="true" />}
                    items={[
                      {
                        title: 'Search fields',

                        description:
                          cabinetLabel === 'Pharmacy'
                            ? 'Search by pharmacy employee name or ID.'
                            : 'Search by employee name, ID, email, or phone number.',

                        icon: <Search size={17} aria-hidden="true" />,
                      },
                    ]}
                  />
                )
              }
              value={filters.employeeUserId}
              options={
                historicalActorOptions
                  ? [...historicalActorOptions]
                  : employeeOptions
              }
              placeholder={
                cabinetLabel === 'Pharmacy'
                  ? 'Name or ID'
                  : 'Name, ID, email, or phone'
              }
              emptyMessage={
                historicalActorOptions
                  ? 'No actors found'
                  : 'No employees found'
              }
              isActive={Boolean(filters.employeeUserId)}
              isLoading={areActorsLoading}
              onChange={updateEmployee}
            />
          )}

          {showOwnerSearch && !unifiedActorSearch ? (
            <SearchableSelect
              id="activity-owner-search"
              label="Search by pharmacy owner"
              labelAccessory={
                <InfoTooltip
                  label="Pharmacy owner search help"
                  title="Pharmacy owner search"
                  icon={<UserCog size={20} aria-hidden="true" />}
                  items={[
                    {
                      title: 'Search fields',
                      description:
                        'Search by pharmacy owner name, ID, email, or phone number.',
                      icon: <Search size={17} aria-hidden="true" />,
                    },
                  ]}
                />
              }
              value={filters.ownerUserId}
              options={ownerOptions}
              placeholder="Name, ID, email, or phone"
              emptyMessage="No pharmacy owners found"
              isActive={Boolean(filters.ownerUserId)}
              isLoading={areActorsLoading}
              onChange={updateOwner}
            />
          ) : null}
          {extraSearch}

          <div className={css.searchAction}>
            <FiltersButton
              activeCount={activeFiltersCount}
              controlsId="activity-history-filters-panel"
              isExpanded={isFiltersOpen}
              onClick={() => setIsFiltersOpen(true)}
              className={css.filterButton}
            />
          </div>
        </div>
      </section>

      <section className={css.card} aria-label="Activity history table">
        <div className={css.toolbar}>
          <div className={css.rowsControl}>
            <RowsPerPageSelect
              id="activity-rows-per-page"
              value={perPage}
              disabled={isLoading}
              onChange={updatePerPage}
            />
          </div>

          {data || isLoading ? (
            <CountLabel
              className={css.countLabel}
              shown={isLoading ? 0 : (data?.items.length ?? 0)}
              total={isLoading ? 0 : (data?.total ?? 0)}
              label="records"
            />
          ) : null}
        </div>

        {!data && listError ? (
          <ProfileResourceState
            variant="error"
            title="Activity history is unavailable"
            description={listError}
            sideActionOnDesktop
            retryLabel="Try again"
            onRetry={retryList}
          />
        ) : (
          <>
            {listError && data ? (
              <ProfileResourceState
                variant="error"
                title="Activity history could not be refreshed"
                description={listError}
                retryLabel="Try again"
                sideActionOnDesktop
                onRetry={retryList}
              />
            ) : null}

            <DataTable
              columns={columns}
              items={data?.items ?? []}
              getItemKey={(item) => item.id}
              isLoading={isLoading}
              minWidth={960}
              ariaLabel={
                pharmacyScoped
                  ? 'Pharmacy activity history'
                  : `${cabinetLabel} activity history`
              }
              labels={{
                loading: data
                  ? 'Refreshing activity history...'
                  : 'Loading activity history...',

                empty: hasFilters
                  ? 'No activity matches the selected filters.'
                  : 'Activity history is empty.',
              }}
            />

            {data ? (
              <PaginationView
                currentPage={data.page}
                totalPages={data.totalPages}
                disabled={isLoading}
                ariaLabel="Activity history pagination"
                onPageChange={updatePage}
              />
            ) : null}
          </>
        )}
      </section>

      {isFiltersOpen ? (
        <ActivityFiltersDrawer
          filters={filters}
          pharmacyScoped={pharmacyScoped}
          productRequestScoped={productRequestScoped}
          cabinetLabel={cabinetLabel}
          hasActiveFilters={hasFilters}
          minDate={data?.earliestCreatedAt ?? undefined}
          availableActions={availableActions}
          availableSections={availableSections}
          availableActorTypes={availableActorTypes}
          employeeActorType={employeeActorType}
          unifiedActorSearch={unifiedActorSearch}
          sectionLabel={sectionLabel}
          onChange={updateFilters}
          onClose={() => setIsFiltersOpen(false)}
          onReset={resetFilters}
        />
      ) : null}

      <AuditDetailsRenderBoundary
        key={`${selectedAuditId ?? 'none'}:${detailsReloadVersion}`}
        onClose={closeDetails}
        onRetry={retryDetails}
      >
        <AuditDetailsModal
          navigation={navigation}
          loadLegacyComment={loadLegacyComment}
          isOpen={selectedAuditId !== null}
          details={details}
          actor={details ? (actorById.get(details.actorUserId) ?? null) : null}
          currentActorPhotoUrl={
            details ? historicalActorPhotos?.[details.actorUserId] : undefined
          }
          pagePhotoUrl={pagePhotoUrl}
          pageName={pageName}
          isLoading={isDetailsLoading}
          error={detailsError}
          onClose={closeDetails}
          onRetry={retryDetails}
        />
      </AuditDetailsRenderBoundary>
    </Container>
  );
}
