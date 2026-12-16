import { ApiError } from '@e-pharmacy/api-client/transport';

import {
  normalizePaginatedResponse,
  requirePaginatedResponse,
} from '@e-pharmacy/api-client/response';

import {
  isISODateTimeString,
  isCalendarDateString,
} from '@e-pharmacy/validation/dates';

import { isProductCategorySnapshot } from '@e-pharmacy/validation/products';
import { isValidObjectId } from '@e-pharmacy/validation/url';

import { isRecord } from '@e-pharmacy/utils/guards';
import { getFiniteNumber } from '@e-pharmacy/utils/numbers';
import { getTrimmedString } from '@e-pharmacy/utils/strings';

import type { ApiPaginationResponse } from '@e-pharmacy/types/api';
import type { ClientAccountStatus } from '@e-pharmacy/types/auth';
import type { EntityId } from '@e-pharmacy/types/primitives';
import type { ProductStatus } from '@e-pharmacy/types/products';

import type {
  ProductCategorySlug,
  ProductCategorySnapshot,
} from '@e-pharmacy/types/reference-data';

import { CLIENT_ACCOUNT_STATUSES } from '@e-pharmacy/config/users';

import type { ClientStatisticsCounts } from '@/lib/statistics/config';

//===================================================================

export type ClientStatus = ClientAccountStatus;

//===================================================================

export type PharmacyClientRow = Readonly<{
  id: EntityId;
  pharmacyId?: EntityId;
  pharmacyName?: string;
  photoUrl: string | null;
  firstOrderAt: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  successfulOrdersCount: number;
  successfulOrdersAmount: number;
  productQuantity?: number;
  status: ClientStatus;
  statusReason?: string;
  isDefault: boolean;
}>;

//===================================================================

export type PharmacyClientsQueryParams = Readonly<{
  page?: number;
  perPage?: number;
  scope?: 'owner';
  pharmacyId?: string;
  orderPharmacyId?: string;
  firstOrderFrom?: string;
  firstOrderTo?: string;
  name?: string;
  clientId?: string;
  productId?: string;
  search?: string;
  contact?: string;
  email?: string;
  phone?: string;
  address?: string;
  status?: ClientStatus;
  successfulOrders?: import('./client-filter-contracts').ClientSuccessfulOrdersFilter;
}>;

//===================================================================

export type PharmacyClientsResponse = Readonly<
  ApiPaginationResponse<PharmacyClientRow> & {
    earliestCreatedAt: string | null;
    availableClientAddedDates?: readonly string[];
    statistics: ClientStatisticsCounts;
  }
>;

//===================================================================

export type PharmacyClientPurchasedProduct = Readonly<{
  id: string;
  firstOrderDate: string;
  productId: EntityId;
  photoUrl: string | null;
  article: string;
  name: string;
  category?: ProductCategorySnapshot;
  quantity: number;
  totalAmount: number;
  ordersCount: number;
  currentProductExists: boolean;
  currentStatus: ProductStatus | null;
  hasUnpublishedChanges?: boolean;
}>;

//===================================================================

export type PharmacyClientProductsQueryParams = Readonly<{
  page?: number;
  perPage?: number;
  dateFrom?: string;
  dateTo?: string;
  article?: string;
  name?: string;
  keyword?: string;
  productId?: string;
  scope?: 'owner';
  pharmacyId?: string;
  category?: ProductCategorySlug;
  status?: ProductStatus;
}>;

//===================================================================

export type PharmacyClientProductsResponse = Readonly<
  ApiPaginationResponse<PharmacyClientPurchasedProduct> & {
    earliestCreatedAt: string | null;
    availableFirstOrderDates: readonly string[];
  }
>;

//===================================================================

function invalidClientContract(message: string, payload: unknown): never {
  throw new ApiError(message, {
    transportCode: 'INVALID_RESPONSE',
    payload,
  });
}

//===================================================================

function isClientStatus(value: unknown): value is ClientStatus {
  return CLIENT_ACCOUNT_STATUSES.includes(value as ClientAccountStatus);
}

//===================================================================

function isProductStatus(value: unknown): value is ProductStatus {
  return value === 'new' || value === 'active' || value === 'blocked';
}

//===================================================================

function requireObjectId(
  value: unknown,
  label: string,
  payload: unknown
): EntityId {
  const id = getTrimmedString(value);

  if (!id || !isValidObjectId(id)) {
    invalidClientContract(`${label} must be a valid entity ID.`, payload);
  }

  return id;
}

//===================================================================

function requireText(value: unknown, label: string, payload: unknown): string {
  const text = getTrimmedString(value);

  if (!text) {
    invalidClientContract(`${label} must be a non-empty string.`, payload);
  }

  return text;
}

//===================================================================

function requireString(
  value: unknown,
  label: string,
  payload: unknown
): string {
  if (typeof value !== 'string') {
    invalidClientContract(`${label} must be a string.`, payload);
  }

  return value.trim();
}

//===================================================================

function requireNullableString(
  value: unknown,
  label: string,
  payload: unknown
): string | null {
  if (value === null) return null;

  if (typeof value !== 'string') {
    invalidClientContract(`${label} must be a string or null.`, payload);
  }

  return value.trim() || null;
}

//===================================================================

function requireNonNegativeNumber(
  value: unknown,
  label: string,
  payload: unknown
): number {
  const number = getFiniteNumber(value);

  if (number === undefined || number < 0) {
    invalidClientContract(
      `${label} must be a finite non-negative number.`,
      payload
    );
  }

  return number;
}

//===================================================================

function requireNonNegativeInteger(
  value: unknown,
  label: string,
  payload: unknown
): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    invalidClientContract(
      `${label} must be a safe non-negative integer.`,
      payload
    );
  }

  return value;
}

//===================================================================

function requirePositiveInteger(
  value: unknown,
  label: string,
  payload: unknown
): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    invalidClientContract(`${label} must be a safe positive integer.`, payload);
  }

  return value;
}

//===================================================================

function parseEarliestCreatedAt(
  payload: unknown,
  label: string
): string | null {
  if (!isRecord(payload)) {
    invalidClientContract(`${label} must be an object.`, payload);
  }

  if (payload.earliestCreatedAt === null) return null;

  if (!isCalendarDateString(payload.earliestCreatedAt)) {
    invalidClientContract(
      `${label}.earliestCreatedAt must be a calendar date or null.`,
      payload
    );
  }

  return payload.earliestCreatedAt;
}

//===================================================================

function parseClientStatistics(
  payload: unknown,
  label: string
): ClientStatisticsCounts {
  if (!isRecord(payload)) {
    invalidClientContract(`${label} must be an object.`, payload);
  }

  const statistics = payload.statistics;

  if (!isRecord(statistics)) {
    invalidClientContract(`${label}.statistics must be an object.`, payload);
  }

  return {
    total: requireNonNegativeInteger(
      statistics.total,
      `${label}.statistics.total`,
      payload
    ),

    repeat: requireNonNegativeInteger(
      statistics.repeat,
      `${label}.statistics.repeat`,
      payload
    ),

    active: requireNonNegativeInteger(
      statistics.active,
      `${label}.statistics.active`,
      payload
    ),

    blocked: requireNonNegativeInteger(
      statistics.blocked,
      `${label}.statistics.blocked`,
      payload
    ),
  };
}

//===================================================================

export function normalizePharmacyClient(rawClient: unknown): PharmacyClientRow {
  if (!isRecord(rawClient)) {
    invalidClientContract('pharmacy client must be an object.', rawClient);
  }

  const id = requireObjectId(rawClient.id, 'pharmacy client.id', rawClient);
  const firstOrderAt = rawClient.firstOrderAt;
  const status = rawClient.status;

  if (!isISODateTimeString(firstOrderAt)) {
    invalidClientContract(
      'pharmacy client.firstOrderAt must be a canonical ISO datetime.',
      rawClient
    );
  }

  if (!isClientStatus(status)) {
    invalidClientContract('pharmacy client.status is invalid.', rawClient);
  }

  if (typeof rawClient.isDefault !== 'boolean') {
    invalidClientContract(
      'pharmacy client.isDefault must be boolean.',
      rawClient
    );
  }

  if (rawClient.isDefault && status !== 'active') {
    invalidClientContract(
      'default pharmacy client must have active status.',
      rawClient
    );
  }

  const statusReason =
    rawClient.statusReason === undefined
      ? undefined
      : requireText(
          rawClient.statusReason,
          'pharmacy client.statusReason',
          rawClient
        );

  const pharmacyId =
    rawClient.pharmacyId === undefined
      ? undefined
      : requireObjectId(
          rawClient.pharmacyId,
          'pharmacy client.pharmacyId',
          rawClient
        );

  const pharmacyName =
    rawClient.pharmacyName === undefined
      ? undefined
      : requireText(
          rawClient.pharmacyName,
          'pharmacy client.pharmacyName',
          rawClient
        );

  if (Boolean(pharmacyId) !== Boolean(pharmacyName)) {
    invalidClientContract(
      'pharmacy metadata must have both ID and name.',
      rawClient
    );
  }

  return {
    id,
    ...(pharmacyId && pharmacyName ? { pharmacyId, pharmacyName } : {}),

    photoUrl: requireNullableString(
      rawClient.photoUrl,
      'pharmacy client.photoUrl',
      rawClient
    ),

    firstOrderAt,
    name: requireText(rawClient.name, 'pharmacy client.name', rawClient),
    email: requireString(rawClient.email, 'pharmacy client.email', rawClient),
    phone: requireString(rawClient.phone, 'pharmacy client.phone', rawClient),

    address: requireString(
      rawClient.address,
      'pharmacy client.address',
      rawClient
    ),

    successfulOrdersCount: requireNonNegativeInteger(
      rawClient.successfulOrdersCount,
      'pharmacy client.successfulOrdersCount',
      rawClient
    ),

    successfulOrdersAmount: requireNonNegativeNumber(
      rawClient.successfulOrdersAmount,
      'pharmacy client.successfulOrdersAmount',
      rawClient
    ),

    ...(rawClient.productQuantity === undefined
      ? {}
      : {
          productQuantity: requireNonNegativeInteger(
            rawClient.productQuantity,
            'pharmacy client.productQuantity',
            rawClient
          ),
        }),

    status,

    ...(statusReason ? { statusReason } : {}),

    isDefault: rawClient.isDefault,
  };
}

//===================================================================

function parseAvailableClientAddedDates(
  payload: unknown
): string[] | undefined {
  if (!isRecord(payload) || payload.availableClientAddedDates === undefined) {
    return undefined;
  }

  if (
    !Array.isArray(payload.availableClientAddedDates) ||
    !payload.availableClientAddedDates.every(isCalendarDateString)
  ) {
    invalidClientContract(
      'pharmacy clients response.availableClientAddedDates must contain calendar dates.',
      payload
    );
  }

  return [...new Set<string>(payload.availableClientAddedDates)].sort();
}

//===================================================================

export function normalizePharmacyClientsResponse(
  payload: unknown
): PharmacyClientsResponse {
  const response = requirePaginatedResponse(
    normalizePaginatedResponse(payload, {
      legacyItemKeys: ['clients'],
      normalizeItem: normalizePharmacyClient,
    }),
    { label: 'pharmacy clients response' }
  );

  const availableClientAddedDates = parseAvailableClientAddedDates(payload);

  return {
    ...response,

    earliestCreatedAt: parseEarliestCreatedAt(
      payload,
      'pharmacy clients response'
    ),

    statistics: parseClientStatistics(payload, 'pharmacy clients response'),

    ...(availableClientAddedDates !== undefined
      ? { availableClientAddedDates }
      : {}),
  };
}

//===================================================================

function normalizePharmacyClientPurchasedProduct(
  payload: unknown
): PharmacyClientPurchasedProduct {
  if (!isRecord(payload)) {
    invalidClientContract(
      'pharmacy client purchased product must be an object.',
      payload
    );
  }

  const firstOrderDate = payload.firstOrderDate;
  const category = payload.category;
  const currentStatus = payload.currentStatus;

  if (!isISODateTimeString(firstOrderDate)) {
    invalidClientContract(
      'pharmacy client purchased product.firstOrderDate must be a canonical ISO datetime.',
      payload
    );
  }

  if (category !== undefined && !isProductCategorySnapshot(category)) {
    invalidClientContract(
      'pharmacy client purchased product.category is invalid.',
      payload
    );
  }

  if (currentStatus !== null && !isProductStatus(currentStatus)) {
    invalidClientContract(
      'pharmacy client purchased product.currentStatus is invalid.',
      payload
    );
  }

  if (
    payload.hasUnpublishedChanges !== undefined &&
    typeof payload.hasUnpublishedChanges !== 'boolean'
  ) {
    invalidClientContract(
      'pharmacy client purchased product.hasUnpublishedChanges must be boolean.',
      payload
    );
  }

  if (typeof payload.currentProductExists !== 'boolean') {
    invalidClientContract(
      'pharmacy client purchased product.currentProductExists must be boolean.',
      payload
    );
  }

  if (payload.currentProductExists !== (currentStatus !== null)) {
    invalidClientContract(
      'pharmacy client purchased product current metadata is inconsistent.',
      payload
    );
  }

  return {
    id: requireText(
      payload.id,
      'pharmacy client purchased product.id',
      payload
    ),

    firstOrderDate,

    productId: requireObjectId(
      payload.productId,
      'pharmacy client purchased product.productId',
      payload
    ),

    photoUrl: requireNullableString(
      payload.photoUrl,
      'pharmacy client purchased product.photoUrl',
      payload
    ),

    article: requireText(
      payload.article,
      'pharmacy client purchased product.article',
      payload
    ),

    name: requireText(
      payload.name,
      'pharmacy client purchased product.name',
      payload
    ),

    category,

    quantity: requirePositiveInteger(
      payload.quantity,
      'pharmacy client purchased product.quantity',
      payload
    ),

    totalAmount: requireNonNegativeNumber(
      payload.totalAmount,
      'pharmacy client purchased product.totalAmount',
      payload
    ),

    ordersCount: requirePositiveInteger(
      payload.ordersCount,
      'pharmacy client purchased product.ordersCount',
      payload
    ),

    currentProductExists: payload.currentProductExists,
    currentStatus,

    ...(payload.hasUnpublishedChanges === undefined
      ? {}
      : { hasUnpublishedChanges: payload.hasUnpublishedChanges === true }),
  };
}

//===================================================================

function parseAvailableFirstOrderDates(payload: unknown): string[] {
  if (!isRecord(payload) || !Array.isArray(payload.availableFirstOrderDates)) {
    invalidClientContract(
      'pharmacy client products response.availableFirstOrderDates must be an array.',
      payload
    );
  }

  const dates: string[] = payload.availableFirstOrderDates;

  if (!dates.every((date) => isCalendarDateString(date))) {
    invalidClientContract(
      'pharmacy client products response.availableFirstOrderDates must contain calendar dates.',
      payload
    );
  }

  return [...new Set(dates)].sort();
}

//===================================================================

export function normalizePharmacyClientProductsResponse(
  payload: unknown
): PharmacyClientProductsResponse {
  const response = requirePaginatedResponse(
    normalizePaginatedResponse(payload, {
      legacyItemKeys: ['products'],
      normalizeItem: normalizePharmacyClientPurchasedProduct,
    }),

    { label: 'pharmacy client products response' }
  );

  return {
    ...response,

    earliestCreatedAt: parseEarliestCreatedAt(
      payload,
      'pharmacy client products response'
    ),

    availableFirstOrderDates: parseAvailableFirstOrderDates(payload),
  };
}
