import type {
  AdminOrderListQuery,
  AdminOrderOptionKind,
  AdminOrderOption,
  AdminOrderOptionsQuery,
  AdminOrderOptionsResponse,
} from '@e-pharmacy/types/admin';

import { buildAdminOrdersPath } from './admin-orders-paths';

//===================================================================

export type AdminOrderScopeSelectorKind = AdminOrderOptionKind;

//===================================================================

export type AdminOrderScopeOptionContext = Readonly<
  Pick<
    AdminOrderOptionsQuery,
    'scope' | 'scopeId' | 'ownerId' | 'pharmacyId' | 'clientId'
  > & {
    kind: AdminOrderScopeSelectorKind;
  }
>;

//===================================================================

export const ADMIN_ORDER_OPTION_PAGE_SIZE = 50;

//===================================================================

/** Only the fixed parent and upstream selection restrict options. The
 * current value is restored separately by selectedId, not a list filter. */
export function getAdminOrderScopeOptionContext(
  query: Pick<
    AdminOrderListQuery,
    'scope' | 'scopeId' | 'ownerId' | 'pharmacyId' | 'clientId'
  >,
  kind: AdminOrderScopeSelectorKind
): AdminOrderScopeOptionContext | null {
  if (
    kind === 'owner' &&
    (query.scope === 'owner' || query.scope === 'pharmacy')
  )
    return null;

  if (
    kind === 'pharmacy' &&
    (query.scope === 'pharmacy' || (query.scope !== 'owner' && !query.ownerId))
  )
    return null;

  if (kind === 'client' && query.scope === 'client') return null;

  return {
    scope: query.scope,
    ...(query.scopeId ? { scopeId: query.scopeId } : {}),

    kind,

    ...(kind !== 'owner' && query.ownerId ? { ownerId: query.ownerId } : {}),

    ...((kind === 'client' || kind === 'order') && query.pharmacyId
      ? { pharmacyId: query.pharmacyId }
      : {}),

    ...(kind === 'order' && query.clientId ? { clientId: query.clientId } : {}),
  };
}

//===================================================================

export function buildAdminOrderScopeOptionsQuery(
  context: AdminOrderScopeOptionContext,
  selectedId: string,
  search: string,
  page: number
): AdminOrderOptionsQuery {
  return {
    ...context,
    ...(selectedId ? { selectedId } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),

    page,
    perPage: ADMIN_ORDER_OPTION_PAGE_SIZE,
  };
}

//===================================================================

/** Owner -> pharmacy -> client -> order is the dependency chain. */
export function buildAdminOrderScopeChangePath(
  query: AdminOrderListQuery,
  kind: AdminOrderScopeSelectorKind,
  value: string
): string {
  if (!getAdminOrderScopeOptionContext(query, kind))
    throw new TypeError('Order scope selector is unavailable.');

  const selectedId = value || undefined;

  const currentId = {
    owner: query.ownerId,
    pharmacy: query.pharmacyId,
    client: query.clientId,
    order: query.orderId,
  }[kind];

  // Clearing a legacy exact order number is a real change even though
  // the current orderId is undefined. Selecting a suggestion uses its ID.
  if (selectedId === currentId && !(kind === 'order' && query.orderNumber))
    return buildAdminOrdersPath(query);

  const next = { ...query, page: 1 };

  switch (kind) {
    case 'owner':
      return buildAdminOrdersPath({
        ...next,
        ownerId: selectedId,
        pharmacyId: undefined,
        clientId: undefined,
        orderId: undefined,
        orderNumber: undefined,
      });
    case 'pharmacy':
      return buildAdminOrdersPath({
        ...next,
        pharmacyId: selectedId,
        clientId: undefined,
        orderId: undefined,
        orderNumber: undefined,
      });
    case 'client':
      return buildAdminOrdersPath({
        ...next,
        clientId: selectedId,
        orderId: undefined,
        orderNumber: undefined,
      });
    case 'order':
      return buildAdminOrdersPath({
        ...next,
        orderId: selectedId,
        orderNumber: undefined,
      });
  }
}

//===================================================================

export function sanitizeAdminOrderOptionSearch(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80);
}

//===================================================================

/** The backend supplies exact page metadata; a full final page is not an
 * indication of more results. Replace duplicate identities on later pages. */
export function mergeAdminOrderOptionPage(
  previous: readonly AdminOrderOption[],
  result: AdminOrderOptionsResponse,
  selectedId = ''
): readonly AdminOrderOption[] {
  const byId = new Map<string, AdminOrderOption>();

  for (const item of [...(result.page === 1 ? [] : previous), ...result.items])
    byId.set(item.id, item);

  // A later page can establish that a previously returned selection is
  // no longer available in this scope. Do not display a stale identity.
  if (selectedId && !result.selected) byId.delete(selectedId);
  else if (result.selected && byId.has(result.selected.id))
    byId.set(result.selected.id, result.selected);

  return [...byId.values()];
}

//===================================================================

type ReadOptions = (
  query: AdminOrderOptionsQuery,
  options: Readonly<{ signal: AbortSignal }>
) => Promise<AdminOrderOptionsResponse>;

//===================================================================

type OptionPageLoadResult =
  | Readonly<{ kind: 'success'; data: AdminOrderOptionsResponse }>
  | Readonly<{ kind: 'restart' | 'aborted' | 'error' }>;

//===================================================================

export async function loadAdminOrderScopeOptionPage(
  context: AdminOrderScopeOptionContext,
  selectedId: string,
  search: string,
  page: number,
  signal: AbortSignal,
  read: ReadOptions
): Promise<OptionPageLoadResult> {
  if (signal.aborted) return { kind: 'aborted' };

  try {
    const data = await read(
      buildAdminOrderScopeOptionsQuery(context, selectedId, search, page),
      { signal }
    );

    if (signal.aborted) return { kind: 'aborted' };

    // A concurrent list shrink may clamp the server's returned page.
    if (data.page < page) return { kind: 'restart' };

    return { kind: 'success', data };
  } catch {
    return { kind: signal.aborted ? 'aborted' : 'error' };
  }
}
