import {
  isDateParam,
  isDateRangeValid,
  normalizeSlugEnumValue,
  slugifyStatus,
} from '@e-pharmacy/validation/url';

import { PRODUCT_REQUEST_STATUSES } from '@e-pharmacy/config/product-requests';
import { isProductCategorySlug } from '@e-pharmacy/validation/reference-data';

import { ADMIN_ROUTES } from '@/lib/routes';

import {
  CUSTOM_PRODUCT_REQUEST_CATEGORY_FILTER,
  DEFAULT_PRODUCT_REQUESTS_FILTERS,
  type ProductRequestsFilterState,
} from './admin-product-requests';

//===================================================================

export type ProductRequestsRouteParams = Readonly<{ filters?: string[] }>;

export type ProductRequestsPagination = Readonly<{
  page: number;
  perPage: 20 | 50 | 100;
}>;

export const DEFAULT_PRODUCT_REQUESTS_PAGINATION: ProductRequestsPagination = {
  page: 1,
  perPage: 20,
};

//===================================================================

export function isProductRequestsFilterSegment(segment: string): boolean {
  return (
    segment.startsWith('owner-id-') ||
    segment.startsWith('request-id-') ||
    segment.startsWith('category-') ||
    segment.startsWith('status-') ||
    segment.startsWith('date-from-') ||
    segment.startsWith('date-to-') ||
    segment.startsWith('page-') ||
    segment.startsWith('per-page-') ||
    segment === 'category-mode-custom'
  );
}

//===================================================================

export function isProductRequestsFilterRoute(
  segments: string[] | undefined
): boolean {
  return !segments?.length || segments.every(isProductRequestsFilterSegment);
}

//===================================================================

export function parseProductRequestsPaginationSegments(
  params: ProductRequestsRouteParams = {}
): ProductRequestsPagination {
  let page = 1;
  let perPage: ProductRequestsPagination['perPage'] = 20;

  for (const segment of params.filters ?? []) {
    if (segment.startsWith('page-')) {
      const raw = segment.slice(5);
      const number = Number(raw);

      if (/^[1-9]\d*$/.test(raw) && Number.isSafeInteger(number)) page = number;
    }

    if (segment.startsWith('per-page-')) {
      const raw = segment.slice('per-page-'.length);

      if (raw === '20' || raw === '50' || raw === '100') {
        perPage = Number(raw) as ProductRequestsPagination['perPage'];
      }
    }
  }

  return { page, perPage };
}

//===================================================================

export function parseProductRequestsSegments(
  params: ProductRequestsRouteParams = {},
  scopeOwnerId?: string
): ProductRequestsFilterState {
  const filters: {
    date: { from: string; to: string };
    ownerId: string;
    requestId: string;
    category: ProductRequestsFilterState['category'];
    status: ProductRequestsFilterState['status'];
  } = {
    ...DEFAULT_PRODUCT_REQUESTS_FILTERS,
    date: { ...DEFAULT_PRODUCT_REQUESTS_FILTERS.date },
  };

  for (const segment of params.filters ?? []) {
    if (segment.startsWith('owner-id-')) {
      const id = segment.slice('owner-id-'.length);

      if (/^[a-f0-9]{24}$/i.test(id)) filters.ownerId = id.toLowerCase();
      continue;
    }

    if (segment.startsWith('request-id-')) {
      const id = segment.slice('request-id-'.length);

      if (/^[a-f0-9]{24}$/i.test(id)) filters.requestId = id.toLowerCase();
      continue;
    }

    if (segment === 'category-mode-custom') {
      filters.category = CUSTOM_PRODUCT_REQUEST_CATEGORY_FILTER;
      continue;
    }

    if (segment.startsWith('category-')) {
      const slug = segment.slice('category-'.length).replace(/-/g, '_');

      if (isProductCategorySlug(slug)) filters.category = slug;
      continue;
    }

    if (segment.startsWith('status-')) {
      const status = normalizeSlugEnumValue(
        segment.slice(7),
        PRODUCT_REQUEST_STATUSES
      );

      if (status) filters.status = status;
      continue;
    }

    if (segment.startsWith('date-from-')) {
      const date = segment.slice('date-from-'.length);

      if (isDateParam(date)) filters.date.from = date;
      continue;
    }

    if (segment.startsWith('date-to-')) {
      const date = segment.slice('date-to-'.length);

      if (isDateParam(date)) filters.date.to = date;
    }
  }

  if (!isDateRangeValid(filters.date)) {
    filters.date = { ...DEFAULT_PRODUCT_REQUESTS_FILTERS.date };
  }

  if (scopeOwnerId) filters.ownerId = scopeOwnerId;
  if (!filters.ownerId) filters.requestId = '';

  return filters;
}

//===================================================================

export function buildProductRequestsPath(
  filters: ProductRequestsFilterState,
  pagination: ProductRequestsPagination = DEFAULT_PRODUCT_REQUESTS_PAGINATION,
  scopeOwnerId?: string
): string {
  const segments: string[] = [];

  if ((scopeOwnerId || filters.ownerId) && filters.requestId)
    segments.push(`request-id-${filters.requestId}`);

  if (!scopeOwnerId && filters.ownerId)
    segments.push(`owner-id-${filters.ownerId}`);

  if (filters.category === CUSTOM_PRODUCT_REQUEST_CATEGORY_FILTER) {
    segments.push('category-mode-custom');
  } else if (filters.category !== 'all') {
    segments.push(`category-${filters.category}`);
  }

  if (filters.status !== 'all')
    segments.push(`status-${slugifyStatus(filters.status)}`);

  if (isDateRangeValid(filters.date)) {
    if (filters.date.from) segments.push(`date-from-${filters.date.from}`);
    if (filters.date.to) segments.push(`date-to-${filters.date.to}`);
  }

  if (Number.isSafeInteger(pagination.page) && pagination.page > 1) {
    segments.push(`page-${pagination.page}`);
  }

  if (pagination.perPage === 50 || pagination.perPage === 100) {
    segments.push(`per-page-${pagination.perPage}`);
  }

  const base = scopeOwnerId
    ? `${ADMIN_ROUTES.PHARMACY_OWNERS}/${scopeOwnerId}/product-requests`
    : ADMIN_ROUTES.PRODUCT_REQUESTS;

  return segments.length ? `${base}/${segments.join('/')}` : base;
}
