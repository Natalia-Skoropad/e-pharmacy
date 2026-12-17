import { CheckCircle2, CircleMinus, Repeat2 } from 'lucide-react';

import { getBusinessCalendarDate } from '@e-pharmacy/utils/date';
import { USER_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';

import { StatusBadge } from '@e-pharmacy/ui/statistics';
import { FilterDrawer } from '@e-pharmacy/ui/overlays';

import {
  DateFilter,
  SelectField,
  type SelectOption,
} from '@e-pharmacy/ui/forms';

import { buildAdminClientsPath } from '@/lib/clients/admin-clients-paths';

import css from './AdminClientsFiltersDrawer.module.css';

//===================================================================

type AdminClientsFiltersState = Readonly<{
  ownerId?: string;
  pharmacyId?: string;
  clientId?: string;
  status?: 'active' | 'blocked';
  successfulOrders?: 'repeat' | 'successful' | 'other';
  createdFrom?: string;
  createdTo?: string;
  page?: number;
  perPage?: 20 | 50 | 100;
}>;

//===================================================================

type AdminClientsFiltersDrawerProps = Readonly<{
  filters: AdminClientsFiltersState;
  hasActiveFilters: boolean;
  productScoped?: boolean;
  resetHref?: string;
  minDate?: string | null;
  maxDate?: string | null;
  availableDates?: readonly string[];
  onChange: (filters: AdminClientsFiltersState) => void;
  onClose: () => void;
  onReset: () => void;
}>;

//===================================================================

const CLIENT_STATUS_OPTIONS: Array<SelectOption<string>> = [
  { value: 'all', label: 'All statuses' },
  {
    value: 'active',
    label: 'Active',
    content: <StatusBadge {...USER_STATUS_PRESENTATION.active} />,
  },
  {
    value: 'blocked',
    label: 'Blocked',
    content: <StatusBadge {...USER_STATUS_PRESENTATION.blocked} />,
  },
];

const SUCCESSFUL_ORDERS_OPTIONS: Array<SelectOption<string>> = [
  { value: 'all', label: 'All' },
  {
    value: 'repeat',
    label: 'Repeat clients',

    content: (
      <span className={css.orderOption}>
        <span className={css.orderIcon}>
          <Repeat2 size={15} aria-hidden="true" />
        </span>
        Repeat clients
      </span>
    ),
  },
  {
    value: 'successful',
    label: 'Clients with successful orders',

    content: (
      <span className={css.orderOption}>
        <span className={css.orderIcon}>
          <CheckCircle2 size={15} aria-hidden="true" />
        </span>
        Clients with successful orders
      </span>
    ),
  },
  {
    value: 'other',
    label: 'Other clients',

    content: (
      <span className={css.orderOption}>
        <span className={css.orderIcon}>
          <CircleMinus size={15} aria-hidden="true" />
        </span>
        Other clients
      </span>
    ),
  },
];

//===================================================================

export function AdminClientsFiltersDrawer({
  filters,
  hasActiveFilters,
  productScoped = false,
  resetHref,
  minDate,
  maxDate,
  availableDates,
  onChange,
  onClose,
  onReset,
}: AdminClientsFiltersDrawerProps) {
  return (
    <FilterDrawer
      id="admin-clients-filters-panel"
      eyebrow="Clients"
      hasActiveFilters={hasActiveFilters}
      resetHref={
        resetHref ??
        buildAdminClientsPath({ perPage: filters.perPage, page: 1 })
      }
      onClose={onClose}
      onReset={() => {
        onReset();
        onClose();
      }}
    >
      <DateFilter
        id="admin-clients-created-date-filter"
        label={productScoped ? 'First order date' : 'Client added'}
        minDate={minDate ?? undefined}
        maxDate={maxDate ?? getBusinessCalendarDate() ?? undefined}
        availableDates={availableDates}
        disabled={!minDate}
        value={{
          from: filters.createdFrom ?? '',
          to: filters.createdTo ?? '',
        }}
        isActive={Boolean(filters.createdFrom || filters.createdTo)}
        applyOnSubmit
        applyLabel="Apply"
        onChange={(range) =>
          onChange({
            ...filters,

            createdFrom: range.from || undefined,
            createdTo: range.to || undefined,
            page: 1,
          })
        }
      />

      <SelectField
        id="admin-clients-status"
        label="Client status"
        value={filters.status ?? 'all'}
        options={CLIENT_STATUS_OPTIONS}
        isActive={Boolean(filters.status)}
        onChange={(status) =>
          onChange({
            ...filters,

            status:
              status === 'active' || status === 'blocked' ? status : undefined,

            page: 1,
          })
        }
      />

      {!productScoped ? (
        <SelectField
          id="admin-clients-successful-orders"
          label="Successful orders"
          value={filters.successfulOrders ?? 'all'}
          options={SUCCESSFUL_ORDERS_OPTIONS}
          isActive={Boolean(filters.successfulOrders)}
          onChange={(successfulOrders) =>
            onChange({
              ...filters,

              successfulOrders:
                successfulOrders === 'repeat' ||
                successfulOrders === 'successful' ||
                successfulOrders === 'other'
                  ? successfulOrders
                  : undefined,

              page: 1,
            })
          }
        />
      ) : null}
    </FilterDrawer>
  );
}
