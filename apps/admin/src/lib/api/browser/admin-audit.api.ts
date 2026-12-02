import 'client-only';

import { parseApiResponseData } from '@e-pharmacy/api-client/response';
import { appendQueryParams } from '@e-pharmacy/api-client/transport';
import { localApiRequest } from '@e-pharmacy/next-api/browser';

import {
  parseAdminAuditActorsResponse,
  parseAdminAuditDetailsResponse,
  parseAdminAuditListResponse,
  type AdminAuditActorsResponse,
  type AdminAuditDetailsResponse,
  type AdminAuditListResponse,
  type AdminAuditQueryParams,
} from '@e-pharmacy/validation/audit';

import { parseAdminPharmacyOwnerOptionsResponse } from '@/lib/pharmacy-owners/admin-pharmacy-owner';

import { adminApiRoutes as ADMIN_API_ROUTES } from '@/lib/api/routes/admin-api-routes';

//===================================================================

export async function getAdminAuditLogs(
  params: AdminAuditQueryParams = {},
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminAuditListResponse> {
  const path = appendQueryParams(ADMIN_API_ROUTES.audit.list, params);

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),
    parseAdminAuditListResponse,
    { url: path, method: 'GET' }
  );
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
    await localApiRequest(path, { signal: options?.signal }),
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

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),
    parseAdminAuditDetailsResponse,
    { url: path, method: 'GET' }
  );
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
