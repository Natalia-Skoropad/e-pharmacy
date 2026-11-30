import {
  Building2,
  BriefcaseBusiness,
  FileText,
  MapPinned,
  Package,
  FilePlus2,
  ShoppingBag,
  Tags,
  UsersRound,
  UserCog,
  Search,
  History,
  Star,
  UserRound,
  UserRoundCog,
} from 'lucide-react';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ACTOR_TYPES,
  ADMIN_AUDIT_SECTIONS,
  type AdminAuditAction,
  type AdminAuditActorType,
  type AdminAuditSection,
} from '@e-pharmacy/validation/audit';

import {
  getAdminAuditActionLabel,
  getAdminAuditSectionLabel,
} from '@e-pharmacy/validation/audit';

import { DateFilter, SelectField, type SelectOption } from '../../forms';
import { FilterDrawer, InfoTooltip } from '../../overlays';

import css from './ActivityFiltersDrawer.module.css';

//===================================================================

export type ActivityHistoryFilters = Readonly<{
  dateFrom: string;
  dateTo: string;
  action: '' | AdminAuditAction;
  changeType: '' | 'status' | 'data';
  section: '' | AdminAuditSection;
  actorType: '' | AdminAuditActorType;
  employeeUserId: string;
  ownerUserId: string;
}>;

//===================================================================

export const DEFAULT_ACTIVITY_HISTORY_FILTERS: ActivityHistoryFilters = {
  dateFrom: '',
  dateTo: '',
  action: '',
  changeType: '',
  section: '',
  actorType: '',
  employeeUserId: '',
  ownerUserId: '',
};

//===================================================================

// Map each recorded action to the same section represented in the Admin sidebar.
function getActionSection(action: AdminAuditAction): AdminAuditSection {
  if (action.startsWith('order.')) return 'orders';
  if (action.startsWith('pharmacyOwner.')) return 'pharmacyOwners';
  if (action.startsWith('pharmacy.')) return 'pharmacies';
  if (action.startsWith('productCategory.')) return 'categories';
  if (action.startsWith('position.')) return 'positions';
  if (action.startsWith('client.comment.')) return 'clients';
  if (action.startsWith('productRequest.')) return 'productRequests';

  return 'employees';
}

//===================================================================

function sectionIcon(section: AdminAuditSection) {
  const size = 16;

  switch (section) {
    case 'pharmacyOwners':
      return <UserCog size={size} />;
    case 'pharmacies':
      return <Building2 size={size} />;
    case 'products':
      return <Package size={size} />;
    case 'productRequests':
      return <FilePlus2 size={size} />;
    case 'orders':
      return <ShoppingBag size={size} />;
    case 'clients':
      return <UsersRound size={size} />;
    case 'productReviews':
    case 'pharmacyReviews':
      return <Star size={size} />;
    case 'employees':
    case 'profile':
      return <UserCog size={size} />;
    case 'positions':
      return <BriefcaseBusiness size={size} />;
    case 'categories':
      return <Tags size={size} />;
    case 'sitePages':
      return <FileText size={size} />;
  }
}

//===================================================================

function withIcon(section: AdminAuditSection, label: string) {
  return (
    <span className={css.option}>
      <span className={css.optionIcon}>{sectionIcon(section)}</span>
      {label}
    </span>
  );
}

//===================================================================

const ACTION_OPTIONS: Array<SelectOption<ActivityHistoryFilters['action']>> = [
  { value: '', label: 'All actions' },

  ...ADMIN_AUDIT_ACTIONS.map((action) => ({
    value: action,
    label: getAdminAuditActionLabel(action),

    content: withIcon(
      getActionSection(action),
      getAdminAuditActionLabel(action)
    ),
  })),
];

//===================================================================

const PHARMACY_CHANGE_TYPE_OPTIONS: Array<
  SelectOption<ActivityHistoryFilters['changeType']>
> = [
  { value: '', label: 'All changes' },
  {
    value: 'status',
    label: 'Pharmacy status changed',
    content: withIcon('pharmacies', 'Pharmacy status changed'),
  },
  {
    value: 'data',
    label: 'Pharmacy data changed',
    content: withIcon('pharmacies', 'Pharmacy data changed'),
  },
];

//===================================================================

const SECTION_OPTIONS: Array<SelectOption<ActivityHistoryFilters['section']>> =
  [
    { value: '', label: 'All sections' },

    ...ADMIN_AUDIT_SECTIONS.filter((section) => section !== 'profile').map(
      (section) => ({
        value: section,
        label: getAdminAuditSectionLabel(section),
        content: withIcon(section, getAdminAuditSectionLabel(section)),
      })
    ),
  ];

//===================================================================

const ACTOR_TYPE_LABELS: Readonly<Record<AdminAuditActorType, string>> = {
  employee: 'Employee',
  pharmacyOwner: 'Pharmacy owner',
  pharmacyEmployee: 'Pharmacy employee',
  client: 'Client',
};

//===================================================================

const ACTOR_TYPE_OPTIONS: Array<
  SelectOption<ActivityHistoryFilters['actorType']>
> = [
  { value: '', label: 'All' },

  ...ADMIN_AUDIT_ACTOR_TYPES.map((actorType) => ({
    value: actorType,
    label: ACTOR_TYPE_LABELS[actorType],

    content: (
      <span className={css.option}>
        <span className={css.optionIcon}>
          {actorType === 'employee' ? (
            <UserRound size={16} />
          ) : actorType === 'pharmacyOwner' ? (
            <UserCog size={16} />
          ) : (
            <UserRoundCog size={16} />
          )}
        </span>
        {ACTOR_TYPE_LABELS[actorType]}
      </span>
    ),
  })),
];

//===================================================================

type ActivityFiltersDrawerProps = Readonly<{
  filters: ActivityHistoryFilters;
  hasActiveFilters: boolean;
  minDate?: string;
  availableActions?: readonly AdminAuditAction[];
  availableSections?: readonly AdminAuditSection[];
  availableActorTypes?: readonly AdminAuditActorType[];
  employeeActorType?: AdminAuditActorType;
  unifiedActorSearch?: boolean;
  sectionLabel?: (section: AdminAuditSection) => string;
  pharmacyScoped?: boolean;
  productRequestScoped?: boolean;
  cabinetLabel: 'Admin' | 'Pharmacy';
  onChange: (filters: ActivityHistoryFilters) => void;
  onClose: () => void;
  onReset: () => void;
}>;

//===================================================================

export function ActivityFiltersDrawer({
  filters,
  hasActiveFilters,
  minDate,
  availableActions,
  availableSections,
  availableActorTypes,
  employeeActorType = 'employee',
  unifiedActorSearch = false,
  sectionLabel = getAdminAuditSectionLabel,
  pharmacyScoped = false,
  productRequestScoped = false,
  cabinetLabel,
  onChange,
  onClose,
  onReset,
}: ActivityFiltersDrawerProps) {
  const commentActions: readonly AdminAuditAction[] =
    cabinetLabel === 'Admin'
      ? ['productRequest.comment.created', 'productRequest.comment.deleted']
      : [
          'productRequest.pharmacyComment.created',
          'productRequest.pharmacyComment.deleted',
        ];

  const isVisibleAction = (action: AdminAuditAction) =>
    (!action.startsWith('productRequest.comment.') &&
      !action.startsWith('productRequest.pharmacyComment.')) ||
    commentActions.includes(action);

  return (
    <FilterDrawer
      id="activity-history-filters-panel"
      eyebrow="Activity history"
      hasActiveFilters={hasActiveFilters}
      onClose={onClose}
      onReset={() => {
        onReset();
        onClose();
      }}
    >
      <DateFilter
        id="admin-audit-date-filter"
        label="Date /time"
        value={{ from: filters.dateFrom, to: filters.dateTo }}
        isActive={Boolean(filters.dateFrom || filters.dateTo)}
        minDate={minDate}
        disabled={!minDate}
        applyOnSubmit
        applyLabel="Apply"
        onChange={(value) =>
          onChange({
            ...filters,
            dateFrom: value.from,
            dateTo: value.to,
          })
        }
      />

      <div className={css.sectionFilter}>
        <span className={css.help}>
          <InfoTooltip
            label="How activity filters work"
            title="Choose a section first"
            icon={<History size={19} />}
            escapeOverflow
            items={[
              {
                title: 'Select a section',
                description: productRequestScoped
                  ? 'Change type is limited to this product request.'
                  : 'Change type becomes available after you choose a section.',
                icon: <MapPinned size={17} />,
              },
              {
                title: 'Narrow the changes',
                description:
                  'Available change types are specific to the selected section.',
                icon: <Search size={17} />,
              },
            ]}
          />
        </span>
        <SelectField
          id="admin-audit-section-filter"
          label="Section name"
          value={filters.section}
          options={
            availableSections
              ? [
                  { value: '', label: 'All sections' },
                  ...availableSections.map((section) => ({
                    value: section,
                    label: sectionLabel(section),
                    content: withIcon(section, sectionLabel(section)),
                  })),
                ]
              : SECTION_OPTIONS
          }
          isActive={Boolean(filters.section)}
          onChange={(section) =>
            onChange({ ...filters, section, action: '', changeType: '' })
          }
        />
      </div>

      {productRequestScoped ? (
        <SelectField<
          | ActivityHistoryFilters['action']
          | ActivityHistoryFilters['changeType']
        >
          id="admin-audit-action-filter"
          label="Change type"
          value={filters.action || filters.changeType}
          options={[
            { value: '', label: 'All change types' },
            {
              value: 'status',
              label: 'Product request status changed',

              content: withIcon(
                'productRequests',
                'Product request status changed'
              ),
            },
            {
              value: 'data',
              label: 'Product request data changed',

              content: withIcon(
                'productRequests',
                'Product request data changed'
              ),
            },

            ...commentActions.map((action) => ({
              value: action,
              label: getAdminAuditActionLabel(action),

              content: withIcon(
                'productRequests',
                getAdminAuditActionLabel(action)
              ),
            })),
          ]}
          isActive={Boolean(filters.action || filters.changeType)}
          onChange={(value) =>
            onChange({
              ...filters,
              action: value === 'status' || value === 'data' ? '' : value,
              changeType: value === 'status' || value === 'data' ? value : '',
            })
          }
        />
      ) : pharmacyScoped || filters.section === 'pharmacies' ? (
        <SelectField
          id="admin-audit-action-filter"
          label="Change type"
          value={filters.changeType}
          options={PHARMACY_CHANGE_TYPE_OPTIONS}
          isActive={Boolean(filters.changeType)}
          onChange={(changeType) =>
            onChange({ ...filters, changeType, action: '' })
          }
        />
      ) : (
        <SelectField
          id="admin-audit-action-filter"
          label="Change type"
          value={filters.action}
          disabled={!filters.section}
          options={ACTION_OPTIONS.filter(
            (option) =>
              !option.value ||
              (filters.section &&
                getActionSection(option.value) === filters.section &&
                isVisibleAction(option.value) &&
                (!availableActions ||
                  availableActions.includes(option.value) ||
                  commentActions.includes(option.value)))
          )}
          isActive={Boolean(filters.action)}
          onChange={(action) =>
            onChange({ ...filters, action, changeType: '' })
          }
        />
      )}

      {availableActorTypes?.length === 0 ? null : (
        <SelectField
          id="admin-audit-actor-type-filter"
          label="Changed by"
          value={filters.actorType}
          options={
            unifiedActorSearch
              ? ACTOR_TYPE_OPTIONS.filter(
                  (option) =>
                    !option.value ||
                    (option.value !== 'pharmacyOwner' &&
                      (!availableActorTypes ||
                        availableActorTypes.includes(option.value)))
                ).map((option) =>
                  option.value === 'employee'
                    ? {
                        ...option,
                        label: 'Admin employee',
                        content: (
                          <span className={css.option}>
                            <span className={css.optionIcon}>
                              <UserRound size={16} />
                            </span>
                            Admin employee
                          </span>
                        ),
                      }
                    : option
                )
              : availableActorTypes
                ? ACTOR_TYPE_OPTIONS.filter(
                    (option) =>
                      !option.value ||
                      availableActorTypes.includes(option.value)
                  )
                : ACTOR_TYPE_OPTIONS.filter(
                    (option) => option.value !== 'client'
                  )
          }
          isActive={Boolean(filters.actorType)}
          onChange={(actorType) =>
            onChange({
              ...filters,
              actorType,

              ...(actorType !== 'pharmacyOwner' ? { ownerUserId: '' } : {}),

              ...(unifiedActorSearch || actorType !== employeeActorType
                ? { employeeUserId: '' }
                : {}),
            })
          }
        />
      )}
    </FilterDrawer>
  );
}
