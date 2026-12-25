import { isValidObjectId } from '@e-pharmacy/validation/url';

import {
  buildActivityUrl,
  parseActivityUrl,
  type ActivityUrlState,
} from '@e-pharmacy/validation/audit';

import { ADMIN_ROUTES } from '@/lib/routes';
import { resolveAdminOrdersPath } from '@/lib/orders/admin-orders-paths';

import { parseSalesChartSegments } from '../pharmacy-owners/owner-sales-chart-paths';

import {
  buildAdminClientsPath,
  resolveAdminClientRegistryPath,
  type ClientRegistryRouteResolution,
  type FilterState,
} from './admin-client-registry-paths';

import { parseAdminClientCommentsSegments } from './admin-client-comments-path';
import { parseAdminClientProductsSegments } from './admin-client-products-path';
import { parseAdminClientPharmaciesSegments } from './admin-client-pharmacies-path';

export {
  buildAdminClientsPath,
  buildAdminPharmacyClientsPath,
  resolveAdminPharmacyClientsPath,
} from './admin-client-registry-paths';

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

type RouteResolution =
  | ClientRegistryRouteResolution
  | Readonly<{
      kind: 'detail';
      clientId: string;
      tab: ClientTab | null;
      filters: readonly string[];
    }>;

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

    if (tab === 'orders') {
      const filters = segments.slice(2);

      const orders = resolveAdminOrdersPath(filters, {
        scope: 'client',
        scopeId: clientId,
      });

      return orders.kind === 'registry'
        ? { kind: 'detail', clientId, tab, filters }
        : { kind: 'invalid' };
    }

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

  return resolveAdminClientRegistryPath(segments);
}

//===================================================================

export function buildAdminOwnerClientsPath(
  ownerId: string,
  filters: FilterState = {}
): string {
  if (!isValidObjectId(ownerId)) throw new TypeError('Invalid owner ID.');

  const owner = ownerId.toLowerCase();

  if (filters.ownerId && filters.ownerId.toLowerCase() !== owner)
    throw new TypeError('Invalid owner clients scope.');

  const globalBase = `${ADMIN_ROUTES.CLIENTS}/owner-id-${owner}`;
  const path = buildAdminClientsPath({ ...filters, ownerId: owner });

  return `${ADMIN_ROUTES.PHARMACY_OWNERS}/${owner}/clients${path.slice(globalBase.length)}`;
}

//===================================================================

export function resolveAdminOwnerClientsPath(
  ownerId: string,
  segments: readonly string[] = []
): Extract<RouteResolution, { kind: 'registry' | 'invalid' }> {
  if (!isValidObjectId(ownerId)) return { kind: 'invalid' };

  const resolved = resolveAdminClientsPath([
    `owner-id-${ownerId}`,
    ...segments,
  ]);

  if (resolved.kind !== 'registry') return { kind: 'invalid' };

  return {
    ...resolved,
    canonicalPath: buildAdminOwnerClientsPath(ownerId, resolved.filters),
  };
}
