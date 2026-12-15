import 'client-only';

import type {
  AdminClientRegistryQuery,
  AdminClientOptionsQuery,
} from '@e-pharmacy/types/admin';

import { appendQueryParams } from '@e-pharmacy/api-client/transport';

import {
  parseApiResponseData,
  parseAdminClientRegistryResponse,
  parseAdminClientOptionsResponse,
  parseAdminClientDetailResponse,
  parseClientOrderStatistics,
  normalizeOrderSalesStatistics,
  type OrderSalesStatisticsQueryParams,
} from '@e-pharmacy/api-client/response';

import { localApiRequest } from '@e-pharmacy/next-api/browser';
import { isValidObjectId } from '@e-pharmacy/validation/url';

import { adminApiRoutes } from '@/lib/api/routes/admin-api-routes';

//===================================================================

type ReadOptions = Readonly<{ signal?: AbortSignal }>;

//===================================================================

export async function getAdminClients(
  query: AdminClientRegistryQuery = {},
  options?: ReadOptions
) {
  const path = appendQueryParams(adminApiRoutes.clients.list, query);

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminClientRegistryResponse,

    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminClientOptions(
  query: AdminClientOptionsQuery = {},
  options?: ReadOptions
) {
  const path = appendQueryParams(adminApiRoutes.clients.options, query);

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminClientOptionsResponse,

    { url: path, method: 'GET' }
  );
}

//===================================================================

function validatedId(clientId: string) {
  if (!isValidObjectId(clientId)) throw new TypeError('Invalid client ID.');

  return clientId.toLowerCase();
}

//===================================================================

export async function getAdminClientDetail(
  clientId: string,
  options?: ReadOptions
) {
  const path = adminApiRoutes.clients.details(validatedId(clientId));

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminClientDetailResponse,

    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminClientOrderStatistics(
  clientId: string,
  options?: ReadOptions
) {
  const path = adminApiRoutes.clients.orderStatistics(validatedId(clientId));

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseClientOrderStatistics,

    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function updateAdminClientStatus(
  clientId: string,
  payload: Readonly<{
    status: 'active' | 'blocked';
    expectedRevision: string;
    reasonCode: string;
    explanation: string;
  }>
) {
  const path = adminApiRoutes.clients.status(validatedId(clientId));

  return parseApiResponseData(
    await localApiRequest(path, { method: 'PATCH', body: payload }),

    parseAdminClientDetailResponse,

    { url: path, method: 'PATCH' }
  );
}

//===================================================================

export async function getAdminClientSalesStatistics(
  clientId: string,

  query: Pick<
    OrderSalesStatisticsQueryParams,
    'dateFrom' | 'dateTo' | 'groupBy' | 'pharmacyId'
  > & { ownerId?: string },

  options?: ReadOptions
) {
  const path = appendQueryParams(
    adminApiRoutes.clients.salesStatistics(validatedId(clientId)),
    query
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    normalizeOrderSalesStatistics,

    { url: path, method: 'GET' }
  );
}
