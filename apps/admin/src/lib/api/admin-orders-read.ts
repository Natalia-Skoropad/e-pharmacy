import type {
  AdminOrderListQuery,
  AdminOrderListResponse,
  AdminOrderOptionsQuery,
  AdminOrderOptionsResponse,
} from '@e-pharmacy/types/admin';

import {
  parseAdminOrderListQuery,
  parseAdminOrderOptionsQuery,
} from '@e-pharmacy/validation/order';

import {
  ApiError,
  appendQueryParams,
  InvalidQueryParameterError,
} from '@e-pharmacy/api-client/transport';

import {
  parseApiResponseData,
  parseAdminOrderListResponse,
  parseAdminOrderOptionsResponse,
} from '@e-pharmacy/api-client/response';

//===================================================================

type ReadOptions = Readonly<{ signal?: AbortSignal }>;

//===================================================================

type ReadRequest = (
  path: string,
  options: Readonly<{
    method: 'GET';
    cache: 'no-store';
    signal?: AbortSignal;
  }>
) => Promise<unknown>;

//===================================================================

type ReadRoutes = Readonly<{ list: string; options: string }>;

//===================================================================

// The browser binding supplies trusted, application-local routes and the
// authenticated localApiRequest. Keep the transport injectable for tests;
// backend authorization is always enforced through the private BFF.
export function createAdminOrderReadClient(
  request: ReadRequest,
  routes: ReadRoutes
) {
  const { list, options: optionsRoute } = routes;

  function invalidResponse(path: string): never {
    throw new ApiError('Admin Orders response does not match the request.', {
      transportCode: 'INVALID_RESPONSE',
      method: 'GET',
      url: path,
    });
  }

  async function getAdminOrders(
    query: AdminOrderListQuery,
    options?: ReadOptions
  ): Promise<AdminOrderListResponse> {
    const parsed = parseAdminOrderListQuery(query);

    if (!parsed.success)
      throw new InvalidQueryParameterError('Invalid Admin Orders list query.');

    const path = appendQueryParams(list, parsed.data);

    const result = parseApiResponseData(
      await request(path, {
        method: 'GET',
        cache: 'no-store',
        signal: options?.signal,
      }),

      parseAdminOrderListResponse,
      { url: path, method: 'GET' }
    );

    const {
      scope,
      scopeId,
      status,
      page,
      perPage,
      ownerId,
      pharmacyId,
      clientId,
      orderId,
      orderNumber,
      paymentMethod,
      deliveryMethod,
      createdByType,
    } = parsed.data;

    const expectedOwnerId = scope === 'owner' ? scopeId : ownerId;

    const expectedTotal = status
      ? result.statistics[status].count
      : Object.values(result.statistics).reduce(
          (sum, group) => sum + group.count,
          0
        );

    if (
      result.perPage !== perPage ||
      result.page !== Math.min(page, Math.max(1, result.totalPages)) ||
      result.total !== expectedTotal ||
      result.items.some(
        (item) =>
          (status !== undefined && item.status !== status) ||
          (scope === 'product'
            ? item.productSelection?.productId !== scopeId
            : item.productSelection !== undefined) ||
          (scope === 'pharmacy' && item.pharmacy.id !== scopeId) ||
          (scope === 'client' && item.client.id !== scopeId) ||
          (expectedOwnerId !== undefined &&
            item.owner !== null &&
            item.owner.id !== expectedOwnerId) ||
          (pharmacyId !== undefined && item.pharmacy.id !== pharmacyId) ||
          (clientId !== undefined && item.client.id !== clientId) ||
          (orderId !== undefined && item.id !== orderId) ||
          (orderNumber !== undefined &&
            item.orderNumber.toLowerCase() !== orderNumber.toLowerCase()) ||
          (paymentMethod !== undefined &&
            item.paymentMethod !== paymentMethod) ||
          (deliveryMethod !== undefined &&
            item.deliveryMethod !== deliveryMethod) ||
          (createdByType !== undefined && item.createdByType !== createdByType)
      )
    )
      return invalidResponse(path);

    return result;
  }

  //===================================================================

  async function getAdminOrderOptions(
    query: AdminOrderOptionsQuery,
    options?: ReadOptions
  ): Promise<AdminOrderOptionsResponse> {
    const parsed = parseAdminOrderOptionsQuery(query);

    if (!parsed.success)
      throw new InvalidQueryParameterError(
        'Invalid Admin Orders options query.'
      );

    const path = appendQueryParams(optionsRoute, parsed.data);

    const result = parseApiResponseData(
      await request(path, {
        method: 'GET',
        cache: 'no-store',
        signal: options?.signal,
      }),

      parseAdminOrderOptionsResponse,
      { url: path, method: 'GET' }
    );

    if (
      result.perPage !== parsed.data.perPage ||
      result.page > parsed.data.page ||
      (result.selected !== null &&
        result.selected.id !== parsed.data.selectedId) ||
      (result.selected === null &&
        result.items.some((item) => item.id === parsed.data.selectedId))
    )
      return invalidResponse(path);

    return result;
  }

  return { getAdminOrders, getAdminOrderOptions };
}
