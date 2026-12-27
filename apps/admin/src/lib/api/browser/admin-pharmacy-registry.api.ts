import 'client-only';

import {
  parseApiResponseData,
  parseAdminPharmacyListResponse,
  parseAdminPharmacyStatistics,
  parseAdminPharmacyOptionsResponse,
  parseAdminPharmacyRegistryOwnerOptionsResponse,
} from '@e-pharmacy/api-client/response';

import { appendQueryParams } from '@e-pharmacy/api-client/transport';
import { localApiRequest } from '@e-pharmacy/next-api/browser';

import type {
  AdminPharmacyListResponse,
  AdminPharmacyStatistics,
  AdminPharmacyOptionsResponse,
  AdminPharmacyRegistryOwnerOptionsResponse,
} from '@e-pharmacy/types/admin';

import type { AdminPharmacyStatus } from '@/lib/pharmacies/admin-pharmacy';
import type { AdminPharmacyRating } from '@/lib/pharmacies/admin-pharmacy';

import { adminApiRoutes } from '@/lib/api/routes/admin-api-routes';

//===================================================================

export type AdminPharmacyRegistryQueryParams = Readonly<{
  pharmacyId?: string;
  ownerId?: string;
  pharmacySearch?: string;
  ownerSearch?: string;
  status?: AdminPharmacyStatus;
  createdFrom?: string;
  createdTo?: string;
  rating?: AdminPharmacyRating;
  sort?: 'created_desc' | 'created_asc';
  page?: number;
  perPage?: 20 | 50 | 100;
}>;

export type AdminPharmacyRegistryOptionsQueryParams = Readonly<{
  page?: number;
  search?: string;
  ownerId?: string;
  pharmacyId?: string;
  limit?: number;
}>;

//===================================================================

export async function getAdminPharmacies(
  params: AdminPharmacyRegistryQueryParams = {},
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyListResponse> {
  const path = appendQueryParams(adminApiRoutes.pharmacyRegistry.list, params);

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal, timeoutMs: 35_000 }),

    parseAdminPharmacyListResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminPharmacySummary(
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyStatistics> {
  const path = adminApiRoutes.pharmacyRegistry.summary;

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyStatistics,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminPharmacyOptions(
  params: AdminPharmacyRegistryOptionsQueryParams = {},
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyOptionsResponse> {
  const path = appendQueryParams(
    adminApiRoutes.pharmacyRegistry.options,
    params
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyOptionsResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export async function getAdminPharmacyRegistryOwnerOptions(
  params: AdminPharmacyRegistryOptionsQueryParams = {},
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<AdminPharmacyRegistryOwnerOptionsResponse> {
  const path = appendQueryParams(
    adminApiRoutes.pharmacyRegistry.ownerOptions,
    params
  );

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyRegistryOwnerOptionsResponse,
    { url: path, method: 'GET' }
  );
}

//===================================================================

/** A small, private location snapshot for the registry filters. */
export async function getAdminPharmacyLocationRows(
  options?: Readonly<{ signal?: AbortSignal }>
): Promise<
  readonly {
    location: Readonly<{ region?: string; settlement?: string }>;
  }[]
> {
  const path = adminApiRoutes.pharmacyRegistry.locations;

  return parseApiResponseData(
    await localApiRequest(path, { signal: options?.signal }),

    parseAdminPharmacyLocationRows,
    { url: path, method: 'GET' }
  );
}

//===================================================================

export function parseAdminPharmacyLocationRows(data: unknown) {
  if (!data || typeof data !== 'object' || !('items' in data)) {
    throw new TypeError('Invalid pharmacy locations response.');
  }

  const items = (data as { items?: unknown }).items;

  if (!Array.isArray(items)) throw new TypeError('Invalid pharmacy locations.');

  return items.map((item: unknown) => {
    if (!item || typeof item !== 'object')
      throw new TypeError('Invalid pharmacy location row.');

    const location = (item as { location?: unknown }).location;

    if (!location || typeof location !== 'object')
      throw new TypeError('Invalid pharmacy location.');

    const { region, settlement } = location as Record<string, unknown>;

    if (
      (region !== undefined && typeof region !== 'string') ||
      (settlement !== undefined && typeof settlement !== 'string')
    )
      throw new TypeError('Invalid pharmacy location values.');

    return {
      location: {
        ...(typeof region === 'string' ? { region } : {}),
        ...(typeof settlement === 'string' ? { settlement } : {}),
      },
    };
  });
}
