import type {
  AdminProductQuery,
  ProductStatus,
} from '@e-pharmacy/types/products';

import type { AdminProductClientsQuery } from '@e-pharmacy/types/admin';
import type { PharmacyStatus } from '@e-pharmacy/types/pharmacies';

import {
  isDateParam,
  isDateRangeValid,
  isValidObjectId,
} from '@e-pharmacy/validation/url';

import { isProductCategorySlug } from '@e-pharmacy/validation/reference-data';

import {
  ADMIN_PHARMACY_RATINGS,
  type AdminPharmacyRating,
} from '@/lib/pharmacies/admin-pharmacy';

import { resolveAdminOrdersPath } from '@/lib/orders/admin-orders-paths';

import { ADMIN_ROUTES } from '@/lib/routes';

import { normalizePharmacyLocationSlug } from '../pharmacies/pharmacy-location-filter-options';

import {
  buildSalesChartPath,
  parseSalesChartSegments,
  type SalesChartRouteState,
} from '../pharmacy-owners/owner-sales-chart-paths';

//===============================================================

export const PRODUCT_PAGE_SIZES = [20, 50, 100] as const;

//===============================================================

export type ProductPagination = Readonly<{
  page: number;
  perPage: (typeof PRODUCT_PAGE_SIZES)[number];
}>;

//===============================================================

export type ProductDateRange = Readonly<{ from: string; to: string }>;

//===============================================================

export type ProductFilters = Readonly<{
  productId: string;
  category: string;
  ownerId: string;
  pharmacyId: string;
  status: ProductStatus | 'all';
  rating: AdminPharmacyRating | 'all';
  created: ProductDateRange;
}>;

//===============================================================

export const DEFAULT_PRODUCT_FILTERS: ProductFilters = {
  productId: '',
  category: '',
  ownerId: '',
  pharmacyId: '',
  status: 'all',
  rating: 'all',
  created: { from: '', to: '' },
};

//===============================================================

export const DEFAULT_PRODUCT_PAGINATION: ProductPagination = {
  page: 1,
  perPage: 20,
};

//===============================================================

const PREFIXES = [
  'product-id-',
  'owner-id-',
  'pharmacy-id-',
  'category-',
  'status-',
  'rating-',
  'created-from-',
  'created-to-',
  'page-',
  'per-page-',
];

//===============================================================

// Retired URL segments are accepted only to canonicalize old bookmarks, never emitted.
const RETIRED_PREFIXES = [
  'category-id-',
  'added-to-pharmacies-',
  'updated-from-',
  'updated-to-',
];

//===============================================================

export function isAdminProductsFilterRoute(segments: readonly string[]) {
  return segments.every((segment) =>
    [...PREFIXES, ...RETIRED_PREFIXES].some((prefix) =>
      segment.startsWith(prefix)
    )
  );
}

//===============================================================

export function parseAdminProductsPath(segments: readonly string[]) {
  let filters = { ...DEFAULT_PRODUCT_FILTERS };
  let pagination = { ...DEFAULT_PRODUCT_PAGINATION };

  for (const segment of segments) {
    if (RETIRED_PREFIXES.some((prefix) => segment.startsWith(prefix))) continue;

    const prefix = PREFIXES.find((value) => segment.startsWith(value));

    if (!prefix) continue;

    const value = segment.slice(prefix.length);

    if (
      prefix === 'product-id-' ||
      prefix === 'owner-id-' ||
      prefix === 'pharmacy-id-'
    ) {
      if (isValidObjectId(value)) {
        const field =
          prefix === 'product-id-'
            ? 'productId'
            : prefix === 'owner-id-'
              ? 'ownerId'
              : 'pharmacyId';

        filters[field] = value.toLowerCase();
      }
    } else if (prefix === 'category-') {
      const slug = value.replace(/-/g, '_');

      if (isProductCategorySlug(slug)) filters.category = slug;
    } else if (
      prefix === 'status-' &&
      (value === 'new' || value === 'active' || value === 'blocked')
    ) {
      filters.status = value;
    } else if (prefix === 'rating-') {
      const rating = ADMIN_PHARMACY_RATINGS.find((band) => band === value);

      if (rating) filters.rating = rating;
    } else if (
      (prefix === 'created-from-' || prefix === 'created-to-') &&
      isDateParam(value)
    ) {
      filters.created = {
        ...filters.created,
        [prefix === 'created-from-' ? 'from' : 'to']: value,
      };
    } else if (
      prefix === 'page-' &&
      /^[1-9]\d*$/.test(value) &&
      Number(value) <= 1000000
    ) {
      pagination = { ...pagination, page: Number(value) };
    } else if (prefix === 'per-page-') {
      const perPage = PRODUCT_PAGE_SIZES.find((size) => String(size) === value);

      if (perPage !== undefined) pagination = { ...pagination, perPage };
    }
  }

  if (!filters.ownerId && filters.pharmacyId) {
    filters = { ...filters, pharmacyId: '' };
    pagination = { ...pagination, page: 1 };
  }

  if (filters.ownerId && filters.status === 'new') {
    filters = { ...filters, status: 'all' };
    pagination = { ...pagination, page: 1 };
  }

  if (!isDateRangeValid(filters.created))
    filters = { ...filters, created: DEFAULT_PRODUCT_FILTERS.created };

  return { filters, pagination };
}

//===============================================================

export function buildAdminProductsPath(
  filters: ProductFilters,
  pagination = DEFAULT_PRODUCT_PAGINATION
) {
  const segments: string[] = [];

  if (filters.ownerId) segments.push(`owner-id-${filters.ownerId}`);

  if (filters.ownerId && filters.pharmacyId)
    segments.push(`pharmacy-id-${filters.pharmacyId}`);

  if (filters.productId) segments.push(`product-id-${filters.productId}`);
  if (filters.category) segments.push(`category-${filters.category}`);

  if (
    filters.status !== 'all' &&
    !(filters.ownerId && filters.status === 'new')
  )
    segments.push(`status-${filters.status}`);

  if (filters.rating !== 'all') segments.push(`rating-${filters.rating}`);

  if (isDateRangeValid(filters.created)) {
    if (filters.created.from)
      segments.push(`created-from-${filters.created.from}`);

    if (filters.created.to) segments.push(`created-to-${filters.created.to}`);
  }

  if (
    Number.isSafeInteger(pagination.page) &&
    pagination.page > 1 &&
    pagination.page <= 1000000
  )
    segments.push(`page-${pagination.page}`);

  if (pagination.perPage !== DEFAULT_PRODUCT_PAGINATION.perPage)
    segments.push(`per-page-${pagination.perPage}`);

  return segments.length
    ? `${ADMIN_ROUTES.PRODUCTS}/${segments.join('/')}`
    : ADMIN_ROUTES.PRODUCTS;
}

//===============================================================

export function adminProductQuery(
  filters: ProductFilters,
  pagination: ProductPagination
): AdminProductQuery {
  return {
    ...pagination,
    productId: filters.productId || undefined,
    categorySlug: filters.category || undefined,
    ownerId: filters.ownerId || undefined,
    pharmacyId: (filters.ownerId && filters.pharmacyId) || undefined,

    status:
      filters.status === 'all' || (filters.ownerId && filters.status === 'new')
        ? undefined
        : filters.status,

    rating: filters.rating === 'all' ? undefined : filters.rating,
    createdFrom: filters.created.from || undefined,
    createdTo: filters.created.to || undefined,
  };
}

//===============================================================

export type AdminProductScope = Readonly<
  | { ownerId: string; pharmacyId?: never }
  | { pharmacyId: string; ownerId?: never }
>;

//===============================================================

export function adminScopedProductsBase(scope: AdminProductScope) {
  return scope.ownerId
    ? `${ADMIN_ROUTES.PHARMACY_OWNERS}/${scope.ownerId}/products`
    : `${ADMIN_ROUTES.PHARMACIES}/${scope.pharmacyId}/products`;
}

//===============================================================

// Owner and fixed pharmacy identities belong to the parent route. Only
// an owner registry can have an additional, mutable pharmacy selection.
function scopedProductFilters(
  scope: AdminProductScope,
  filters: ProductFilters
): ProductFilters {
  return {
    ...filters,
    ownerId: '',

    pharmacyId:
      scope.ownerId && isValidObjectId(filters.pharmacyId)
        ? filters.pharmacyId.toLowerCase()
        : '',

    status: filters.status === 'new' ? 'all' : filters.status,
  };
}

//===============================================================

export function parseAdminScopedProductsPath(
  scope: AdminProductScope,
  segments: readonly string[],
  legacyQuery: Readonly<Record<string, string | string[] | undefined>> = {}
) {
  const legacySegments = [
    typeof legacyQuery.page === 'string' ? `page-${legacyQuery.page}` : '',
    typeof legacyQuery.perPage === 'string'
      ? `per-page-${legacyQuery.perPage}`
      : '',
  ].filter(Boolean);

  const { filters, pagination } = parseAdminProductsPath([
    ...(segments.length ? [] : legacySegments),
    ...(scope.ownerId ? [`owner-id-${scope.ownerId}`] : []),

    ...segments.filter(
      (segment) =>
        !segment.startsWith('owner-id-') &&
        (Boolean(scope.ownerId) || !segment.startsWith('pharmacy-id-'))
    ),
  ]);

  return { filters: scopedProductFilters(scope, filters), pagination };
}

//===============================================================

export function buildAdminScopedProductsPath(
  scope: AdminProductScope,
  filters: ProductFilters,
  pagination = DEFAULT_PRODUCT_PAGINATION
) {
  const normalized = scopedProductFilters(scope, filters);

  const pharmacySegment = normalized.pharmacyId
    ? `/pharmacy-id-${normalized.pharmacyId}`
    : '';

  return (
    adminScopedProductsBase(scope) +
    pharmacySegment +
    buildAdminProductsPath({ ...normalized, pharmacyId: '' }, pagination).slice(
      ADMIN_ROUTES.PRODUCTS.length
    )
  );
}

//===============================================================

export function adminScopedProductQuery(
  scope: AdminProductScope,
  filters: ProductFilters,
  pagination: ProductPagination
): AdminProductQuery {
  const normalized = scopedProductFilters(scope, filters);

  return {
    ...adminProductQuery(normalized, pagination),
    ownerId: scope.ownerId,
    pharmacyId: scope.pharmacyId ?? (normalized.pharmacyId || undefined),
  };
}

//===============================================================

// Reset filters includes the owner and pharmacy scope.
export function countProductFilters(filters: ProductFilters) {
  return [
    filters.ownerId,
    filters.pharmacyId,
    filters.productId,
    filters.category,
    filters.status !== 'all',
    filters.rating !== 'all',
    filters.created.from || filters.created.to,
  ].filter(Boolean).length;
}

//===============================================================

// Details is the canonical bare Product ID route; editor tabs are child paths.
export const PRODUCT_DETAIL_TAB_LABELS = {
  details: 'Details',
  'product-data': 'Product data',
  characteristics: 'Characteristics',
  'full-description': 'About product',
  documents: 'Documents',
  statistics: 'Statistics',
  pharmacies: 'Pharmacies',
  clients: 'Clients',
  'related-orders': 'Related orders',
  reviews: 'Reviews',
  comments: 'Comments',
  activity: 'Activity history',
} as const;

//===============================================================

export type ProductDetailTab = keyof typeof PRODUCT_DETAIL_TAB_LABELS;

//===============================================================

export function resolveAdminProductDetailRoute(segments: readonly string[]) {
  const [id, rawTab = 'details'] = segments;

  if (
    !id ||
    !isValidObjectId(id) ||
    (rawTab !== 'activity' &&
      rawTab !== 'statistics' &&
      rawTab !== 'pharmacies' &&
      rawTab !== 'clients' &&
      rawTab !== 'related-orders' &&
      segments.length > 2) ||
    !Object.prototype.hasOwnProperty.call(PRODUCT_DETAIL_TAB_LABELS, rawTab)
  )
    return null;

  if (rawTab === 'statistics') {
    try {
      parseAdminProductSalesPath(segments.slice(2));
    } catch {
      return null;
    }
  }

  if (
    rawTab === 'pharmacies' &&
    !segments
      .slice(2)
      .every((segment) =>
        [
          'owner-id-',
          'pharmacy-id-',
          'page-',
          'per-page-',
          'status-',
          'stock-',
          'region-',
          'settlement-',
          'date-from-',
          'date-to-',
        ].some((prefix) => segment.startsWith(prefix))
      )
  )
    return null;

  if (rawTab === 'pharmacies') {
    try {
      parseAdminProductPharmaciesPath(segments.slice(2));
    } catch {
      return null;
    }
  }

  if (
    rawTab === 'related-orders' &&
    resolveAdminOrdersPath(segments.slice(2), { scope: 'product', scopeId: id })
      .kind !== 'registry'
  )
    return null;

  if (rawTab === 'clients') {
    try {
      parseAdminProductClientsPath(segments.slice(2));
    } catch {
      return null;
    }
  }

  return { id: id.toLowerCase(), tab: rawTab as ProductDetailTab };
}

//===============================================================

export function buildAdminProductDetailPath(
  id: string,
  tab: ProductDetailTab = 'details'
) {
  if (!isValidObjectId(id)) throw new Error('Invalid product ID.');

  return `${ADMIN_ROUTES.PRODUCTS}/${id.toLowerCase()}${tab === 'details' ? '' : `/${tab}`}`;
}

//===============================================================

// Only tabs belonging to the current product may bypass the unsaved-edit guard.
export function isAdminProductInternalPath(
  productId: string | undefined,
  destination: string
): boolean {
  if (!productId || !destination.startsWith(`${ADMIN_ROUTES.PRODUCTS}/`))
    return false;

  const path = destination.split(/[?#]/, 1)[0];

  return (
    resolveAdminProductDetailRoute(
      path.slice(ADMIN_ROUTES.PRODUCTS.length + 1).split('/')
    )?.id === productId
  );
}

//===============================================================

// Saved product tabs are independent editors. Only navigation within the
// current tab can bypass its unsaved-changes confirmation.
export function isAdminProductSameTabPath(
  productId: string | undefined,
  tab: ProductDetailTab,
  destination: string
): boolean {
  if (!isAdminProductInternalPath(productId, destination)) return false;

  const path = destination.split(/[?#]/, 1)[0];

  return (
    resolveAdminProductDetailRoute(
      path.slice(ADMIN_ROUTES.PRODUCTS.length + 1).split('/')
    )?.tab === tab
  );
}

//===============================================================

// Statistics uses the established year/month routes, with an owner-first scope.
export function parseAdminProductSalesPath(segments: readonly string[]) {
  const owners = segments.filter((segment) => segment.startsWith('owner-id-'));
  const ownerId = owners[0]?.slice('owner-id-'.length) ?? '';

  if (owners.length > 1 || (owners.length && !isValidObjectId(ownerId)))
    throw new TypeError('Invalid owner filter');

  const period = parseSalesChartSegments(
    segments.filter((segment) => !segment.startsWith('owner-id-')),
    { allowPharmacy: Boolean(ownerId) }
  );

  return { ...period, ownerId: ownerId.toLowerCase() };
}

//===============================================================

export function buildAdminProductSalesPath(
  productId: string,
  state: SalesChartRouteState & { ownerId: string }
) {
  const base = buildAdminProductDetailPath(productId, 'statistics');

  if (state.ownerId && !isValidObjectId(state.ownerId))
    throw new TypeError('Invalid owner filter');

  const { ownerId, ...period } = state;

  return buildSalesChartPath(
    ownerId ? `${base}/owner-id-${ownerId.toLowerCase()}` : base,
    period,
    { allowPharmacy: Boolean(ownerId) }
  );
}

//===============================================================

// Product pharmacies has one fixed product identity and dependent filters.
export type ProductPharmacyStockFilter =
  | 'all'
  | 'available'
  | 'reserved'
  | 'out-of-stock'
  | 'unavailable';

//===============================================================

export type AdminProductPharmaciesRouteState = ProductPagination &
  Readonly<{
    ownerId: string;
    pharmacyId: string;
    status: 'all' | PharmacyStatus;
    stock: ProductPharmacyStockFilter;
    region: string;
    settlement: string;
    date: ProductDateRange;
  }>;

//===============================================================

export const DEFAULT_ADMIN_PRODUCT_PHARMACIES_ROUTE: AdminProductPharmaciesRouteState =
  {
    ...DEFAULT_PRODUCT_PAGINATION,
    ownerId: '',
    pharmacyId: '',
    status: 'all',
    stock: 'all',
    region: '',
    settlement: '',
    date: { from: '', to: '' },
  };

//===============================================================

export function countAdminProductPharmacyFilters(
  state: AdminProductPharmaciesRouteState
): number {
  return (
    Number(Boolean(state.ownerId)) +
    Number(Boolean(state.pharmacyId)) +
    Number(state.status !== 'all') +
    Number(state.stock !== 'all') +
    Number(Boolean(state.region)) +
    Number(Boolean(state.settlement)) +
    Number(Boolean(state.date.from || state.date.to))
  );
}

//===============================================================

const pharmacyStatuses = [
  'new',
  'on_verification',
  'active',
  'on_moderation',
  'on_reactivation',
  'blocked',
] as const;

//===============================================================

const stockFilters = [
  'available',
  'reserved',
  'out-of-stock',
  'unavailable',
] as const;

//===============================================================

export function parseAdminProductPharmaciesPath(
  segments: readonly string[]
): AdminProductPharmaciesRouteState {
  const { filters, pagination } = parseAdminProductsPath(
    segments.filter((segment) =>
      /^(owner-id|pharmacy-id|page|per-page)-/.test(segment)
    )
  );

  const result = {
    ...DEFAULT_ADMIN_PRODUCT_PHARMACIES_ROUTE,
    ownerId: filters.ownerId,
    pharmacyId: filters.pharmacyId,
    ...pagination,
    date: { from: '', to: '' },
  };

  const seen = new Set<string>();

  for (const segment of segments) {
    const match =
      /^(owner-id|pharmacy-id|page|per-page|status|stock|region|settlement|date-from|date-to)-(.+)$/.exec(
        segment
      );

    if (!match || seen.has(match[1]!))
      throw new TypeError('Invalid pharmacy filter');

    const field = match[1]!;
    const raw = match[2]!;

    seen.add(field);

    if (field === 'status') {
      const status = pharmacyStatuses.find(
        (value) => value === raw.replaceAll('-', '_')
      );

      if (!status) throw new TypeError('Invalid pharmacy status');

      result.status = status;
    } else if (field === 'stock') {
      const stock = stockFilters.find((value) => value === raw);

      if (!stock) throw new TypeError('Invalid stock filter');

      result.stock = stock;
    } else if (field === 'region' || field === 'settlement') {
      // Both decoded Next route segments and encoded pathnames are accepted.
      const value = decodeURIComponent(raw);

      if (
        !value.trim() ||
        value.length > 120 ||
        /[\/\\\u0000-\u001f\u007f]/.test(value)
      )
        throw new TypeError('Invalid location filter');

      result[field] = normalizePharmacyLocationSlug(value);
    } else if (field === 'date-from' || field === 'date-to') {
      if (!isDateParam(raw)) throw new TypeError('Invalid pharmacy date');

      result.date[field === 'date-from' ? 'from' : 'to'] = raw;
    }
  }

  if ((result.settlement && !result.region) || !isDateRangeValid(result.date))
    throw new TypeError('Invalid pharmacy filters');

  return result;
}

//===============================================================

export function buildAdminProductPharmaciesPath(
  productId: string,
  state: AdminProductPharmaciesRouteState
) {
  const base = buildAdminProductDetailPath(productId, 'pharmacies');
  const segments: string[] = [];

  if (state.ownerId) segments.push(`owner-id-${state.ownerId}`);

  if (state.pharmacyId && state.ownerId)
    segments.push(`pharmacy-id-${state.pharmacyId}`);

  if (state.status !== 'all')
    segments.push(`status-${state.status.replaceAll('_', '-')}`);

  if (state.stock !== 'all') segments.push(`stock-${state.stock}`);

  if (state.settlement && state.region)
    segments.push(
      `settlement-${encodeURIComponent(normalizePharmacyLocationSlug(state.settlement))}`
    );

  if (state.region)
    segments.push(
      `region-${encodeURIComponent(normalizePharmacyLocationSlug(state.region))}`
    );

  if (state.date.from) segments.push(`date-from-${state.date.from}`);
  if (state.date.to) segments.push(`date-to-${state.date.to}`);
  if (state.page !== 1) segments.push(`page-${state.page}`);
  if (state.perPage !== 20) segments.push(`per-page-${state.perPage}`);

  parseAdminProductPharmaciesPath(segments);

  return segments.length ? `${base}/${segments.join('/')}` : base;
}

//===============================================================

export type AdminProductClientsRouteState = Omit<
  AdminProductClientsQuery,
  'search' | 'page' | 'perPage'
> &
  ProductPagination;

//===============================================================

export const DEFAULT_ADMIN_PRODUCT_CLIENTS_ROUTE: AdminProductClientsRouteState =
  DEFAULT_PRODUCT_PAGINATION;

//===============================================================

export function countAdminProductClientFilters(
  state: AdminProductClientsRouteState
) {
  return [
    state.ownerId,
    state.pharmacyId,
    state.clientId,
    state.status,
    state.firstOrderFrom || state.firstOrderTo,
  ].filter(Boolean).length;
}

//===============================================================

export function parseAdminProductClientsPath(
  segments: readonly string[]
): AdminProductClientsRouteState {
  const result: {
    -readonly [K in keyof AdminProductClientsRouteState]: AdminProductClientsRouteState[K];
  } = {
    ...DEFAULT_ADMIN_PRODUCT_CLIENTS_ROUTE,
  };

  const seen = new Set<string>();

  for (const segment of segments) {
    const match =
      /^(owner-id|pharmacy-id|client-id|status|date-from|date-to|per-page|page)-(.+)$/.exec(
        segment
      );

    if (!match || seen.has(match[1]!))
      throw new TypeError('Invalid product client filter');

    const field = match[1]!;
    const value = match[2]!;

    seen.add(field);

    switch (field) {
      case 'owner-id':
      case 'pharmacy-id':
      case 'client-id': {
        if (!isValidObjectId(value))
          throw new TypeError('Invalid product client scope');

        const key =
          field === 'owner-id'
            ? 'ownerId'
            : field === 'pharmacy-id'
              ? 'pharmacyId'
              : 'clientId';

        result[key] = value.toLowerCase();
        break;
      }
      case 'status':
        if (value !== 'active' && value !== 'blocked')
          throw new TypeError('Invalid client status');

        result.status = value;
        break;
      case 'date-from':
      case 'date-to':
        if (!isDateParam(value))
          throw new TypeError('Invalid first order date');

        result[field === 'date-from' ? 'firstOrderFrom' : 'firstOrderTo'] =
          value;
        break;
      case 'page':
        if (!/^[1-9]\d*$/.test(value) || Number(value) > 1000000)
          throw new TypeError('Invalid page');

        result.page = Number(value);
        break;
      case 'per-page':
        if (value !== '20' && value !== '50' && value !== '100')
          throw new TypeError('Invalid page size');

        result.perPage = Number(value) as ProductPagination['perPage'];
        break;
    }
  }

  if (
    (result.pharmacyId && !result.ownerId) ||
    !isDateRangeValid({ from: result.firstOrderFrom, to: result.firstOrderTo })
  )
    throw new TypeError('Invalid product client filters');

  return result;
}

//===============================================================

export function buildAdminProductClientsPath(
  productId: string,
  state: AdminProductClientsRouteState
) {
  const base = buildAdminProductDetailPath(productId, 'clients');

  const segments = [
    state.ownerId && `owner-id-${state.ownerId.toLowerCase()}`,
    state.pharmacyId && `pharmacy-id-${state.pharmacyId.toLowerCase()}`,
    state.clientId && `client-id-${state.clientId.toLowerCase()}`,
    state.status && `status-${state.status}`,
    state.firstOrderFrom && `date-from-${state.firstOrderFrom}`,
    state.firstOrderTo && `date-to-${state.firstOrderTo}`,
    state.page !== 1 && `page-${state.page}`,
    state.perPage !== 20 && `per-page-${state.perPage}`,
  ].filter((segment): segment is string => Boolean(segment));

  parseAdminProductClientsPath(segments);

  return [base, ...segments].join('/');
}
