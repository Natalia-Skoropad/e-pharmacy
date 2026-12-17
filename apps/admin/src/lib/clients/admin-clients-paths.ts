import type { AdminClientRegistryQuery } from '@e-pharmacy/types/admin';

import {
  isDateParam,
  isDateRangeValid,
  isValidObjectId,
} from '@e-pharmacy/validation/url';

import {
  buildActivityUrl,
  parseActivityUrl,
  type ActivityUrlState,
} from '@e-pharmacy/validation/audit';

import { ADMIN_ROUTES } from '@/lib/routes';

import { parseSalesChartSegments } from '../pharmacy-owners/owner-sales-chart-paths';

import { parseAdminClientCommentsSegments } from './admin-client-comments-path';
import { parseAdminClientProductsSegments } from './admin-client-products-path';
import { parseAdminClientPharmaciesSegments } from './admin-client-pharmacies-path';

//===================================================================

const tabs = [
  'statistics',
  'orders',
  'pharmacies',
  'products',
  'comments',
  'activity',
] as const;

//===================================================================

type ClientTab = (typeof tabs)[number];

//===================================================================

const prefixes = [
  'owner-id-',
  'pharmacy-id-',
  'client-id-',
  'status-',
  'successful-orders-',
  'date-from-',
  'date-to-',
  'per-page-',
  'page-',
] as const;

//===================================================================

type FilterState = Omit<AdminClientRegistryQuery, 'search'>;

//===================================================================

type RouteResolution =
  | Readonly<{ kind: 'registry'; filters: FilterState; canonicalPath: string }>
  | Readonly<{
      kind: 'detail';
      clientId: string;
      tab: ClientTab | null;
      filters: readonly string[];
    }>
  | Readonly<{ kind: 'invalid' }>;

//===================================================================

function validPage(value: number | undefined): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= 1000000
  );
}

//===================================================================

function normalizeFilters(filters: FilterState): FilterState {
  const ownerId =
    filters.ownerId && isValidObjectId(filters.ownerId)
      ? filters.ownerId.toLowerCase()
      : undefined;

  const pharmacyId =
    ownerId && filters.pharmacyId && isValidObjectId(filters.pharmacyId)
      ? filters.pharmacyId.toLowerCase()
      : undefined;

  const clientId =
    filters.clientId && isValidObjectId(filters.clientId)
      ? filters.clientId.toLowerCase()
      : undefined;

  const from =
    filters.createdFrom && isDateParam(filters.createdFrom)
      ? filters.createdFrom
      : undefined;

  const to =
    filters.createdTo && isDateParam(filters.createdTo)
      ? filters.createdTo
      : undefined;

  const dateRangeValid = isDateRangeValid({ from, to });
  const page = validPage(filters.page) ? filters.page : 1;

  const perPage =
    filters.perPage === 50 || filters.perPage === 100 ? filters.perPage : 20;

  return {
    ownerId,
    pharmacyId,
    clientId,

    status:
      filters.status === 'active' || filters.status === 'blocked'
        ? filters.status
        : undefined,

    successfulOrders:
      filters.successfulOrders === 'repeat' ||
      filters.successfulOrders === 'successful' ||
      filters.successfulOrders === 'other'
        ? filters.successfulOrders
        : undefined,

    createdFrom: dateRangeValid ? from : undefined,
    createdTo: dateRangeValid ? to : undefined,
    page,
    perPage,
  };
}

//===================================================================

export function buildAdminClientsPath(filters: FilterState = {}): string {
  if (
    (filters.ownerId && !isValidObjectId(filters.ownerId)) ||
    (filters.pharmacyId &&
      (!filters.ownerId || !isValidObjectId(filters.pharmacyId))) ||
    (filters.clientId && !isValidObjectId(filters.clientId))
  ) {
    throw new TypeError('Invalid client registry scope.');
  }

  const value = normalizeFilters(filters);

  const segments = [
    value.ownerId && `owner-id-${value.ownerId}`,
    value.pharmacyId && `pharmacy-id-${value.pharmacyId}`,
    value.clientId && `client-id-${value.clientId}`,
    value.status && `status-${value.status}`,
    value.successfulOrders && `successful-orders-${value.successfulOrders}`,
    value.createdFrom && `date-from-${value.createdFrom}`,
    value.createdTo && `date-to-${value.createdTo}`,
    value.perPage !== 20 && `per-page-${value.perPage}`,
    value.page !== 1 && `page-${value.page}`,
  ].filter(Boolean);

  return [ADMIN_ROUTES.CLIENTS, ...segments].join('/');
}

//===================================================================

export function buildAdminClientDetailPath(
  clientId: string,
  tab?: ClientTab
): string {
  if (!isValidObjectId(clientId) || (tab && !tabs.includes(tab)))
    throw new TypeError('Invalid client route.');

  return [
    ADMIN_ROUTES.CLIENTS,
    clientId.toLowerCase(),

    ...(tab ? [tab] : []),
  ].join('/');
}

//===================================================================

const clientActivityContext = { cabinet: 'Admin', clientScoped: true } as const;

//===================================================================

export function parseAdminClientActivitySegments(
  segments: readonly string[] = []
) {
  const state = parseActivityUrl(segments, clientActivityContext);

  const canonical = buildActivityUrl(state, '', true, clientActivityContext)
    .split('/')
    .filter(Boolean);

  const seen = new Set<string>();

  for (const segment of segments) {
    const normalized =
      segment === 'changed-by-employee'
        ? 'changed-by-admin-employee'
        : segment.replace(/^employee-id-/, 'actor-id-');

    const prefix = normalized.replace(
      /^(date-from|date-to|section|change-type|changed-by|actor-id|page|per-page)-.*$/,
      '$1'
    );

    if (
      seen.has(prefix) ||
      (!canonical.includes(normalized) &&
        normalized !== 'page-1' &&
        normalized !== 'per-page-20')
    )
      throw new TypeError('Invalid client activity filter.');

    seen.add(prefix);
  }

  return state;
}

//===================================================================

export function buildAdminClientActivityPath(
  clientId: string,
  state: ActivityUrlState
) {
  return buildActivityUrl(
    state,
    buildAdminClientDetailPath(clientId, 'activity'),
    true,
    clientActivityContext
  );
}

//===================================================================

export function resolveAdminClientsPath(
  segments: readonly string[] = []
): RouteResolution {
  if (segments.length && isValidObjectId(segments[0])) {
    const clientId = segments[0].toLowerCase();

    if (segments.length === 1)
      return { kind: 'detail', clientId, tab: null, filters: [] };

    const tab = tabs.find((value) => value === segments[1]);

    if (tab === 'activity') {
      const filters = segments.slice(2);

      try {
        parseAdminClientActivitySegments(filters);

        return { kind: 'detail', clientId, tab, filters };
      } catch {
        return { kind: 'invalid' };
      }
    }

    if (tab === 'comments') {
      const filters = segments.slice(2);

      try {
        parseAdminClientCommentsSegments(filters);

        return { kind: 'detail', clientId, tab, filters };
      } catch {
        return { kind: 'invalid' };
      }
    }

    if (tab === 'products') {
      const filters = segments.slice(2);

      try {
        parseAdminClientProductsSegments(filters);

        return { kind: 'detail', clientId, tab, filters };
      } catch {
        return { kind: 'invalid' };
      }
    }

    if (tab === 'pharmacies') {
      const filters = segments.slice(2);

      try {
        parseAdminClientPharmaciesSegments(filters);

        return { kind: 'detail', clientId, tab, filters };
      } catch {
        return { kind: 'invalid' };
      }
    }

    if (tab === 'statistics') {
      const filters = segments.slice(2);

      try {
        parseSalesChartSegments(filters, {
          allowOwner: true,
          allowPharmacy: true,
        });

        return { kind: 'detail', clientId, tab, filters };
      } catch {
        return { kind: 'invalid' };
      }
    }

    // Tab-specific filter parsers are added with each tab; never interpret
    // arbitrary child paths as valid until a parser exists.
    return tab && segments.length === 2
      ? { kind: 'detail', clientId, tab, filters: [] }
      : { kind: 'invalid' };
  }

  const seen = new Set<string>();
  const fields: { -readonly [K in keyof FilterState]: FilterState[K] } = {};

  for (const segment of segments) {
    const prefix = prefixes.find((value) => segment.startsWith(value));

    if (!prefix || seen.has(prefix)) return { kind: 'invalid' };

    seen.add(prefix);

    const value = segment.slice(prefix.length);

    switch (prefix) {
      case 'owner-id-':
        fields.ownerId = value;
        break;
      case 'pharmacy-id-':
        fields.pharmacyId = value;
        break;
      case 'client-id-':
        fields.clientId = value;
        break;
      case 'status-':
        if (value === 'active' || value === 'blocked') fields.status = value;
        break;
      case 'successful-orders-':
        if (value === 'repeat' || value === 'successful' || value === 'other')
          fields.successfulOrders = value;
        break;
      case 'date-from-':
        fields.createdFrom = value;
        break;
      case 'date-to-':
        fields.createdTo = value;
        break;
      case 'page-':
        if (/^[1-9]\d*$/.test(value)) fields.page = Number(value);
        break;
      case 'per-page-':
        if (value === '20' || value === '50' || value === '100')
          fields.perPage = Number(value) as 20 | 50 | 100;
        break;
    }
  }

  if (seen.has('owner-id-') && !isValidObjectId(fields.ownerId ?? ''))
    return { kind: 'invalid' };

  if (
    seen.has('pharmacy-id-') &&
    (!fields.ownerId || !isValidObjectId(fields.pharmacyId ?? ''))
  )
    return { kind: 'invalid' };

  if (seen.has('client-id-') && !isValidObjectId(fields.clientId ?? ''))
    return { kind: 'invalid' };

  const filters = normalizeFilters(fields);

  return {
    kind: 'registry',
    filters,
    canonicalPath: buildAdminClientsPath(filters),
  };
}
