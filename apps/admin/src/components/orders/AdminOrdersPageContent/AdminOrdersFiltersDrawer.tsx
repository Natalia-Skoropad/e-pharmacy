'use client';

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

import { ProfileResourceState } from '@e-pharmacy/ui/profile';

import {
  getAdminOrderDrawerFilters,
  type AdminOrderDrawerFilters,
} from '@/lib/orders/admin-orders-drawer-filters';

import type { AdminOrdersRouteQuery } from '@/lib/orders/admin-orders-paths';

import {
  getAdminOrderDateScopeKey,
  type AdminOrderDatesResource,
} from './admin-orders-resource';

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

export function AdminOrdersFiltersDrawer({
  query,
  datesResource,
  hasActiveFilters,
  isNavigating,
  onChange,
  onClose,
  onReset,
  onRetry,
}: Readonly<{
  query: AdminOrdersRouteQuery;
  datesResource: AdminOrderDatesResource;
  hasActiveFilters: boolean;
  isNavigating: boolean;
  onChange: (filters: AdminOrderDrawerFilters) => void;
  onClose: () => void;
  onReset: () => void;
  onRetry: () => void;
}>) {
  return (
    <OrderFiltersDrawer
      idPrefix="admin-orders"
      filters={getAdminOrderDrawerFilters(query)}
      presentation={presentation}
      hasActiveFilters={hasActiveFilters}
      availableDates={datesResource.dates}
      dateContextKey={getAdminOrderDateScopeKey(query)}
      relatedProduct={query.scope === 'product'}
      isNavigating={isNavigating}
      dateFeedback={
        datesResource.kind === 'error' ? (
          <ProfileResourceState
            variant="error"
            title="Order dates could not be loaded"
            description="Available order dates are temporarily unavailable."
            retryLabel="Try again"
            onRetry={onRetry}
          />
        ) : datesResource.kind === 'loading' ? (
          <ProfileResourceState
            variant="loading"
            title="Loading order dates"
            description="Finding dates for the selected orders."
          />
        ) : undefined
      }
      onChange={onChange}
      onClose={onClose}
      onReset={onReset}
    />
  );
}
