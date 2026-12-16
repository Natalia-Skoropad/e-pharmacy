import 'client-only';

import {
  parseAdminAuditActorsResponse,
  parseAdminAuditDetailsResponse,
  parseAdminAuditListResponse,
  type AdminAuditQueryParams,
} from '@e-pharmacy/validation/audit';

import { isValidObjectId } from '@e-pharmacy/validation/url';

import type {
  AdminClientRegistryQuery,
  AdminClientOptionsQuery,
} from '@e-pharmacy/types/admin';

import { appendQueryParams } from '@e-pharmacy/api-client/transport';

import {
  parseApiResponseData,
  parseAdminPharmacyListResponse,
  parseAdminClientRegistryResponse,
  parseAdminClientOptionsResponse,
  parseAdminClientDetailResponse,
  parseAdminClientCommentsResponse,
  parseAdminClientCommentResponse,
  parseAdminClientProductsResponse,
  parseClientOrderStatistics,
  normalizeOrderSalesStatistics,
  type OrderSalesStatisticsQueryParams,
} from '@e-pharmacy/api-client/response';

import { localApiRequest } from '@e-pharmacy/next-api/browser';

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

//===================================================================

// Client relationship metrics use the existing validated pharmacy table DTO.
export async function getAdminClientPharmacies(
  clientId: string,
  query: Readonly<{
    ownerId?: string;
    pharmacyId?: string;
    ownerSearch?: string;
    pharmacySearch?: string;
    region?: string;
    settlement?: string;
    status?: string;
    createdFrom?: string;
    createdTo?: string;
    sort?: string;
    page?: number;
    perPage?: number;
  }> = {},
  options?: ReadOptions
) {
  const path = appendQueryParams(
    adminApiRoutes.clients.pharmacies(validatedId(clientId)),
    query
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    (payload: unknown) => {
      if (
        !payload ||
        typeof payload !== 'object' ||
        !('items' in payload) ||
        !Array.isArray(payload.items)
      )
        throw new TypeError('Invalid client pharmacies response.');

      const dates =
        'availableCreatedDates' in payload
          ? payload.availableCreatedDates
          : undefined;

      if (
        !Array.isArray(dates) ||
        dates.some(
          (date: unknown) =>
            typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
        )
      )
        throw new TypeError('Invalid pharmacy association dates.');

      const normalized = parseAdminPharmacyListResponse({
        ...payload,

        items: payload.items.map((row: unknown) => {
          if (
            !row ||
            typeof row !== 'object' ||
            !('pharmacyId' in row) ||
            !('pharmacyName' in row) ||
            !('successfulOrdersAmount' in row)
          )
            throw new TypeError('Invalid client pharmacy row.');

          const fields = row as Record<string, unknown>;
          const owner = fields.owner;

          return {
            ...row,
            id: row.pharmacyId,
            name: row.pharmacyName,
            activeClientsCount: 0,
            addedProductsCount: 0,
            successfulRevenue: row.successfulOrdersAmount,
            imageUrl: fields.imageUrl || undefined,
            email: fields.email || undefined,
            phone: fields.phone || undefined,

            owner:
              owner && typeof owner === 'object' && 'pictureUrl' in owner
                ? { ...owner, pictureUrl: owner.pictureUrl || undefined }
                : owner,
          };
        }),
      });

      return { ...normalized, availableCreatedDates: dates as string[] };
    },

    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminClientProducts(
  clientId: string,

  query: Readonly<{
    ownerId?: string;
    productId?: string;
    keyword?: string;
    category?: string;
    status?: 'active' | 'blocked';
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    perPage?: number;
  }> = {},

  options?: ReadOptions
) {
  const path = appendQueryParams(
    adminApiRoutes.clients.products(validatedId(clientId)),
    query
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminClientProductsResponse,

    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminClientComments(
  clientId: string,
  options?: ReadOptions
) {
  const id = validatedId(clientId);
  const path = adminApiRoutes.clients.comments(id);

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    (value: unknown) => parseAdminClientCommentsResponse(value, id),

    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function createAdminClientComment(
  clientId: string,
  payload: Readonly<{ text: string; clientRequestId: string }>,
  options?: ReadOptions
) {
  const id = validatedId(clientId);
  const path = adminApiRoutes.clients.comments(id);

  return parseApiResponseData(
    await localApiRequest(path, {
      method: 'POST',
      body: payload,
      signal: options?.signal,
    }),

    (value: unknown) => parseAdminClientCommentResponse(value, id),

    { url: path, method: 'POST' }
  );
}

//===================================================================

export async function deleteAdminClientComment(
  clientId: string,
  commentId: string,
  options?: ReadOptions
): Promise<void> {
  const path = adminApiRoutes.clients.comment(
    validatedId(clientId),
    validatedId(commentId)
  );

  await localApiRequest(path, {
    method: 'DELETE',
    responseType: 'no-content',
    signal: options?.signal,
  });
}

//===================================================================

export type AdminClientActivityQuery = Pick<
  AdminAuditQueryParams,
  'page' | 'perPage' | 'dateFrom' | 'dateTo' | 'action' | 'actorUserId'
> &
  Readonly<{ section?: 'clients'; actorType?: 'employee' | 'client' }>;

//===================================================================

export async function getAdminClientActivity(
  clientId: string,
  query: AdminClientActivityQuery = {},
  options?: ReadOptions
) {
  const path = appendQueryParams(
    adminApiRoutes.clients.activity(validatedId(clientId)),
    query
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminAuditListResponse,

    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminClientActivityActors(
  clientId: string,
  options?: ReadOptions
) {
  const path = adminApiRoutes.clients.activityActors(validatedId(clientId));

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminAuditActorsResponse,

    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminClientActivityDetails(
  clientId: string,
  auditLogId: string,
  options?: ReadOptions
) {
  const path = adminApiRoutes.clients.activityDetail(
    validatedId(clientId),
    validatedId(auditLogId)
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminAuditDetailsResponse,

    { url: path, method: 'GET' }
  );
}
