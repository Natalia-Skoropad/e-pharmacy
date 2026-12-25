import { isApiError } from '@e-pharmacy/api-client/transport';

import type {
  AdminOrderListQuery,
  AdminOrderListResponse,
} from '@e-pharmacy/types/admin';

import {
  buildAdminOrdersPath,
  type AdminOrdersRouteQuery,
} from '@/lib/orders/admin-orders-paths';

//===================================================================

type ReadOrders = (
  query: AdminOrderListQuery,
  options: Readonly<{ signal: AbortSignal }>
) => Promise<AdminOrderListResponse>;

//===================================================================

export type AdminOrdersResourceResult =
  | Readonly<{ kind: 'success'; data: AdminOrderListResponse }>
  | Readonly<{ kind: 'error'; description: string }>;

//===================================================================

type AdminOrdersSettledResult =
  | AdminOrdersResourceResult
  | Readonly<{ kind: 'redirect'; path: string }>;

//===================================================================

type LoadResult = AdminOrdersSettledResult | Readonly<{ kind: 'aborted' }>;

//===================================================================

function getOrdersError(error: unknown): string {
  if (isApiError(error)) {
    if (error.httpStatus === 403)
      return 'You do not have permission to view orders.';

    if (error.httpStatus === 400 || error.httpStatus === 404)
      return 'The selected order filters are unavailable.';

    if (error.transportCode === 'NETWORK_ERROR')
      return 'Could not reach the server. Check your connection and try again.';

    if (error.transportCode === 'TIMEOUT')
      return 'The request took too long. Please try again.';

    if (error.transportCode === 'INVALID_RESPONSE')
      return 'The server returned an unexpected orders response. Please try again.';
  }

  return 'Orders are temporarily unavailable.';
}

//===================================================================

/** Keep the complete, validated list response for table, statistics and filter UI.
 * Statistics are returned by this same request, without a second aggregation. */
export async function loadAdminOrdersResource(
  query: AdminOrdersRouteQuery,
  signal: AbortSignal,
  read: ReadOrders
): Promise<LoadResult> {
  if (signal.aborted) return { kind: 'aborted' };

  try {
    const data = await read(query, { signal });

    if (signal.aborted) return { kind: 'aborted' };

    if (data.perPage !== query.perPage)
      return {
        kind: 'error',
        description:
          'The server returned an unexpected orders response. Please try again.',
      };

    if (data.page !== query.page)
      return {
        kind: 'redirect',
        path: buildAdminOrdersPath({ ...query, page: data.page }),
      };

    return { kind: 'success', data };
  } catch (error: unknown) {
    if (signal.aborted) return { kind: 'aborted' };

    return { kind: 'error', description: getOrdersError(error) };
  }
}

//===================================================================

export type AdminOrdersSnapshot = Readonly<{
  query: AdminOrdersRouteQuery;
  retry: number;
  dateGeneration: Readonly<{ key: string }>;
  result: AdminOrdersSettledResult;
}>;

//===================================================================

export type AdminOrderDatesResource =
  | Readonly<{ kind: 'ready'; dates: readonly string[] }>
  | Readonly<{ kind: 'loading' | 'error'; dates: readonly [] }>;

//===================================================================

function getCurrentSnapshotResult(
  query: AdminOrdersRouteQuery,
  retry: number,
  snapshot: AdminOrdersSnapshot | null
): AdminOrdersSettledResult | null {
  // Query identity changes on every pathname transition, including A→B→A.
  // A prior response for the same URL cannot become current by accident.
  return snapshot?.query === query && snapshot.retry === retry
    ? snapshot.result
    : null;
}

//===================================================================

export function getAdminOrdersCurrentResult(
  query: AdminOrdersRouteQuery,
  retry: number,
  snapshot: AdminOrdersSnapshot | null
): AdminOrdersResourceResult | null {
  const result = getCurrentSnapshotResult(query, retry, snapshot);

  return result?.kind === 'redirect' ? null : result;
}

//===================================================================

/** A server page clamp belongs only to its original request. A user
 * transition takes precedence over any previously settled redirect. */
export function getAdminOrdersRedirectPath(
  query: AdminOrdersRouteQuery,
  retry: number,
  snapshot: AdminOrdersSnapshot | null,
  isNavigating: boolean
): string | undefined {
  if (isNavigating) return undefined;

  const result = getCurrentSnapshotResult(query, retry, snapshot);

  return result?.kind === 'redirect' ? result.path : undefined;
}

//===================================================================

export function getAdminOrderDateScopeKey(
  query: AdminOrdersRouteQuery
): string {
  // Matches backend datesMatch: fixed parent + owner/pharmacy/client only.
  return JSON.stringify([
    query.scope,
    query.scopeId,
    query.ownerId,
    query.pharmacyId,
    query.clientId,
  ]);
}

//===================================================================

export function getAdminOrderDatesResource(
  query: AdminOrdersRouteQuery,
  retry: number,
  snapshot: AdminOrdersSnapshot | null,
  dateGeneration: AdminOrdersSnapshot['dateGeneration']
): AdminOrderDatesResource {
  const current = getAdminOrdersCurrentResult(query, retry, snapshot);

  if (current?.kind === 'error') return { kind: 'error', dates: [] };

  // Keep confirmed calendar choices during independent filter/paging loads
  // within the same actor and date scope. Never reuse another scope's dates.
  if (
    snapshot?.result.kind === 'success' &&
    snapshot.dateGeneration === dateGeneration &&
    dateGeneration.key === getAdminOrderDateScopeKey(query)
  )
    return { kind: 'ready', dates: snapshot.result.data.availableOrderDates };

  return { kind: 'loading', dates: [] };
}
