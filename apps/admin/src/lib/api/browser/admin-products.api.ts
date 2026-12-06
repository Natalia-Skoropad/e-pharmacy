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
  parseAdminProductDetail,
  parseAdminProductStatusResponse,
  parseApiResponseData,
  parseProductCategoryReferencesResponse,
} from '@e-pharmacy/api-client/response';

import type {
  AdminProductQuery,
  AdminProductStatusPayload,
  AdminProductCreatePayload,
  AdminProductDraftPayload,
} from '@e-pharmacy/types/products';

import { requestProductNavigationRefresh } from '@/lib/products/product-navigation-refresh';
import { requestProductRequestNavigationRefresh } from '@/lib/product-requests/product-request-navigation-refresh';
import { parseAdminRequestDetail } from '@/lib/product-requests/admin-product-request-detail';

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
    (raw) => {
      if (!isRecord(raw)) throw new Error('Invalid product source response.');

      const request = parseAdminRequestDetail(raw);
      const existing = raw.existingProduct;

      if (
        request.id !== id.toLowerCase() ||
        request.status !== 'on_moderation' ||
        request.reviewState ||
        request.productId ||
        !request.updatedAt ||
        !Number.isFinite(Date.parse(request.updatedAt))
      )
        throw new Error('Invalid product source request.');

      if (
        !isRecord(raw.request) ||
        !Array.isArray(raw.request.additionalFiles) ||
        raw.request.additionalFiles.length !== request.files.length
      )
        throw new Error('Invalid source document list.');

      if (existing === null) return { request, existingProduct: null };

      if (
        !isRecord(existing) ||
        typeof existing.id !== 'string' ||
        !isValidObjectId(existing.id) ||
        (existing.status !== 'new' &&
          existing.status !== 'active' &&
          existing.status !== 'blocked')
      )
        throw new Error('Invalid existing product reference.');

      return {
        request,
        existingProduct: { id: existing.id, status: existing.status },
      };
    }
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
