import {
  Building2,
  Boxes,
  BriefcaseBusiness,
  FileText,
  MapPinned,
  PackageSearch,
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
  ADMIN_AUDIT_SECTIONS,
  type AdminAuditAction,
  type AdminAuditActorType,
  type AdminAuditSection,
} from '@e-pharmacy/validation/audit';

import {
  getAdminAuditActionLabel,
  getAdminAuditDisplayType,
  ADMIN_PHARMACY_OWNER_ACTIVITY_ACTIONS,
  getAdminAuditActorTypeLabel,
  getAdminAuditSectionLabel,
  getProductRequestActivityActions,
  getOwnerActivityActions,
  getPharmacyActivityActions,
  getOrderActivityActions,
  PRODUCT_ACTIVITY_ACTIONS,
  ADMIN_CLIENT_ACTIVITY_ACTIONS,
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
  if (action.startsWith('ownProduct.')) return 'ownProducts';
  if (action.startsWith('order.')) return 'orders';
  if (action.startsWith('pharmacyOwner.')) return 'pharmacyOwners';
  if (action.startsWith('pharmacy.')) return 'pharmacies';
  if (action.startsWith('productCategory.')) return 'categories';
  if (action.startsWith('position.')) return 'positions';
  if (action.startsWith('client.')) return 'clients';
  if (action.startsWith('product.')) return 'products';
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
    case 'ownProducts':
      return <Boxes size={size} />;
    case 'products':
      return <PackageSearch size={size} />;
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

const SECTION_OPTIONS: Array<SelectOption<ActivityHistoryFilters['section']>> =
  [
    { value: '', label: 'All sections' },

    ...ADMIN_AUDIT_SECTIONS.filter(
      (section) => section !== 'profile' && section !== 'ownProducts'
    ).map((section) => ({
      value: section,
      label: getAdminAuditSectionLabel(section),
      content: withIcon(section, getAdminAuditSectionLabel(section)),
    })),
  ];

//===================================================================

const ACTOR_TYPE_OPTIONS: Array<
  SelectOption<ActivityHistoryFilters['actorType']>
> = [
  { value: '', label: 'All' },

  ...(['employee', 'pharmacyEmployee', 'client'] as const).map((actorType) => ({
    value: actorType,
    label: getAdminAuditActorTypeLabel(actorType),

    content: (
      <span className={css.option}>
        <span className={css.optionIcon}>
          {actorType === 'employee' ? (
            <UserRound size={16} />
          ) : (
            <UserRoundCog size={16} />
          )}
        </span>

        {getAdminAuditActorTypeLabel(actorType)}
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
  sectionLabel?: (section: AdminAuditSection) => string;
  pharmacyScoped?: boolean;
  productRequestScoped?: boolean;
  productScoped?: boolean;
  clientScoped?: boolean;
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
  sectionLabel = getAdminAuditSectionLabel,
  pharmacyScoped = false,
  productRequestScoped = false,
  productScoped = false,
  clientScoped = false,
  cabinetLabel,
  onChange,
  onClose,
  onReset,
}: ActivityFiltersDrawerProps) {
  const requestActions = getProductRequestActivityActions({
    cabinet: cabinetLabel,
    productRequestScoped,
  });

  const sectionOptions =
    clientScoped || productScoped || productRequestScoped || pharmacyScoped
      ? SECTION_OPTIONS.filter(
          (option) =>
            !option.value ||
            option.value ===
              (clientScoped
                ? 'clients'
                : productScoped
                  ? 'products'
                  : productRequestScoped
                    ? 'productRequests'
                    : 'pharmacies')
        )
      : availableSections
        ? [
            { value: '' as const, label: 'All sections' },
            ...availableSections.map((section) => ({
              value: section,
              label: sectionLabel(section),
              content: withIcon(section, sectionLabel(section)),
            })),
          ]
        : SECTION_OPTIONS;

  const pharmacyActions = getPharmacyActivityActions({
    cabinet: cabinetLabel,
    pharmacyScoped,
  });

  const orderActions = getOrderActivityActions({ cabinet: cabinetLabel });

  const ownerActions =
    cabinetLabel === 'Pharmacy'
      ? getOwnerActivityActions(filters.section)
      : undefined;

  const actionOptions: Array<SelectOption<ActivityHistoryFilters['action']>> =
    cabinetLabel === 'Admin' && filters.section === 'pharmacyOwners'
      ? [
          { value: '', label: 'All actions' },

          ...ADMIN_PHARMACY_OWNER_ACTIVITY_ACTIONS.map((action) => ({
            value: action,
            label: getAdminAuditDisplayType(action),

            content: withIcon(
              'pharmacyOwners',
              getAdminAuditDisplayType(action)
            ),
          })),
        ]
      : cabinetLabel === 'Admin' && filters.section === 'clients'
        ? ACTION_OPTIONS.filter(
            (option) =>
              !option.value ||
              ADMIN_CLIENT_ACTIVITY_ACTIONS.some(
                (action) => action === option.value
              )
          )
        : ownerActions
          ? [
              { value: '', label: 'All actions' },
              ...ownerActions.map((action) => ({
                value: action,
                label: getAdminAuditActionLabel(action),

                content: withIcon(
                  filters.section as AdminAuditSection,
                  getAdminAuditActionLabel(action)
                ),
              })),
            ]
          : filters.section === 'products'
            ? [
                { value: '', label: 'All actions' },

                ...PRODUCT_ACTIVITY_ACTIONS.map((action) => ({
                  value: action,
                  label: getAdminAuditActionLabel(action),

                  content: withIcon(
                    'products',
                    getAdminAuditActionLabel(action)
                  ),
                })),
              ]
            : filters.section === 'productRequests'
              ? [
                  { value: '', label: 'All actions' },

                  ...requestActions.map((action) => ({
                    value: action,
                    label: getAdminAuditActionLabel(action),

                    content: withIcon(
                      'productRequests',
                      getAdminAuditActionLabel(action)
                    ),
                  })),
                ]
              : filters.section === 'pharmacies'
                ? [
                    { value: '', label: 'All actions' },

                    ...pharmacyActions.map((action) => ({
                      value: action,
                      label: getAdminAuditActionLabel(action),

                      content: withIcon(
                        'pharmacies',
                        getAdminAuditActionLabel(action)
                      ),
                    })),
                  ]
                : filters.section === 'orders'
                  ? ACTION_OPTIONS.filter(
                      (option) =>
                        !option.value ||
                        orderActions.some((action) => action === option.value)
                    )
                  : ACTION_OPTIONS.filter(
                      (option) =>
                        !option.value ||
                        (filters.section &&
                          getActionSection(option.value) === filters.section &&
                          !option.value.startsWith('pharmacyEmployee.') &&
                          !option.value.startsWith('client.comment.') &&
                          !option.value.startsWith('ownProduct.comment.') &&
                          (!availableActions ||
                            availableActions.includes(option.value)))
                    );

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
                description:
                  'Change type becomes available after you choose a section.',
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
          options={sectionOptions}
          isActive={Boolean(filters.section)}
          onChange={(section) =>
            onChange({ ...filters, section, action: '', changeType: '' })
          }
        />
      </div>

      <SelectField
        id="admin-audit-action-filter"
        label="Change type"
        value={filters.action}
        disabled={!filters.section}
        options={actionOptions}
        isActive={Boolean(filters.action)}
        onChange={(action) => onChange({ ...filters, action, changeType: '' })}
      />

      {availableActorTypes?.length === 0 ? null : (
        <SelectField
          id="admin-audit-actor-type-filter"
          label="Changed by"
          value={filters.actorType}
          options={ACTOR_TYPE_OPTIONS.filter(
            (option) =>
              !option.value ||
              !availableActorTypes ||
              availableActorTypes.includes(option.value)
          )}
          isActive={Boolean(filters.actorType)}
          onChange={(actorType) =>
            onChange({
              ...filters,
              actorType,
              employeeUserId: '',
            })
          }
        />
      )}
    </FilterDrawer>
  );
}
