import type {
  AdminProductQuery,
  ProductStatus,
} from '@e-pharmacy/types/products';

import {
  isDateParam,
  isDateRangeValid,
  isValidObjectId,
} from '@e-pharmacy/validation/url';

import { ADMIN_ROUTES } from '@/lib/routes';

//===============================================================

export const PRODUCT_PAGE_SIZES = [10, 20, 50, 100] as const;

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
  categoryId: string;
  pharmacyId: string;
  status: ProductStatus | 'all';
  addedToPharmacies: 'all' | 'added' | 'not-added';
  created: ProductDateRange;
  updated: ProductDateRange;
}>;

//===============================================================

export const DEFAULT_PRODUCT_FILTERS: ProductFilters = {
  productId: '',
  categoryId: '',
  pharmacyId: '',
  status: 'all',
  addedToPharmacies: 'all',
  created: { from: '', to: '' },
  updated: { from: '', to: '' },
};

//===============================================================

export const DEFAULT_PRODUCT_PAGINATION: ProductPagination = {
  page: 1,
  perPage: 10,
};

//===============================================================

const PREFIXES = [
  'product-id-',
  'category-id-',
  'pharmacy-id-',
  'status-',
  'added-to-pharmacies-',
  'created-from-',
  'created-to-',
  'updated-from-',
  'updated-to-',
  'page-',
  'per-page-',
];

//===============================================================

export function isAdminProductsFilterRoute(segments: readonly string[]) {
  return segments.every((segment) =>
    PREFIXES.some((prefix) => segment.startsWith(prefix))
  );
}

//===============================================================

export function parseAdminProductsPath(segments: readonly string[]) {
  let filters = { ...DEFAULT_PRODUCT_FILTERS };
  let pagination = { ...DEFAULT_PRODUCT_PAGINATION };

  for (const segment of segments) {
    const prefix = PREFIXES.find((value) => segment.startsWith(value));

    if (!prefix) continue;

    const value = segment.slice(prefix.length);

    if (
      prefix === 'product-id-' ||
      prefix === 'category-id-' ||
      prefix === 'pharmacy-id-'
    ) {
      if (isValidObjectId(value)) {
        const field =
          prefix === 'product-id-'
            ? 'productId'
            : prefix === 'category-id-'
              ? 'categoryId'
              : 'pharmacyId';

        filters[field] = value.toLowerCase();
      }
    } else if (
      prefix === 'status-' &&
      (value === 'new' || value === 'active' || value === 'blocked')
    ) {
      filters.status = value;
    } else if (
      prefix === 'added-to-pharmacies-' &&
      (value === 'added' || value === 'not-added')
    ) {
      filters.addedToPharmacies = value;
    } else if (
      (prefix.startsWith('created-') || prefix.startsWith('updated-')) &&
      isDateParam(value)
    ) {
      const field = prefix.startsWith('created-') ? 'created' : 'updated';

      filters[field] = {
        ...filters[field],
        [prefix.endsWith('from-') ? 'from' : 'to']: value,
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

  if (!isDateRangeValid(filters.created))
    filters = { ...filters, created: DEFAULT_PRODUCT_FILTERS.created };

  if (!isDateRangeValid(filters.updated))
    filters = { ...filters, updated: DEFAULT_PRODUCT_FILTERS.updated };

  return { filters, pagination };
}

//===============================================================

export function buildAdminProductsPath(
  filters: ProductFilters,
  pagination = DEFAULT_PRODUCT_PAGINATION
) {
  const segments: string[] = [];
  if (filters.productId) segments.push(`product-id-${filters.productId}`);
  if (filters.categoryId) segments.push(`category-id-${filters.categoryId}`);
  if (filters.pharmacyId) segments.push(`pharmacy-id-${filters.pharmacyId}`);
  if (filters.status !== 'all') segments.push(`status-${filters.status}`);

  if (filters.addedToPharmacies !== 'all')
    segments.push(`added-to-pharmacies-${filters.addedToPharmacies}`);

  for (const key of ['created', 'updated'] as const) {
    if (!isDateRangeValid(filters[key])) continue;
    if (filters[key].from) segments.push(`${key}-from-${filters[key].from}`);
    if (filters[key].to) segments.push(`${key}-to-${filters[key].to}`);
  }

  if (
    Number.isSafeInteger(pagination.page) &&
    pagination.page > 1 &&
    pagination.page <= 1000000
  )
    segments.push(`page-${pagination.page}`);

  if (pagination.perPage !== 10)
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
    categoryId: filters.categoryId || undefined,
    pharmacyId: filters.pharmacyId || undefined,
    status: filters.status === 'all' ? undefined : filters.status,

    addedToPharmacies:
      filters.addedToPharmacies === 'all'
        ? undefined
        : filters.addedToPharmacies,

    createdFrom: filters.created.from || undefined,
    createdTo: filters.created.to || undefined,
    updatedFrom: filters.updated.from || undefined,
    updatedTo: filters.updated.to || undefined,
  };
}

//===============================================================

export function countProductFilters(filters: ProductFilters) {
  return [
    filters.productId,
    filters.categoryId,
    filters.pharmacyId,
    filters.status !== 'all',
    filters.addedToPharmacies !== 'all',
    filters.created.from || filters.created.to,
    filters.updated.from || filters.updated.to,
  ].filter(Boolean).length;
}

//===============================================================

// Details is the canonical bare Product ID route; editor tabs are child paths.
export const PRODUCT_DETAIL_TAB_LABELS = {
  details: 'Details',
  'product-data': 'Product data',
  characteristics: 'Characteristics',
  'full-description': 'About product',
  'note-for-admin': 'Note for Admin',
  documents: 'Documents',
} as const;

//===============================================================

export type ProductDetailTab = keyof typeof PRODUCT_DETAIL_TAB_LABELS;

//===============================================================

export function resolveAdminProductDetailRoute(segments: readonly string[]) {
  const [id, rawTab = 'details'] = segments;

  if (
    !id ||
    !isValidObjectId(id) ||
    segments.length > 2 ||
    !Object.prototype.hasOwnProperty.call(PRODUCT_DETAIL_TAB_LABELS, rawTab)
  )
    return null;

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
