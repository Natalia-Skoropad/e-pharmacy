import type { AdminOrderListQuery } from '@e-pharmacy/types/admin';

import { buildAdminOrdersPath } from './admin-orders-paths';

//===================================================================

type DrawerChoice<T> = NonNullable<T> | 'all';

//===================================================================

export type AdminOrderDrawerFilters = Readonly<{
  date: Readonly<{ from: string; to: string }>;
  deliveryMethod: DrawerChoice<AdminOrderListQuery['deliveryMethod']>;
  paymentMethod: DrawerChoice<AdminOrderListQuery['paymentMethod']>;
  status: DrawerChoice<AdminOrderListQuery['status']>;
  createdByType: DrawerChoice<AdminOrderListQuery['createdByType']>;
}>;

//===================================================================

export function getAdminOrderDrawerFilters(
  query: AdminOrderListQuery
): AdminOrderDrawerFilters {
  return {
    date: { from: query.dateFrom ?? '', to: query.dateTo ?? '' },
    deliveryMethod: query.deliveryMethod ?? 'all',
    paymentMethod: query.paymentMethod ?? 'all',
    status: query.status ?? 'all',
    createdByType: query.createdByType ?? 'all',
  };
}

//===================================================================

export function buildAdminOrderDrawerPath(
  query: AdminOrderListQuery,
  filters: AdminOrderDrawerFilters
): string {
  const next = {
    ...query,

    dateFrom: filters.date.from || undefined,
    dateTo: filters.date.to || undefined,

    deliveryMethod:
      filters.deliveryMethod === 'all' ? undefined : filters.deliveryMethod,

    paymentMethod:
      filters.paymentMethod === 'all' ? undefined : filters.paymentMethod,

    status: filters.status === 'all' ? undefined : filters.status,

    createdByType:
      filters.createdByType === 'all' ? undefined : filters.createdByType,
  };

  // Selecting the current value does not reset the current page.
  const path = buildAdminOrdersPath(next);

  return path === buildAdminOrdersPath(query)
    ? path
    : buildAdminOrdersPath({ ...next, page: 1 });
}

//===================================================================

/** Each optional selection counts once; the fixed scope and pagination
 * are never active filters. Both forms of exact order selection are one. */
export function countAdminOrderActiveFilters(
  query: AdminOrderListQuery
): number {
  return [
    query.ownerId,
    query.pharmacyId,
    query.clientId,
    query.orderId || query.orderNumber,
    query.dateFrom || query.dateTo,
    query.deliveryMethod,
    query.paymentMethod,
    query.status,
    query.createdByType,
  ].filter(Boolean).length;
}

//===================================================================

/** Drawer Reset uses the same registry-wide rule, including upstream scope.
 * Do not substitute a new global parent when clearing embedded filters. */
export function buildAdminOrdersResetPath(query: AdminOrderListQuery): string {
  return buildAdminOrdersPath({
    scope: query.scope,
    scopeId: query.scopeId,
    perPage: query.perPage,
    page: 1,
  });
}
