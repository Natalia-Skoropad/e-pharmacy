'use client';

import type { ReactNode } from 'react';

import {
  DELIVERY_METHODS,
  ORDER_CREATED_BY_TYPES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
} from '@e-pharmacy/config/orders';

import {
  ORDER_CREATED_BY_LABELS,
  ORDER_STATUS_PRESENTATION,
  PAYMENT_METHOD_LABELS,
  DELIVERY_METHOD_LABELS,
} from '@e-pharmacy/config/presentation';

import {
  OrderFiltersDrawer,
  type OrderDrawerPresentation,
} from '@e-pharmacy/ui/overlays';

import type { OrdersFilterState } from '@/lib/orders/orders-filters';

//===================================================================

type OrdersFiltersDrawerProps = Readonly<{
  filters: OrdersFilterState;
  hasActiveFilters: boolean;
  availableDates: readonly string[];
  dateContextKey?: string;
  dateFeedback?: ReactNode;
  onChange: (filters: OrdersFilterState) => void;
  onClose: () => void;
  onReset: () => void;
  relatedProduct?: boolean;
}>;

//===================================================================

const presentation = {
  deliveryMethods: DELIVERY_METHODS,
  deliveryLabels: DELIVERY_METHOD_LABELS,
  paymentMethods: PAYMENT_METHODS,
  paymentLabels: PAYMENT_METHOD_LABELS,
  statuses: ORDER_STATUSES,
  statusPresentation: ORDER_STATUS_PRESENTATION,
  createdByTypes: ORDER_CREATED_BY_TYPES,
  createdByLabels: ORDER_CREATED_BY_LABELS,
} satisfies OrderDrawerPresentation;

//===================================================================

function OrdersFiltersDrawer({
  filters,
  onChange,
  ...props
}: OrdersFiltersDrawerProps) {
  return (
    <OrderFiltersDrawer
      {...props}
      idPrefix="orders"
      filters={filters}
      presentation={presentation}
      onChange={(next) => onChange({ ...filters, ...next })}
    />
  );
}

export default OrdersFiltersDrawer;
export { OrdersFiltersDrawer };
