import 'client-only';

import {
  parseApiResponseData,
  parseAdminPharmacyOptionsResponse,
  normalizeOrderSalesStatistics,
  parseActiveSessionsResponse,
  parsePharmacyOwnerDocumentsResponse,
} from '@e-pharmacy/api-client/response';

import { ApiError, appendQueryParams } from '@e-pharmacy/api-client/transport';
import type { OrderSalesStatisticsQueryParams } from '@e-pharmacy/api-client/response';

import { localApiRequest } from '@e-pharmacy/next-api/browser';

import type {
  AdminPharmacyOptionsResponse,
  AdminPharmacyOwnerCommentResponse,
  AdminPharmacyOwnerCommentsResponse,
  AdminPharmacyOwnerDetail,
  AdminPharmacyOwnerListResponse,
  AdminPharmacyOwnerOptionsResponse,
  AdminPharmacyOwnerPharmaciesResponse,
  AdminPharmacyOwnerStatistics,
  AdminPharmacyOwnerStatusMutationResponse,
  CreateAdminPharmacyOwnerCommentPayload,
  UpdateAdminPharmacyOwnerStatusPayload,
} from '@e-pharmacy/types/admin';

import type { PharmacyOwnerDocumentsResponse } from '@e-pharmacy/types/pharmacy-owners';

import {
  parseAdminAuditListResponse,
  parseAdminAuditActorsResponse,
  parseAdminAuditDetailsResponse,
  type AdminAuditActorsResponse,
  type AdminAuditDetailsResponse,
  type AdminAuditListItem,
  type AdminAuditQueryParams,
  type AdminAuditListResponse,
} from '@e-pharmacy/validation/audit';

import { adminApiRoutes as ADMIN_API_ROUTES } from '@/lib/api/routes/admin-api-routes';

import {
  parseAdminPharmacyLocationRows,
  type AdminPharmacyRegistryOptionsQueryParams,
} from '@/lib/api/browser/admin-pharmacy-registry.api';

import {
  assertAdminPharmacyOwnerEntityId,
  parseAdminPharmacyOwnerCommentResponse,
  parseAdminPharmacyOwnerCommentsResponse,
  parseAdminPharmacyOwnerDetail,
  parseAdminPharmacyOwnerListResponse,
  parseAdminPharmacyOwnerOptionsResponse,
  parseAdminPharmacyOwnerPharmaciesResponse,
  parseAdminPharmacyOwnerStatistics,
  parseAdminPharmacyOwnerStatusMutationResponse,
  type AdminOwnerPharmacyStatus,
  type AdminOwnerRatingFilter,
  type AdminPharmacyOwnerStatus,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner';

//===================================================================

export type AdminPharmacyOwnerListQueryParams = Readonly<{
  ownerId?: string;
  search?: string;
  status?: AdminPharmacyOwnerStatus;
  registeredFrom?: string;
  registeredTo?: string;
  page?: number;
  perPage?: 20 | 50 | 100;
}>;

//===================================================================

export type AdminPharmacyOwnerOptionsQueryParams = Readonly<{
  ownerId?: string;
  page?: number;
  search?: string;
  limit?: number;
}>;

//===================================================================

export type AdminPharmacyOwnerPharmaciesQueryParams = Readonly<{
  pharmacyId?: string;
  settlement?: string;
  region?: string;
  search?: string;
  status?: AdminOwnerPharmacyStatus;
  createdFrom?: string;
  createdTo?: string;
  rating?: AdminOwnerRatingFilter;
  page?: number;
  perPage?: 20 | 50 | 100;
}>;

//===================================================================

export type AdminPharmacyOwnerActivityQueryParams = Readonly<
  Pick<
    AdminAuditQueryParams,
    | 'page'
    | 'perPage'
    | 'dateFrom'
    | 'dateTo'
    | 'action'
    | 'actorUserId'
    | 'actorType'
  >
>;

//===================================================================

function ownerId(value: string): string {
  return assertAdminPharmacyOwnerEntityId(value, 'owner id');
}

//===================================================================

function nestedId(value: string, label: string): string {
  return assertAdminPharmacyOwnerEntityId(value, label);
}

//===================================================================

export async function getAdminPharmacyOwners(
  params: AdminPharmacyOwnerListQueryParams = {},
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyOwnerListResponse> {
  const path = appendQueryParams(ADMIN_API_ROUTES.pharmacyOwners.list, params);

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyOwnerListResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminPharmacyOwnerSummary(
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyOwnerStatistics> {
  const path = ADMIN_API_ROUTES.pharmacyOwners.summary;

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyOwnerStatistics,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminPharmacyOwnerOptions(
  params: AdminPharmacyOwnerOptionsQueryParams = {},
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyOwnerOptionsResponse> {
  const path = appendQueryParams(
    ADMIN_API_ROUTES.pharmacyOwners.options,
    params
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyOwnerOptionsResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminPharmacyOwnerDetail(
  rawOwnerId: string,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyOwnerDetail> {
  const path = ADMIN_API_ROUTES.pharmacyOwners.details(ownerId(rawOwnerId));

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyOwnerDetail,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function updateAdminPharmacyOwnerStatus(
  rawOwnerId: string,
  payload: UpdateAdminPharmacyOwnerStatusPayload,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyOwnerStatusMutationResponse> {
  const path = ADMIN_API_ROUTES.pharmacyOwners.status(ownerId(rawOwnerId));

  return parseApiResponseData(
    await localApiRequest(path, {
      method: 'PATCH',
      body: payload,
      signal: options?.signal,
    }),

    parseAdminPharmacyOwnerStatusMutationResponse,
    { url: path, method: 'PATCH' }
  );
}

//===================================================================

export async function getAdminPharmacyOwnerPharmacies(
  rawOwnerId: string,
  params: AdminPharmacyOwnerPharmaciesQueryParams = {},
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyOwnerPharmaciesResponse> {
  const base = ADMIN_API_ROUTES.pharmacyOwners.pharmacies(ownerId(rawOwnerId));
  const path = appendQueryParams(base, params);

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyOwnerPharmaciesResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminPharmacyOwnerLinkedPharmacyOptions(
  rawOwnerId: string,
  params: Omit<AdminPharmacyRegistryOptionsQueryParams, 'ownerId'> = {},
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyOptionsResponse> {
  const base = ADMIN_API_ROUTES.pharmacyOwners.pharmacyOptions(
    ownerId(rawOwnerId)
  );

  const path = appendQueryParams(base, params);

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyOptionsResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminPharmacyOwnerLinkedPharmacyLocations(
  rawOwnerId: string,
  options?: Readonly<{ signal?: AbortSignal }>
) {
  const path = ADMIN_API_ROUTES.pharmacyOwners.pharmacyLocations(
    ownerId(rawOwnerId)
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyLocationRows,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminPharmacyOwnerDocuments(
  rawOwnerId: string,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<PharmacyOwnerDocumentsResponse> {
  const path = ADMIN_API_ROUTES.pharmacyOwners.documents(ownerId(rawOwnerId));

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parsePharmacyOwnerDocumentsResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function downloadAdminPharmacyOwnerDocument(
  rawOwnerId: string,
  rawDocumentId: string,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<Blob> {
  const path = ADMIN_API_ROUTES.pharmacyOwners.document(
    ownerId(rawOwnerId),
    nestedId(rawDocumentId, 'document id')
  );

  return localApiRequest(path, {
    responseType: 'blob',
    signal: options?.signal,
  });
}

//===================================================================

export async function getAdminPharmacyOwnerComments(
  rawOwnerId: string,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyOwnerCommentsResponse> {
  const path = ADMIN_API_ROUTES.pharmacyOwners.comments(ownerId(rawOwnerId));

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyOwnerCommentsResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function createAdminPharmacyOwnerComment(
  rawOwnerId: string,
  payload: CreateAdminPharmacyOwnerCommentPayload,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyOwnerCommentResponse> {
  const path = ADMIN_API_ROUTES.pharmacyOwners.comments(ownerId(rawOwnerId));

  return parseApiResponseData(
    await localApiRequest(path, {
      method: 'POST',
      body: payload,
      signal: options?.signal,
    }),

    parseAdminPharmacyOwnerCommentResponse,
    { url: path, method: 'POST' }
  );
}

//===================================================================

export async function deleteAdminPharmacyOwnerComment(
  rawOwnerId: string,
  rawCommentId: string,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<void> {
  const path = ADMIN_API_ROUTES.pharmacyOwners.comment(
    ownerId(rawOwnerId),
    nestedId(rawCommentId, 'comment id')
  );

  await localApiRequest(path, {
    method: 'DELETE',
    responseType: 'no-content',
    signal: options?.signal,
  });
}

//===================================================================

export async function getAdminPharmacyOwnerActivity(
  rawOwnerId: string,
  params: AdminPharmacyOwnerActivityQueryParams = {},
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminAuditListResponse> {
  const id = ownerId(rawOwnerId);
  const base = ADMIN_API_ROUTES.pharmacyOwners.activity(id);

  const { page, perPage, dateFrom, dateTo, action, actorUserId, actorType } =
    params;

  const path = appendQueryParams(base, {
    page,
    perPage,
    dateFrom,
    dateTo,
    action,
    actorUserId,
    actorType,
  });

  const result = parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal, cache: 'no-store' }),

    parseAdminAuditListResponse,
    { url: path, method: 'GET' }
  );

  if (
    result.items.some((item) => !matchesOwnerActivityScope(item, id)) ||
    result.availableActions?.some(
      (action) => !action.startsWith('pharmacyOwner.')
    ) ||
    result.availableSections?.some((section) => section !== 'pharmacyOwners')
  )
    invalidOwnerActivityScope(path);

  return result;
}

//===================================================================

function matchesOwnerActivityScope(
  item: AdminAuditListItem,
  id: string
): boolean {
  return (
    item.section === 'pharmacyOwners' &&
    item.scopeEntityType === 'pharmacyOwner' &&
    item.scopeEntityId === id.toLowerCase() &&
    item.action.startsWith('pharmacyOwner.') &&
    (item.entityType !== 'pharmacyOwner' || item.entityId === id.toLowerCase())
  );
}

//===================================================================

function invalidOwnerActivityScope(path: string): never {
  throw new ApiError('Unexpected activity scope.', {
    transportCode: 'INVALID_RESPONSE',
    method: 'GET',
    url: path,
  });
}

//===================================================================

export async function getAdminPharmacyOwnerActivityActors(
  rawOwnerId: string,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminAuditActorsResponse> {
  const path = ADMIN_API_ROUTES.pharmacyOwners.activityActors(
    ownerId(rawOwnerId)
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal, cache: 'no-store' }),

    parseAdminAuditActorsResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminPharmacyOwnerActivityDetails(
  rawOwnerId: string,
  rawAuditLogId: string,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminAuditDetailsResponse> {
  const id = ownerId(rawOwnerId);
  const auditLogId = nestedId(rawAuditLogId, 'audit log id');
  const path = ADMIN_API_ROUTES.pharmacyOwners.activityDetail(id, auditLogId);

  const result = parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal, cache: 'no-store' }),

    parseAdminAuditDetailsResponse,
    { url: path, method: 'GET' }
  );

  if (
    result.auditLog.id !== auditLogId.toLowerCase() ||
    !matchesOwnerActivityScope(result.auditLog, id)
  )
    invalidOwnerActivityScope(path);

  return result;
}

//===================================================================

export async function getAdminPharmacyOwnerSalesStatistics(
  rawOwnerId: string,
  params: OrderSalesStatisticsQueryParams,
  options?: Readonly<{ signal?: AbortSignal }>
) {
  const path = appendQueryParams(
    ADMIN_API_ROUTES.pharmacyOwners.salesStatistics(ownerId(rawOwnerId)),
    params
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    normalizeOrderSalesStatistics,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminPharmacyOwnerSessions(
  rawOwnerId: string,
  options?: Readonly<{ signal?: AbortSignal }>
) {
  const path = ADMIN_API_ROUTES.pharmacyOwners.sessions(ownerId(rawOwnerId));

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseActiveSessionsResponse,
    { url: path, method: 'GET' }
  );
}
