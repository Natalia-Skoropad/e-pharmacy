import {
  isDateParam,
  isDateRangeValid,
  isValidObjectId,
} from '@e-pharmacy/validation/url';

//===================================================================

export type AdminClientProductsState = Readonly<{
  ownerId: string;
  productId: string;
  category: string;
  status: 'all' | 'active' | 'blocked';
  dateFrom: string;
  dateTo: string;
  page: number;
  perPage: 20 | 50 | 100;
}>;

//===================================================================

export const DEFAULT_CLIENT_PRODUCTS_STATE: AdminClientProductsState = {
  ownerId: '',
  productId: '',
  category: '',
  status: 'all',
  dateFrom: '',
  dateTo: '',
  page: 1,
  perPage: 20,
};

//===================================================================

/** A product selected in one owner scope must not survive a scope change. */
export function changeAdminClientProductsOwner(
  state: AdminClientProductsState,
  ownerId: string
): AdminClientProductsState {
  const nextOwnerId = ownerId.toLowerCase();

  return {
    ...state,
    ownerId: nextOwnerId,
    productId: nextOwnerId === state.ownerId ? state.productId : '',
    page: 1,
  };
}

//===================================================================

export function parseAdminClientProductsSegments(
  segments: readonly string[] = []
): AdminClientProductsState {
  const state = { ...DEFAULT_CLIENT_PRODUCTS_STATE };
  const seen = new Set<string>();

  for (const segment of segments) {
    const prefix = [
      'owner-id-',
      'product-id-',
      'category-',
      'status-',
      'date-from-',
      'date-to-',
      'per-page-',
      'page-',
    ].find((item) => segment.startsWith(item));

    if (!prefix || seen.has(prefix))
      throw new TypeError('Invalid client product filter.');

    seen.add(prefix);

    const value = segment.slice(prefix.length);

    switch (prefix) {
      case 'owner-id-':
      case 'product-id-':
        if (!isValidObjectId(value))
          throw new TypeError('Invalid product scope.');

        state[prefix === 'owner-id-' ? 'ownerId' : 'productId'] =
          value.toLowerCase();

        break;
      case 'category-':
        if (value.length > 100 || !/^[a-z]+(?:_[a-z]+)*$/.test(value))
          throw new TypeError('Invalid category.');

        state.category = value;

        break;
      case 'status-':
        if (value !== 'active' && value !== 'blocked')
          throw new TypeError('Invalid status.');

        state.status = value;

        break;
      case 'date-from-':
      case 'date-to-':
        if (!isDateParam(value)) throw new TypeError('Invalid date.');

        state[prefix === 'date-from-' ? 'dateFrom' : 'dateTo'] = value;

        break;
      case 'per-page-':
        if (value !== '20' && value !== '50' && value !== '100')
          throw new TypeError('Invalid page size.');

        state.perPage = Number(value) as 20 | 50 | 100;

        break;
      case 'page-':
        if (!/^[1-9]\d*$/.test(value) || Number(value) > 1000000)
          throw new TypeError('Invalid page.');

        state.page = Number(value);

        break;
    }
  }

  if (
    !isDateRangeValid({
      from: state.dateFrom || undefined,
      to: state.dateTo || undefined,
    })
  )
    throw new TypeError('Invalid date range.');

  return state;
}

//===================================================================

export function buildAdminClientProductsPath(
  clientId: string,
  state: AdminClientProductsState = DEFAULT_CLIENT_PRODUCTS_STATE
): string {
  if (!isValidObjectId(clientId)) throw new TypeError('Invalid client ID.');

  const segments = [
    state.ownerId && `owner-id-${state.ownerId.toLowerCase()}`,
    state.productId && `product-id-${state.productId.toLowerCase()}`,
    state.category && `category-${state.category}`,
    state.status !== 'all' && `status-${state.status}`,
    state.dateFrom && `date-from-${state.dateFrom}`,
    state.dateTo && `date-to-${state.dateTo}`,
    state.perPage !== 20 && `per-page-${state.perPage}`,
    state.page !== 1 && `page-${state.page}`,
  ].filter((value): value is string => Boolean(value));

  parseAdminClientProductsSegments(segments);

  return [
    `/admin/clients/${clientId.toLowerCase()}/products`,
    ...segments,
  ].join('/');
}
