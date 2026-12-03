import 'client-only';

import {
  parseAdminProductAccess,
  parseApiResponseData,
  parseProductCategoryReferencesResponse,
} from '@e-pharmacy/api-client/response';

import { localApiRequest } from '@e-pharmacy/next-api/browser';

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
