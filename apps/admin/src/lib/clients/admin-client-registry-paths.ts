import type { AdminClientRegistryQuery } from '@e-pharmacy/types/admin';

import {
  isDateParam,
  isDateRangeValid,
  isValidObjectId,
} from '@e-pharmacy/validation/url';

import { ADMIN_ROUTES } from '@/lib/routes';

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

export type FilterState = Omit<AdminClientRegistryQuery, 'search'>;

//===================================================================

/** Status counts ignore row filters; date facets ignore date/pagination only.
 * Reuse list metadata when the remaining filters do not narrow those facets. */
export function canReuseAdminClientRegistryMetadata(
  filters: FilterState
): boolean {
  return !filters.clientId && !filters.status && !filters.successfulOrders;
}

//===================================================================

export type ClientRegistryRouteResolution =
  | Readonly<{ kind: 'registry'; filters: FilterState; canonicalPath: string }>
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

export function resolveAdminClientRegistryPath(
  segments: readonly string[] = []
): ClientRegistryRouteResolution {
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

//===================================================================

/** The pharmacy is part of the detail route, never a mutable URL filter. */
export function buildAdminPharmacyClientsPath(
  pharmacyId: string,
  filters: FilterState = {}
): string {
  if (!isValidObjectId(pharmacyId)) throw new TypeError('Invalid pharmacy ID.');

  const pharmacy = pharmacyId.toLowerCase();

  if (filters.pharmacyId && filters.pharmacyId.toLowerCase() !== pharmacy)
    throw new TypeError('Invalid pharmacy clients scope.');

  const path = buildAdminClientsPath({
    ...filters,
    ownerId: undefined,
    pharmacyId: undefined,
  });

  return `${ADMIN_ROUTES.PHARMACIES}/${pharmacy}/clients${path.slice(ADMIN_ROUTES.CLIENTS.length)}`;
}

//===================================================================

export function resolveAdminPharmacyClientsPath(
  pharmacyId: string,
  segments: readonly string[] = []
): ClientRegistryRouteResolution {
  if (
    !isValidObjectId(pharmacyId) ||
    segments.some(
      (segment) =>
        segment.startsWith('owner-id-') || segment.startsWith('pharmacy-id-')
    )
  ) {
    return { kind: 'invalid' };
  }

  const resolved = resolveAdminClientRegistryPath(segments);

  if (resolved.kind !== 'registry') return { kind: 'invalid' };

  return {
    ...resolved,
    filters: { ...resolved.filters, pharmacyId: pharmacyId.toLowerCase() },
    canonicalPath: buildAdminPharmacyClientsPath(pharmacyId, resolved.filters),
  };
}
