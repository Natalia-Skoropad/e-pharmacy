'use client';

import {
  Banknote,
  Landmark,
  MapPin,
  Truck,
  UserCog,
  UserRound,
} from 'lucide-react';

import type { ReactNode } from 'react';

import type {
  DeliveryMethod,
  OrderCreatedByType,
  OrderStatus,
  PaymentMethod,
} from '@e-pharmacy/types/orders';

import { DateFilter, type DateFilterValue } from '../../forms/DateFilter';
import { SelectField, type SelectOption } from '../../forms/SelectField';

import {
  StatusBadge,
  type StatusBadgeProps,
} from '../../statistics/StatusBadge';

import { FilterDrawer } from '../FilterDrawer';

import css from './OrderFiltersDrawer.module.css';

//===================================================================

type AllOr<T extends string> = T | 'all';

//===================================================================

export type OrderDrawerFilterState = Readonly<{
  date: DateFilterValue;
  deliveryMethod: AllOr<DeliveryMethod>;
  paymentMethod: AllOr<PaymentMethod>;
  status: AllOr<OrderStatus>;
  createdByType: AllOr<OrderCreatedByType>;
}>;

//===================================================================

export type OrderDrawerPresentation = Readonly<{
  deliveryMethods: readonly DeliveryMethod[];
  deliveryLabels: Readonly<Record<DeliveryMethod, string>>;
  paymentMethods: readonly PaymentMethod[];
  paymentLabels: Readonly<Record<PaymentMethod, string>>;
  statuses: readonly OrderStatus[];
  statusPresentation: Readonly<Record<OrderStatus, StatusBadgeProps>>;
  createdByTypes: readonly OrderCreatedByType[];
  createdByLabels: Readonly<Record<OrderCreatedByType, string>>;
}>;

//===================================================================

export type OrderFiltersDrawerProps = Readonly<{
  availableDates: readonly string[];
  idPrefix: string;
  filters: OrderDrawerFilterState;
  presentation: OrderDrawerPresentation;
  hasActiveFilters: boolean;
  dateFeedback?: ReactNode;
  dateContextKey?: string;
  relatedProduct?: boolean;
  isNavigating?: boolean;
  onChange: (filters: OrderDrawerFilterState) => void;
  onClose: () => void;
  onReset: () => void;
}>;

//===================================================================

function filterOption(label: string, icon: ReactNode) {
  return (
    <span className={css.orderFilterOption}>
      <span className={css.orderFilterIcon} aria-hidden="true">
        {icon}
      </span>
      <span>{label}</span>
    </span>
  );
}

//===================================================================

function withAll<T extends string>(
  options: readonly SelectOption<T>[]
): readonly SelectOption<AllOr<T>>[] {
  return [{ value: 'all', label: 'All' }, ...options];
}

//===================================================================

/** Presentation only: the host owns navigation, scope and available dates. */
export function OrderFiltersDrawer({
  idPrefix,
  filters,
  presentation,
  hasActiveFilters,
  availableDates,
  dateFeedback,
  dateContextKey,
  relatedProduct = false,
  isNavigating = false,
  onChange,
  onClose,
  onReset,
}: OrderFiltersDrawerProps) {
  const deliveryOptions = withAll(
    presentation.deliveryMethods.map((value) => ({
      value,
      label: presentation.deliveryLabels[value],

      content: filterOption(
        presentation.deliveryLabels[value],
        value === 'pickup' ? <MapPin size={16} /> : <Truck size={16} />
      ),
    }))
  );

  const paymentOptions = withAll(
    presentation.paymentMethods.map((value) => ({
      value,
      label: presentation.paymentLabels[value],

      content: filterOption(
        presentation.paymentLabels[value],
        value === 'cash' ? <Banknote size={16} /> : <Landmark size={16} />
      ),
    }))
  );

  const statusOptions = withAll(
    presentation.statuses.map((value) => ({
      value,
      label: presentation.statusPresentation[value].label,
      content: <StatusBadge {...presentation.statusPresentation[value]} />,
    }))
  );

  const createdByOptions = withAll(
    presentation.createdByTypes.map((value) => ({
      value,
      label: presentation.createdByLabels[value],

      content: filterOption(
        presentation.createdByLabels[value],
        value === 'client' ? <UserRound size={16} /> : <UserCog size={16} />
      ),
    }))
  );

  const hasDate = Boolean(filters.date.from || filters.date.to);

  return (
    <FilterDrawer
      id={`${idPrefix}-filters-panel`}
      eyebrow="Orders"
      hasActiveFilters={hasActiveFilters}
      resetDisabled={isNavigating}
      onClose={onClose}
      onReset={() => {
        onReset();
        onClose();
      }}
    >
      <DateFilter
        key={dateContextKey}
        id={`${idPrefix}-date-filter`}
        minDate={availableDates[0]}
        maxDate={availableDates.at(-1)}
        availableDates={availableDates}
        disabled={isNavigating || (availableDates.length === 0 && !hasDate)}
        label="Order date"
        value={filters.date}
        isActive={hasDate}
        applyOnSubmit
        allowEmptyApply
        applyLabel="Apply"
        onChange={(date) => onChange({ ...filters, date })}
      />

      {dateFeedback}

      {!relatedProduct ? (
        <>
          <SelectField
            id={`${idPrefix}-delivery-method`}
            label="Delivery method"
            value={filters.deliveryMethod}
            options={deliveryOptions}
            isActive={filters.deliveryMethod !== 'all'}
            disabled={isNavigating}
            onChange={(deliveryMethod) =>
              onChange({ ...filters, deliveryMethod })
            }
          />

          <SelectField
            id={`${idPrefix}-payment-method`}
            label="Payment method"
            value={filters.paymentMethod}
            options={paymentOptions}
            isActive={filters.paymentMethod !== 'all'}
            disabled={isNavigating}
            onChange={(paymentMethod) =>
              onChange({ ...filters, paymentMethod })
            }
          />
        </>
      ) : null}

      <SelectField
        id={`${idPrefix}-status`}
        label="Order status"
        value={filters.status}
        options={statusOptions}
        isActive={filters.status !== 'all'}
        disabled={isNavigating}
        onChange={(status) => onChange({ ...filters, status })}
      />

      {!relatedProduct ? (
        <SelectField
          id={`${idPrefix}-created-by`}
          label="Created by"
          value={filters.createdByType}
          options={createdByOptions}
          isActive={filters.createdByType !== 'all'}
          disabled={isNavigating}
          onChange={(createdByType) => onChange({ ...filters, createdByType })}
        />
      ) : null}
    </FilterDrawer>
  );
}
