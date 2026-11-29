import 'client-only';

import { parseApiResponseData } from '@e-pharmacy/api-client/response';
import { appendQueryParams } from '@e-pharmacy/api-client/transport';
import { localApiRequest } from '@e-pharmacy/next-api/browser';

import type {
  CreatePositionPayload,
  PositionListResponse,
  UpdatePositionPayload,
} from '@e-pharmacy/types/reference-data';

import {
  parsePositionListResponse,
  parsePositionMutationResponse,
  type PositionMutationResponse,
  type SettingsDictionaryListQuery,
} from '@e-pharmacy/validation/reference-data';

import { pharmacyApiRoutes as PHARMACY_API_ROUTES } from '@/lib/api/routes/pharmacy-api-routes';

//===================================================================

export async function getOwnerPositions(
  params: SettingsDictionaryListQuery = {},
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<PositionListResponse> {
  const path = appendQueryParams(
    PHARMACY_API_ROUTES.pharmacyOwners.myPositions,
    params
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),
    parsePositionListResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function createOwnerPosition(
  payload: CreatePositionPayload,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<PositionMutationResponse> {
  const path = PHARMACY_API_ROUTES.pharmacyOwners.myPositions;

  return parseApiResponseData(
    await localApiRequest(path, {
      method: 'POST',
      body: payload,
      signal: options?.signal,
    }),

    parsePositionMutationResponse,
    { url: path, method: 'POST' }
  );
}

//===================================================================

export async function updateOwnerPosition(
  positionId: string,
  payload: UpdatePositionPayload,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<PositionMutationResponse> {
  const path = PHARMACY_API_ROUTES.pharmacyOwners.myPosition(positionId);

  return parseApiResponseData(
    await localApiRequest(path, {
      method: 'PATCH',
      body: payload,
      signal: options?.signal,
    }),

    parsePositionMutationResponse,
    { url: path, method: 'PATCH' }
  );
}

//===================================================================

export async function deleteOwnerPosition(
  positionId: string,
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<void> {
  const path = PHARMACY_API_ROUTES.pharmacyOwners.myPosition(positionId);

  await localApiRequest(path, {
    method: 'DELETE',
    responseType: 'no-content',
    signal: options?.signal,
  });
}
