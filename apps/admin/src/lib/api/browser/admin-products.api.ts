import 'client-only';

import { isRecord } from '@e-pharmacy/utils/guards';
import { isValidObjectId } from '@e-pharmacy/validation/url';

import { localApiRequest } from '@e-pharmacy/next-api/browser';
import { appendQueryParams } from '@e-pharmacy/api-client/transport';

import {
  parseAdminProductAccess,
  parseAdminPharmacyOptionsResponse,
  parseAdminProductListResponse,
  parseAdminProductOptionsResponse,
  parseAdminProductStatistics,
  parseAdminProductSales,
  parseAdminProductPharmacies,
  parseAdminProductClientsResponse,
  parseAdminClientOptionsResponse,
  parseAdminProductDetail,
  parseAdminProductStatusResponse,
  parseApiResponseData,
  parseProductCategoryReferencesResponse,
} from '@e-pharmacy/api-client/response';

import type {
  AdminProductQuery,
  AdminProductPharmaciesQuery,
  AdminProductStatusPayload,
  AdminProductCreatePayload,
  AdminProductDraftPayload,
} from '@e-pharmacy/types/products';

import type {
  AdminProductClientsQuery,
  AdminClientOptionsQuery,
} from '@e-pharmacy/types/admin';

import { requestProductNavigationRefresh } from '@/lib/products/product-navigation-refresh';
import { requestProductRequestNavigationRefresh } from '@/lib/product-requests/product-request-navigation-refresh';
import { parseAdminProductSource } from '@/lib/product-requests/admin-product-request-detail';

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

export async function getAdminProductStatistics(
  options?: ReadOptions,
  scope: Pick<AdminProductQuery, 'ownerId' | 'pharmacyId'> = {}
) {
  return parseApiResponseData(
    await localApiRequest(
      appendQueryParams(adminApiRoutes.products.statistics, scope),
      {
        signal: options?.signal,
      }
    ),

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

  const result = parseApiResponseData(
    await localApiRequest(path, {
      method: 'PATCH',
      body: payload,
      signal: options?.signal,
    }),

    parseAdminProductStatusResponse,
    { url: path, method: 'PATCH' }
  );

  if (
    result.id !== id ||
    result.status !== (payload.action === 'deactivate' ? 'blocked' : 'active')
  )
    throw new Error('Unexpected product status response.');

  requestProductNavigationRefresh();

  if (payload.action === 'activate') requestProductRequestNavigationRefresh();

  return result;
}

//===================================================================

export async function getAdminProductSource(id: string, options?: ReadOptions) {
  const path = adminApiRoutes.products.source(id);

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),
    (raw) => parseAdminProductSource(raw, id)
  );
}

//===================================================================

export async function createAdminProductDraft(
  payload: AdminProductCreatePayload,
  options?: ReadOptions
) {
  const path = adminApiRoutes.products.list;

  const result = parseApiResponseData(
    await localApiRequest(path, {
      method: 'POST',
      body: payload,
      signal: options?.signal,
    }),

    (raw) => {
      if (
        !isRecord(raw) ||
        typeof raw.id !== 'string' ||
        !isValidObjectId(raw.id)
      )
        throw new Error('Invalid product creation response.');

      return { id: raw.id };
    },
    { url: path, method: 'POST' }
  );

  requestProductNavigationRefresh();

  if (payload.form.sourceRequestId) requestProductRequestNavigationRefresh();

  return result;
}

//===================================================================

export async function deleteAdminProductDraft(
  id: string,
  expectedRevision: AdminProductStatusPayload['expectedRevision'],
  options?: ReadOptions
): Promise<void> {
  const path = appendQueryParams(adminApiRoutes.products.details(id), {
    expectedRevision,
  });

  await localApiRequest(path, {
    method: 'DELETE',
    responseType: 'no-content',
    signal: options?.signal,
  });

  requestProductNavigationRefresh();
  requestProductRequestNavigationRefresh();
}

//===================================================================

export async function getAdminProductCategoryOptions(
  params: AdminProductQuery,
  options?: ReadOptions
) {
  return parseApiResponseData(
    await localApiRequest(
      appendQueryParams(adminApiRoutes.products.categoryOptions, params),
      { signal: options?.signal }
    ),

    parseProductCategoryReferencesResponse
  );
}

//===================================================================

export async function getAdminProductPharmacyOptions(
  params: AdminProductQuery,
  options?: ReadOptions
) {
  return parseApiResponseData(
    await localApiRequest(
      appendQueryParams(adminApiRoutes.products.pharmacyOptions, params),
      { signal: options?.signal }
    ),

    parseAdminPharmacyOptionsResponse
  );
}

//===================================================================

export async function uploadAdminProductDocument(
  payload: { name: string; type: string; size: number; dataUrl: string },
  options?: ReadOptions
) {
  const path = adminApiRoutes.products.uploadDocument;

  return parseApiResponseData(
    await localApiRequest(path, {
      method: 'POST',
      body: payload,
      signal: options?.signal,
    }),

    (raw) => {
      if (!isRecord(raw) || !isRecord(raw.document))
        throw new Error('Invalid product document response.');

      const { documentId, name, type, size } = raw.document;

      if (
        typeof documentId !== 'string' ||
        !isValidObjectId(documentId) ||
        name !== payload.name ||
        type !== payload.type ||
        size !== payload.size
      )
        throw new Error('Invalid product document metadata.');

      return {
        documentId,
        name: payload.name,
        type: payload.type,
        size: payload.size,
      };
    },
    { url: path, method: 'POST' }
  );
}

//===================================================================

export async function updateAdminProduct(
  id: string,

  payload: {
    form: AdminProductDraftPayload;
    expectedRevision: AdminProductStatusPayload['expectedRevision'];
    removePhoto?: boolean;
    discardPublicationField?: import('@e-pharmacy/types/products').ProductPublicationField;
  },

  options?: ReadOptions
) {
  if (!isValidObjectId(id)) throw new Error('Invalid product ID.');

  const path = adminApiRoutes.products.details(id);

  const result = parseApiResponseData(
    await localApiRequest(path, {
      method: 'PATCH',
      body: payload,
      signal: options?.signal,
    }),

    (raw) => {
      if (!isRecord(raw) || raw.id !== id)
        throw new Error('Invalid product update response.');
      return { id };
    },
    { url: path, method: 'PATCH' }
  );

  requestProductNavigationRefresh();

  return result;
}

//===============================================================

export async function getAdminProductSales(
  id: string,
  params: Readonly<{
    dateFrom: string;
    dateTo: string;
    groupBy: 'day' | 'month';
    ownerId?: string;
    pharmacyId?: string;
  }>,
  options?: ReadOptions
) {
  if (!isValidObjectId(id)) throw new TypeError('Invalid product ID.');

  return parseApiResponseData(
    await localApiRequest(
      appendQueryParams(adminApiRoutes.products.salesStatistics(id), params),
      { signal: options?.signal }
    ),

    parseAdminProductSales
  );
}

//===============================================================

export async function getAdminProductPharmacies(
  id: string,
  params: AdminProductPharmaciesQuery,
  options?: ReadOptions
) {
  if (!isValidObjectId(id)) throw new TypeError('Invalid product ID.');

  return parseApiResponseData(
    await localApiRequest(
      appendQueryParams(adminApiRoutes.products.pharmacies(id), params),
      { signal: options?.signal }
    ),

    parseAdminProductPharmacies
  );
}

//===============================================================

export async function getAdminProductClients(
  id: string,
  params: AdminProductClientsQuery = {},
  options?: ReadOptions
) {
  if (!isValidObjectId(id)) throw new TypeError('Invalid product ID.');

  return parseApiResponseData(
    await localApiRequest(
      appendQueryParams(adminApiRoutes.products.clients(id), params),
      { signal: options?.signal }
    ),

    parseAdminProductClientsResponse
  );
}

//===============================================================

export async function getAdminProductClientOptions(
  id: string,
  params: AdminClientOptionsQuery = {},
  options?: ReadOptions
) {
  if (!isValidObjectId(id)) throw new TypeError('Invalid product ID.');

  return parseApiResponseData(
    await localApiRequest(
      appendQueryParams(adminApiRoutes.products.clientOptions(id), params),
      { signal: options?.signal }
    ),

    parseAdminClientOptionsResponse
  );
}
