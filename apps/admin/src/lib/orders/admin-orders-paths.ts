import type {
  AdminOrderListPerPage,
  AdminOrderListQuery,
} from '@e-pharmacy/types/admin';

import type { OrderStatus } from '@e-pharmacy/types/orders';

import {
  buildActivityUrl,
  parseActivityUrl,
  DEFAULT_ACTIVITY_URL_STATE,
  type ActivityUrlState,
} from '@e-pharmacy/validation/audit';

import { parseAdminOrderListQuery } from '@e-pharmacy/validation/order';
import { isValidObjectId, slugifyStatus } from '@e-pharmacy/validation/url';

import { ADMIN_ROUTES } from '@/lib/routes';

//===================================================================

type OrderRouteScope = Pick<AdminOrderListQuery, 'scope' | 'scopeId'>;

//===================================================================

export type AdminOrdersRouteQuery = AdminOrderListQuery &
  Readonly<{ page: number; perPage: AdminOrderListPerPage }>;

//===================================================================

export type AdminOrdersRouteResolution =
  | Readonly<{
      kind: 'registry';
      query: AdminOrdersRouteQuery;
      canonicalPath: string;
    }>
  | Readonly<{ kind: 'invalid' }>;

//===================================================================

// The declaration is also the canonical segment order. Scope is supplied
// by the route itself, never by a mutable filter segment.
const SEGMENTS = [
  ['ownerId', 'owner-id-'],
  ['pharmacyId', 'pharmacy-id-'],
  ['clientId', 'client-id-'],
  ['orderId', 'order-id-'],
  ['orderNumber', 'order-number-'],
  ['deliveryMethod', 'delivery-'],
  ['paymentMethod', 'payment-'],
  ['status', 'status-'],
  ['createdByType', 'created-by-'],
  ['dateFrom', 'date-from-'],
  ['dateTo', 'date-to-'],
  ['perPage', 'per-page-'],
  ['page', 'page-'],
] as const satisfies readonly (readonly [keyof AdminOrderListQuery, string])[];

//===================================================================

const UNSAFE_PATH_CHARACTER = /[^a-zA-Z0-9_-]/;

//===================================================================

function getBasePath(query: AdminOrdersRouteQuery): string {
  switch (query.scope) {
    case 'global':
      return ADMIN_ROUTES.ORDERS;
    case 'owner':
      return `${ADMIN_ROUTES.PHARMACY_OWNERS}/${query.scopeId}/orders`;
    case 'pharmacy':
      return `${ADMIN_ROUTES.PHARMACIES}/${query.scopeId}/orders`;
    case 'product':
      return `${ADMIN_ROUTES.PRODUCTS}/${query.scopeId}/related-orders`;
    case 'client':
      return `${ADMIN_ROUTES.CLIENTS}/${query.scopeId}/orders`;
  }
}

//===================================================================

function buildCanonicalPath(query: AdminOrdersRouteQuery): string {
  const segments = SEGMENTS.flatMap(([field, prefix]) => {
    const value = query[field];

    if (
      value === undefined ||
      (field === 'page' && value === 1) ||
      (field === 'perPage' && value === 20)
    )
      return [];

    return [
      prefix +
        (field === 'status' ||
        field === 'deliveryMethod' ||
        field === 'paymentMethod'
          ? slugifyStatus(String(value))
          : String(value)),
    ];
  });

  return [getBasePath(query), ...segments].join('/');
}

//===================================================================

/** Build a validated URL without dropping invalid filters or changing scope. */
export function buildAdminOrdersPath(query: AdminOrderListQuery): string {
  const parsed = parseAdminOrderListQuery(query);

  if (!parsed.success) throw new TypeError('Invalid Admin Orders query.');

  return buildCanonicalPath(parsed.data);
}

//===================================================================

/** Parse already-decoded Next.js segments. Entity ownership and existence
 * are still checked by the backend when the query is used for a read. */
export function resolveAdminOrdersPath(
  segments: readonly string[],
  context: OrderRouteScope = { scope: 'global' }
): AdminOrdersRouteResolution {
  const query = new URLSearchParams();

  query.set('scope', context.scope);

  if (context.scopeId !== undefined) {
    if (UNSAFE_PATH_CHARACTER.test(context.scopeId)) return { kind: 'invalid' };

    query.set('scopeId', context.scopeId);
  }

  for (const segment of segments) {
    const match = SEGMENTS.find(([, prefix]) => segment.startsWith(prefix));

    if (!match) return { kind: 'invalid' };

    const [field, prefix] = match;
    const value = segment.slice(prefix.length);

    if (!value || UNSAFE_PATH_CHARACTER.test(value) || query.has(field))
      return { kind: 'invalid' };

    query.set(
      field,
      field === 'status' ||
        field === 'deliveryMethod' ||
        field === 'paymentMethod'
        ? value.replace(/-/g, '_')
        : value
    );
  }

  const parsed = parseAdminOrderListQuery(query);

  if (!parsed.success) return { kind: 'invalid' };

  return {
    kind: 'registry',
    query: parsed.data,
    canonicalPath: buildCanonicalPath(parsed.data),
  };
}

//===================================================================

/** Client-side navigation can retain a mounted registry while a different
 * destination is being resolved. Read only an already-canonical registry URL. */
export function resolveAdminOrdersRegistryPathname(
  pathname: string,
  context: OrderRouteScope = { scope: 'global' }
): AdminOrdersRouteResolution {
  const parsed = parseAdminOrderListQuery(context);

  if (!parsed.success) return { kind: 'invalid' };

  const base = getBasePath(parsed.data);

  const segments =
    pathname === base
      ? []
      : pathname.startsWith(`${base}/`)
        ? pathname.slice(base.length + 1).split('/')
        : null;

  if (!segments) return { kind: 'invalid' };

  const resolved = resolveAdminOrdersPath(segments, context);

  return resolved.kind === 'registry' && resolved.canonicalPath === pathname
    ? resolved
    : { kind: 'invalid' };
}

//===================================================================

export function buildAdminOrderStatusPath(
  query: AdminOrderListQuery,
  status: OrderStatus
): string {
  return buildAdminOrdersPath({
    ...query,
    status: query.status === status ? undefined : status,
    page: 1,
  });
}

//===================================================================

export const ADMIN_ORDER_DETAIL_TAB_LABELS = {
  products: 'Order products',
  'delivery-method': 'Delivery method',
  'payment-method': 'Payment method',
  history: 'Order history',
} as const;

//===================================================================

export type AdminOrderDetailTab = keyof typeof ADMIN_ORDER_DETAIL_TAB_LABELS;

//===================================================================

export type AdminOrderDetailRoute = Readonly<{
  orderId: string;
  tab: AdminOrderDetailTab;
  historyState?: ActivityUrlState;
  canonicalPath: string;
}>;

//===================================================================

export function buildAdminOrderDetailPath(
  orderId: string,
  tab: AdminOrderDetailTab = 'products'
): string {
  if (!isValidObjectId(orderId)) throw new TypeError('Invalid order ID.');

  if (!Object.hasOwn(ADMIN_ORDER_DETAIL_TAB_LABELS, tab))
    throw new TypeError('Invalid order detail tab.');

  const base = `${ADMIN_ROUTES.ORDERS}/details/order-id-${orderId.toLowerCase()}`;

  return tab === 'products' ? base : `${base}/${tab}`;
}

//===================================================================

const HISTORY_CONTEXT = { cabinet: 'Admin', orderScoped: true } as const;

//===================================================================

// History uses the same canonical filter codec as Settings and the old route.
export function buildAdminOrderHistoryPath(
  orderId: string,
  state: ActivityUrlState = DEFAULT_ACTIVITY_URL_STATE
): string {
  return buildActivityUrl(
    state,
    buildAdminOrderDetailPath(orderId, 'history'),
    true,
    HISTORY_CONTEXT
  );
}

//===================================================================

export function resolveAdminOrderLegacyHistoryPath(
  orderId: string,
  filters: readonly string[] = []
): string | null {
  if (!isValidObjectId(orderId)) return null;

  return buildAdminOrderHistoryPath(
    orderId,
    parseActivityUrl(filters, HISTORY_CONTEXT)
  );
}

//===================================================================

// The details namespace is separate from registry filter segments.
export function resolveAdminOrderDetailPath(
  segments: readonly string[]
): AdminOrderDetailRoute | null {
  if (segments.length < 1) return null;

  const match = /^order-id-([a-f0-9]{24})$/i.exec(segments[0] ?? '');
  const tab = segments[1] ?? 'products';

  if (!match || !Object.hasOwn(ADMIN_ORDER_DETAIL_TAB_LABELS, tab)) return null;
  if (tab !== 'history' && segments.length > 2) return null;

  const orderId = match[1]!.toLowerCase();
  const detailTab = tab as AdminOrderDetailTab;

  if (detailTab === 'history') {
    const historyState = parseActivityUrl(segments.slice(2), HISTORY_CONTEXT);

    return {
      orderId,
      tab: detailTab,
      historyState,
      canonicalPath: buildAdminOrderHistoryPath(orderId, historyState),
    };
  }

  return {
    orderId,
    tab: detailTab,
    canonicalPath: buildAdminOrderDetailPath(orderId, detailTab),
  };
}

//===================================================================

export function resolveAdminOrderDetailPathname(
  pathname: string
): AdminOrderDetailRoute | null {
  const prefix = `${ADMIN_ROUTES.ORDERS}/details/`;

  return pathname.startsWith(prefix)
    ? resolveAdminOrderDetailPath(pathname.slice(prefix.length).split('/'))
    : null;
}

//===================================================================

export function buildAdminOrdersPagePath(
  query: AdminOrdersRouteQuery,
  page: number
): string {
  return buildAdminOrdersPath({ ...query, page });
}

//===================================================================

export function buildAdminOrdersPerPagePath(
  query: AdminOrdersRouteQuery,
  perPage: AdminOrderListPerPage
): string {
  return buildAdminOrdersPath({
    ...query,
    perPage,
    page: perPage === query.perPage ? query.page : 1,
  });
}
