import 'client-only';

import { parseApiResponseData } from '@e-pharmacy/api-client/response';
import { appendQueryParams } from '@e-pharmacy/api-client/transport';
import { localApiRequest } from '@e-pharmacy/next-api/browser';

import {
  parseAdminAuditActorsResponse,
  parseAdminAuditDetailsResponse,
  parseAdminAuditListResponse,
  type AdminAuditQueryParams,
} from '@e-pharmacy/validation/audit';

import { pharmacyApiRoutes } from '@/lib/api/routes/pharmacy-api-routes';

import {
  sanitizeBrowserReadRequestOptions,
  type BrowserReadRequestOptions,
} from './request-options';

//===================================================================

export type OwnerActivityScope = Readonly<{
  pharmacyId?: string;
  productRequestId?: string;
  orderId?: string;
  clientId?: string;
  productId?: string;
}>;

//===================================================================

export type OwnerActivityQuery = OwnerActivityScope &
  Pick<
    AdminAuditQueryParams,
    | 'page'
    | 'perPage'
    | 'dateFrom'
    | 'dateTo'
    | 'action'
    | 'changeType'
    | 'section'
    | 'actorUserId'
    | 'actorType'
    | 'requestId'
  >;

//===================================================================

export async function getOwnerAuditLogs(
  params: OwnerActivityQuery,
  options?: BrowserReadRequestOptions
) {
  const path = appendQueryParams(
    pharmacyApiRoutes.pharmacyOwners.myActivity,
    params
  );

  return parseApiResponseData(
    await localApiRequest(path, sanitizeBrowserReadRequestOptions(options)),
    parseAdminAuditListResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getOwnerAuditActors(
  scope: OwnerActivityScope,
  options?: BrowserReadRequestOptions
) {
  const path = appendQueryParams(
    pharmacyApiRoutes.pharmacyOwners.myActivityActors,
    scope
  );

  return parseApiResponseData(
    await localApiRequest(path, sanitizeBrowserReadRequestOptions(options)),
    parseAdminAuditActorsResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getOwnerAuditDetails(
  id: string,
  scope: OwnerActivityScope,
  options?: BrowserReadRequestOptions
) {
  const path = appendQueryParams(
    pharmacyApiRoutes.pharmacyOwners.myActivityDetails(id),
    scope
  );

  return parseApiResponseData(
    await localApiRequest(path, sanitizeBrowserReadRequestOptions(options)),
    (value) => parseAdminAuditDetailsResponse({ auditLog: value }),
    { url: path, method: 'GET' }
  );
}
