import 'client-only';

import { parseApiResponseData } from '@e-pharmacy/api-client/response';
import { ApiError, appendQueryParams } from '@e-pharmacy/api-client/transport';
import { localApiRequest } from '@e-pharmacy/next-api/browser';

import {
  isPrivateOrderAuditAction,
  parseAdminAuditActorsResponse,
  parseAdminAuditDetailsResponse,
  parseAdminAuditListResponse,
  type AdminAuditActorsResponse,
  type AdminAuditDetailsResponse,
  type AdminAuditListResponse,
  type AdminAuditListItem,
  type AdminAuditQueryParams,
} from '@e-pharmacy/validation/audit';

import { parseAdminPharmacyOwnerOptionsResponse } from '@/lib/pharmacy-owners/admin-pharmacy-owner';

import { adminApiRoutes as ADMIN_API_ROUTES } from '@/lib/api/routes/admin-api-routes';

//===================================================================

function matchesOrderScope(item: AdminAuditListItem, orderId: string): boolean {
  return (
    item.section === 'orders' &&
    item.entityType === 'order' &&
    item.entityId === orderId.toLowerCase()
  );
}

//===================================================================

function invalidScopeResponse(path: string): never {
  throw new ApiError('Unexpected activity scope.', {
    transportCode: 'INVALID_RESPONSE',
    method: 'GET',
    url: path,
  });
}

//===================================================================

export async function getAdminAuditLogs(
  params: AdminAuditQueryParams = {},
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminAuditListResponse> {
  const path = appendQueryParams(ADMIN_API_ROUTES.audit.list, params);

  const result = parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal, cache: 'no-store' }),

    parseAdminAuditListResponse,
    { url: path, method: 'GET' }
  );

  if (
    result.items.some((item) => isPrivateOrderAuditAction(item.action)) ||
    result.availableActions?.some(isPrivateOrderAuditAction) ||
    (params.orderId &&
      result.items.some((item) => !matchesOrderScope(item, params.orderId!)))
  )
    return invalidScopeResponse(path);

  return result;
}

//===================================================================

export async function getAdminAuditActors(
  options?: Readonly<{
    signal?: AbortSignal;
    scopeOwnerId?: string;
    ownerUserId?: string;
    orderId?: string;
  }>
): Promise<AdminAuditActorsResponse> {
  const path = appendQueryParams(ADMIN_API_ROUTES.audit.actors, {
    scopeOwnerId: options?.scopeOwnerId,
    ownerUserId: options?.ownerUserId,
    orderId: options?.orderId,
  });

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal, cache: 'no-store' }),

    parseAdminAuditActorsResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminAuditLogDetails(
  auditLogId: string,

  options?: Readonly<{
    signal?: AbortSignal;
    orderId?: string;
    scopeOwnerId?: string;
  }>
): Promise<AdminAuditDetailsResponse> {
  const path = appendQueryParams(ADMIN_API_ROUTES.audit.details(auditLogId), {
    orderId: options?.orderId,
    scopeOwnerId: options?.scopeOwnerId,
  });

  const result = parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal, cache: 'no-store' }),

    parseAdminAuditDetailsResponse,
    { url: path, method: 'GET' }
  );

  if (
    isPrivateOrderAuditAction(result.auditLog.action) ||
    (options?.orderId &&
      (result.auditLog.id !== auditLogId ||
        !matchesOrderScope(result.auditLog, options.orderId)))
  )
    return invalidScopeResponse(path);

  return result;
}

//===================================================================

export async function getAdminAuditOwnerOptions(
  params: Readonly<{
    actorUserId?: string;
    search?: string;
    page?: number;
    limit?: number;
  }>,

  options?: Readonly<{ signal?: AbortSignal }>
) {
  const path = appendQueryParams(ADMIN_API_ROUTES.audit.actors, {
    ...params,
    ownerOptions: 'true',
  });

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyOwnerOptionsResponse,
    { url: path, method: 'GET' }
  );
}
