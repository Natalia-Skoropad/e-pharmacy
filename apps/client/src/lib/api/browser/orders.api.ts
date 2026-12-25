import 'client-only';

import { ApiError, appendQueryParams } from '@e-pharmacy/api-client/transport';

import {
  parseApiResponseData,
  parseCheckoutOrderResponse,
  parseClientOrderDetailsResponse,
  parseClientOrdersResponse,
} from '@e-pharmacy/api-client/response';

import { localApiRequest } from '@e-pharmacy/next-api/browser';

import type {
  CheckoutOrderPayload,
  CheckoutOrderResponse,
  ClientOrderDetailsResponse,
  ClientOrdersResponse,
  DeliveryMethod,
  OrderCreatedByType,
  OrderStatus,
  PaymentMethod,
} from '@e-pharmacy/types/orders';

import { clientApiRoutes as ROUTES } from '@/lib/api/routes/client-api-routes';

import type {
  MutationRequestOptions,
  ReadRequestOptions,
} from '@/lib/api/request-options';

//===================================================================

export type ClientOrdersQueryParams = Readonly<{
  page?: number;
  perPage?: number;
  dateFrom?: string;
  dateTo?: string;
  pharmacy?: string;
  pharmacyId?: string;
  orderNumber?: string;
  deliveryMethod?: DeliveryMethod;
  paymentMethod?: PaymentMethod;
  status?: OrderStatus;
  createdByType?: OrderCreatedByType;
}>;

//===================================================================

export async function checkoutOrder(
  payload: CheckoutOrderPayload,
  options: MutationRequestOptions = {}
): Promise<CheckoutOrderResponse> {
  const path = ROUTES.orders.checkout;

  return parseApiResponseData(
    await localApiRequest(path, { ...options, method: 'POST', body: payload }),
    parseCheckoutOrderResponse,
    { url: path, method: 'POST' }
  );
}

//===================================================================

export async function getOrders(
  params: ClientOrdersQueryParams = {},
  options?: ReadRequestOptions
): Promise<ClientOrdersResponse> {
  const path = appendQueryParams(ROUTES.orders.list, params);

  return parseApiResponseData(
    await localApiRequest(path, options),
    parseClientOrdersResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getOrderDetails(
  orderId: string,
  options?: ReadRequestOptions
): Promise<ClientOrderDetailsResponse> {
  const path = ROUTES.orders.details(orderId);

  const response = parseApiResponseData(
    await localApiRequest(path, options),
    parseClientOrderDetailsResponse,
    { url: path, method: 'GET' }
  );

  return assertRequestedOrder(response, orderId, path, 'GET');
}

//===================================================================

export async function cancelClientOrder(
  orderId: string,
  input: { reasonCode: string; otherReason?: string },
  options: MutationRequestOptions = {}
): Promise<ClientOrderDetailsResponse> {
  const path = ROUTES.orders.cancel(orderId);

  const response = parseApiResponseData(
    await localApiRequest(path, { ...options, method: 'POST', body: input }),
    parseClientOrderDetailsResponse,
    { url: path, method: 'POST' }
  );

  return assertRequestedOrder(response, orderId, path, 'POST');
}

//===================================================================

function assertRequestedOrder(
  response: ClientOrderDetailsResponse,
  orderId: string,
  path: string,
  method: 'GET' | 'POST'
): ClientOrderDetailsResponse {
  if (response.order.id !== orderId.toLowerCase()) {
    throw new ApiError('The server returned an unexpected order.', {
      transportCode: 'INVALID_RESPONSE',
      url: path,
      method,
    });
  }

  return response;
}
