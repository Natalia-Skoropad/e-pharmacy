import 'client-only';

import { localApiRequest } from '@e-pharmacy/next-api/browser';
import { appendQueryParams } from '@e-pharmacy/api-client/transport';

import {
  parseAdminProductAccess,
  parseAdminProductListResponse,
  parseAdminProductOptionsResponse,
  parseAdminProductStatistics,
  parseAdminProductDetail,
  parseAdminProductStatusResponse,
  parseApiResponseData,
  parseProductCategoryReferencesResponse,
} from '@e-pharmacy/api-client/response';

import type {
  AdminProductQuery,
  AdminProductStatusPayload,
} from '@e-pharmacy/types/products';

import { adminApiRoutes } from '@/lib/api/routes/admin-api-routes';

//===================================================================

type ReadOptions = Readonly<{ signal?: AbortSignal }>;

//===================================================================

export async function getAdminProductAccess(options?: ReadOptions) {
  return parseApiResponseData(
    await localApiRequest(adminApiRoutes.products.access, {
      signal: options?.signal,
    }),

    parseAdminProductAccess
  );
}

//===================================================================

export async function getAdminProductCategories(options?: ReadOptions) {
  return parseApiResponseData(
    await localApiRequest(adminApiRoutes.products.categories, {
      signal: options?.signal,
    }),

    parseProductCategoryReferencesResponse
  );
}

//===================================================================

export async function getAdminProducts(
  params: AdminProductQuery = {},
  options?: ReadOptions
) {
  return parseApiResponseData(
    await localApiRequest(
      appendQueryParams(adminApiRoutes.products.list, params),
      { signal: options?.signal }
    ),

    parseAdminProductListResponse
  );
}

//===================================================================

export async function getAdminProductOptions(
  params: AdminProductQuery = {},
  options?: ReadOptions
) {
  return parseApiResponseData(
    await localApiRequest(
      appendQueryParams(adminApiRoutes.products.options, params),
      { signal: options?.signal }
    ),

    parseAdminProductOptionsResponse
  );
}

//===================================================================

export async function getAdminProductStatistics(options?: ReadOptions) {
  return parseApiResponseData(
    await localApiRequest(adminApiRoutes.products.statistics, {
      signal: options?.signal,
    }),

    parseAdminProductStatistics
  );
}

//===================================================================

export async function getAdminProductDetail(id: string, options?: ReadOptions) {
  return parseApiResponseData(
    await localApiRequest(adminApiRoutes.products.details(id), {
      signal: options?.signal,
    }),

    parseAdminProductDetail
  );
}

//===================================================================

export async function updateAdminProductStatus(
  id: string,
  payload: AdminProductStatusPayload,
  options?: ReadOptions
) {
  const path = adminApiRoutes.products.status(id);

  return parseApiResponseData(
    await localApiRequest(path, {
      method: 'PATCH',
      body: payload,
      signal: options?.signal,
    }),

    parseAdminProductStatusResponse,
    { url: path, method: 'PATCH' }
  );
}
