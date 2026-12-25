import type {
  FavoriteIdsResponse,
  FavoriteMutationResponse,
} from '@e-pharmacy/types/api';

import type {
  ActiveSession,
  ActiveSessionsResponse,
} from '@e-pharmacy/types/auth';

import type {
  Cart,
  CartIssue,
  CartItem,
  CartResponse,
} from '@e-pharmacy/types/cart';

import type {
  CheckoutOrderResponse,
  ClientOrder,
  ClientOrderDetailsResponse,
  ClientOrdersResponse,
  OrderManagerCommentsResponse,
} from '@e-pharmacy/types/orders';

import type {
  PharmaciesResponse,
  CurrentPharmacySummary,
  CurrentPharmacySummaryResponse,
  PharmacyCardSummary,
  PharmacyCheckoutDetails,
  PharmacyCheckoutDetailsResponse,
  PharmacyDetailsResponse,
  PharmacyFilterOptionsResponse,
  PharmacyOption,
  PharmacyOptionsResponse,
  MyPharmacyProfile,
  PharmacyProfile,
  PharmacyLocationDraft,
  PharmacyProfileResponse,
  PharmacyProfileDocumentUploadResponse,
  PharmacyProfileVerificationDocument,
  PharmacyRegistrationDocumentUploadResponse,
  PharmacyRegistrationUploadSessionResponse,
  PharmacyVerificationDocument,
  PublicPharmacy,
  SendPharmacyForVerificationResponse,
} from '@e-pharmacy/types/pharmacies';

import type { ProductCategoryReference } from '@e-pharmacy/types/reference-data';

import type {
  PharmacyProductMutationResponse,
  ProductCardSummary,
  ProductDetails,
  ProductDetailsResponse,
  ProductFilterOptionsResponse,
  ProductStockMovement,
  ProductStockMovementsResponse,
  ProductsResponse,
  ProductsWithOffersResponse,
} from '@e-pharmacy/types/products';

import type {
  Review,
  ReviewMutationResponse,
  ReviewsResponse,
} from '@e-pharmacy/types/reviews';

import { ApiError } from '../transport/api-error';

import type { ApiResponseContext } from './api-envelope';
import { readOrderCalendar } from './order-calendar';

import {
  normalizePaginatedResponse,
  requirePaginatedResponse,
} from './pagination';

//===================================================================

// Kept backend/config-aligned by check-config-contracts.mjs; api-client must not depend on config.
const CART_ITEM_MAX_QUANTITY = 99;

//===================================================================

type UnknownRecord = Record<string, unknown>;
type FieldKind = 'string' | 'number' | 'boolean' | 'array' | 'record';

//===================================================================

function invalidDto(
  message: string,
  value: unknown,
  context: ApiResponseContext = {}
): ApiError {
  return new ApiError(message, {
    transportCode: 'INVALID_RESPONSE',
    payload: value,
    ...context,
  });
}

//===================================================================

function isRecord(value: unknown): value is UnknownRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
}

//===================================================================

function requireRecord(
  value: unknown,
  label: string,
  context?: ApiResponseContext
): UnknownRecord {
  if (!isRecord(value)) {
    throw invalidDto(`${label} must be an object.`, value, context);
  }

  return value;
}

//===================================================================

function hasKind(value: unknown, kind: FieldKind): boolean {
  if (kind === 'array') return Array.isArray(value);
  if (kind === 'record') return isRecord(value);

  return typeof value === kind && (kind !== 'number' || Number.isFinite(value));
}

//===================================================================

function requireFields(
  record: UnknownRecord,
  label: string,
  fields: Readonly<Record<string, FieldKind>>,
  context?: ApiResponseContext
): void {
  for (const [key, kind] of Object.entries(fields)) {
    if (!hasKind(record[key], kind)) {
      throw invalidDto(`${label}.${key} must be ${kind}.`, record, context);
    }
  }
}

//===================================================================

function requireOptionalFields(
  record: UnknownRecord,
  label: string,
  fields: Readonly<Record<string, FieldKind>>,
  context?: ApiResponseContext
): void {
  for (const [key, kind] of Object.entries(fields)) {
    if (record[key] !== undefined && !hasKind(record[key], kind)) {
      throw invalidDto(
        `${label}.${key} must be ${kind} when present.`,
        record,
        context
      );
    }
  }
}

//===================================================================

function requireNullableString(
  record: UnknownRecord,
  key: string,
  label: string,
  context?: ApiResponseContext
): string | null {
  const value = record[key];

  if (value !== null && typeof value !== 'string') {
    throw invalidDto(
      `${label}.${key} must be a string or null.`,
      record,
      context
    );
  }

  return value;
}

//===================================================================

function rejectFields(
  record: UnknownRecord,
  keys: readonly string[],
  label: string,
  context?: ApiResponseContext
): void {
  const forbiddenKey = keys.find((key) => record[key] !== undefined);

  if (forbiddenKey) {
    throw invalidDto(
      `${label}.${forbiddenKey} is not allowed in this response.`,
      record,
      context
    );
  }
}

//===================================================================

function requireNullableNonNegativeNumber(
  record: UnknownRecord,
  key: string,
  label: string,
  context?: ApiResponseContext
): number | null {
  const value = record[key];

  if (value === null) return null;

  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw invalidDto(
      `${label}.${key} must be a non-negative number or null.`,
      record,
      context
    );
  }

  return value;
}

//===================================================================

function parseArray<TItem>(
  value: unknown,
  label: string,
  parser: (item: unknown, context?: ApiResponseContext) => TItem,
  context?: ApiResponseContext
): readonly TItem[] {
  if (!Array.isArray(value)) {
    throw invalidDto(`${label} must be an array.`, value, context);
  }

  return value.map((item, index) =>
    parser(item, {
      ...context,
      method: context?.method,
      url: context?.url ? `${context.url}#${label}[${index}]` : undefined,
    })
  );
}

//===================================================================

function checked<TValue>(value: unknown): TValue {
  return value as TValue;
}

//===================================================================

function requireSafeNonNegativeInteger(
  record: UnknownRecord,
  key: string,
  label: string,
  context?: ApiResponseContext
): number {
  const value = record[key];

  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw invalidDto(
      `${label}.${key} must be a safe non-negative integer.`,
      record,
      context
    );
  }

  return value;
}

//===================================================================

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const PRODUCT_CATEGORY_SLUG_PATTERN = /^[a-z]+(?:_[a-z]+)*$/;

//===================================================================

const CART_ISSUE_REASONS = new Set([
  'expired',
  'offer_unavailable',
  'product_unavailable',
  'pharmacy_unavailable',
]);

const PHARMACY_STATUSES = new Set([
  'new',
  'on_verification',
  'on_moderation',
  'on_reactivation',
  'active',
  'blocked',
]);

//===================================================================

const USER_ROLES = new Set(['client', 'pharmacy', 'admin']);
const PHARMACY_MEMBERSHIP_ROLES = new Set(['owner', 'manager']);

//===================================================================

// Mirrors the shared pharmacy verification-document contract. The config parity
// checks protect the source-of-truth value without coupling api-client to config.
const PHARMACY_DOCUMENT_MAX_SIZE_BYTES = 10 * 1024 * 1024;

//===================================================================

const PHARMACY_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

//===================================================================

const SHA256_PATTERN = /^[a-f\d]{64}$/i;
const PROFILE_PHARMACY_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 '’&().,/\-]*$/;
const PROFILE_ADDRESS_PATTERN = /^[A-Za-z0-9 .,'’/#&()\-]+$/;
const PROFILE_SEARCH_TEXT_PATTERN = /^[\p{L}\p{N} .,'’/#&()\-]*$/u;

// Must mirror packages/validation/src/shared/patterns.ts TEXT_EDITOR_PATTERN.
// Markdown links, emphasis, URL characters and escaped table separators are valid persisted content.
const PROFILE_TEXT_EDITOR_PATTERN =
  /^[A-Za-z0-9\s.,!?;:'"“”()\-–—/#%+*\[\]_:?&=@~|\\\n\r]+$/;

const PROFILE_BANK_TEXT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 '’&().,/\-]*$/;
const PROFILE_PAYMENT_PURPOSE_PATTERN = /^[A-Za-z0-9\s.,!?;:'"“”()\-–—/#%+*]+$/;

const PROFILE_EMAIL_PATTERN =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

const PROFILE_PHONE_PATTERN = /^\+380\d{9}$/;
const PROFILE_TAX_ID_PATTERN = /^\d{8,10}$/;
const PROFILE_IBAN_PATTERN = /^UA\d{27}$/;

const PROFILE_WORKING_HOURS_PATTERN =
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun):\s*(?:Closed|(?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d)(?:;\s*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun):\s*(?:Closed|(?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d))*$/;

const PROFILE_PICTURE_DATA_URL_PATTERN =
  /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

//===================================================================

function requireObjectId(
  record: UnknownRecord,
  key: string,
  label: string,
  context?: ApiResponseContext
): string {
  const value = record[key];

  if (typeof value !== 'string' || !OBJECT_ID_PATTERN.test(value)) {
    throw invalidDto(
      `${label}.${key} must be a Mongo ObjectId string.`,
      record,
      context
    );
  }

  return value;
}

//===================================================================

export function parseProductCategoryReference(
  value: unknown,
  context?: ApiResponseContext
): ProductCategoryReference {
  const record = requireRecord(value, 'product category', context);

  requireFields(
    record,
    'product category',
    { id: 'string', name: 'string', slug: 'string' },
    context
  );

  requireObjectId(record, 'id', 'product category', context);

  if (!String(record.name).trim()) {
    throw invalidDto(
      'product category.name must be a non-empty string.',
      record,
      context
    );
  }

  if (!PRODUCT_CATEGORY_SLUG_PATTERN.test(String(record.slug))) {
    throw invalidDto(
      'product category.slug must be a canonical product category slug.',
      record,
      context
    );
  }

  requireOptionalFields(
    record,
    'product category',
    { color: 'string', icon: 'string' },
    context
  );

  return checked<ProductCategoryReference>(record);
}

//===================================================================

export function parseProductCategoryReferencesResponse(
  value: unknown,
  context?: ApiResponseContext
): readonly ProductCategoryReference[] {
  return parseArray(
    value,
    'product categories',
    parseProductCategoryReference,
    context
  );
}

//===================================================================

function requireCanonicalIsoDateTime(
  record: UnknownRecord,
  key: string,
  label: string,
  context?: ApiResponseContext
): string {
  const value = record[key];

  if (typeof value !== 'string') {
    throw invalidDto(
      `${label}.${key} must be an ISO datetime string.`,
      record,
      context
    );
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime()) || parsed.toISOString() !== value) {
    throw invalidDto(
      `${label}.${key} must be a canonical ISO datetime string.`,
      record,
      context
    );
  }

  return value;
}

//===================================================================

function requireNonNegativeFiniteNumber(
  record: UnknownRecord,
  key: string,
  label: string,
  context?: ApiResponseContext
): number {
  const value = record[key];

  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw invalidDto(
      `${label}.${key} must be a finite non-negative number.`,
      record,
      context
    );
  }

  return value;
}

//===================================================================

function requireSafePositiveInteger(
  record: UnknownRecord,
  key: string,
  label: string,
  context?: ApiResponseContext
): number {
  const value = record[key];

  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > CART_ITEM_MAX_QUANTITY
  ) {
    throw invalidDto(
      `${label}.${key} must be an integer from 1 to ${CART_ITEM_MAX_QUANTITY}.`,
      record,
      context
    );
  }

  return value;
}

//===================================================================

function assertMoneyEqual(
  actual: number,
  expected: number,
  message: string,
  value: unknown,
  context?: ApiResponseContext
): void {
  if (Math.abs(actual - expected) > 1e-9) {
    throw invalidDto(message, value, context);
  }
}

//===================================================================

function parseProductOffer(
  value: unknown,
  context?: ApiResponseContext
): ProductDetails['offers'][number] {
  const record = requireRecord(value, 'product offer', context);

  requireFields(
    record,
    'product offer',
    {
      id: 'string',
      pharmacyId: 'string',
      pharmacyName: 'string',
      pharmacyRating: 'number',
      pharmacyReviewsCount: 'number',
      pharmacyIsFavorite: 'boolean',
      price: 'number',
      availableQuantity: 'number',
      inStock: 'boolean',
      createdAt: 'string',
      updatedAt: 'string',
    },
    context
  );

  requireOptionalFields(
    record,
    'product offer',
    {
      pharmacyLocation: 'record',
      pharmacyPhone: 'string',
      pharmacyEmail: 'string',
      pharmacyImageUrl: 'string',
      totalQuantity: 'number',
      reservedQuantity: 'number',
      hasRelatedOrders: 'boolean',
      hasOperationalHistory: 'boolean',
      lastPriceUpdateReconstructed: 'boolean',
    },
    context
  );

  rejectFields(
    record,
    ['pharmacyCity', 'pharmacyAddress'],
    'product offer',
    context
  );

  const pharmacyLocation =
    record.pharmacyLocation === undefined
      ? undefined
      : parsePharmacyLocationDraft(
          record.pharmacyLocation,
          'product offer pharmacyLocation',
          context
        );

  requireSafeNonNegativeInteger(
    record,
    'pharmacyReviewsCount',
    'product offer',
    context
  );

  const availableQuantity = requireSafeNonNegativeInteger(
    record,
    'availableQuantity',
    'product offer',
    context
  );

  const hasTotalQuantity = record.totalQuantity !== undefined;
  const hasReservedQuantity = record.reservedQuantity !== undefined;

  if (hasTotalQuantity !== hasReservedQuantity) {
    throw invalidDto(
      'product offer management quantities must be provided together.',
      record,
      context
    );
  }

  if (hasTotalQuantity && hasReservedQuantity) {
    const totalQuantity = requireSafeNonNegativeInteger(
      record,
      'totalQuantity',
      'product offer',
      context
    );

    const reservedQuantity = requireSafeNonNegativeInteger(
      record,
      'reservedQuantity',
      'product offer',
      context
    );

    if (availableQuantity > totalQuantity) {
      throw invalidDto(
        'product offer.availableQuantity must not exceed totalQuantity.',
        record,
        context
      );
    }

    if (reservedQuantity > totalQuantity) {
      throw invalidDto(
        'product offer.reservedQuantity must not exceed totalQuantity.',
        record,
        context
      );
    }

    if (availableQuantity + reservedQuantity > totalQuantity) {
      throw invalidDto(
        'product offer available and reserved quantities exceed totalQuantity.',
        record,
        context
      );
    }
  }

  if (record.lastPriceUpdate !== undefined && record.lastPriceUpdate !== null) {
    requireCanonicalIsoDateTime(
      record,
      'lastPriceUpdate',
      'product offer',
      context
    );
  }

  const expectedInStock = availableQuantity > 0;

  if (record.inStock !== expectedInStock) {
    throw invalidDto(
      'product offer.inStock must equal availableQuantity > 0.',
      record,
      context
    );
  }

  return checked<ProductDetails['offers'][number]>({
    ...record,
    ...(pharmacyLocation ? { pharmacyLocation } : {}),
  });
}

//===================================================================

export function parseProductCardSummary(
  value: unknown,
  context?: ApiResponseContext
): ProductCardSummary {
  const record = requireRecord(value, 'product card summary', context);

  requireFields(
    record,
    'product card summary',
    {
      id: 'string',
      name: 'string',
      publicSlugId: 'string',
      article: 'string',
      category: 'record',
      status: 'string',
      price: 'number',
      foundInPharmaciesCount: 'number',
      availableInPharmaciesCount: 'number',
      inStock: 'boolean',
      rating: 'number',
      reviewsCount: 'number',
      isFavorite: 'boolean',
      createdAt: 'string',
      updatedAt: 'string',
    },
    context
  );

  requireOptionalFields(
    record,
    'product card summary',
    {
      imageUrl: 'string',
      manufacturer: 'string',
      availableQuantity: 'number',
      hasUnpublishedChanges: 'boolean',
    },
    context
  );

  if (record.availableQuantity !== undefined) {
    requireSafeNonNegativeInteger(
      record,
      'availableQuantity',
      'product card summary',
      context
    );
  }

  const minPrice = requireNullableNonNegativeNumber(
    record,
    'minPrice',
    'product card summary',
    context
  );

  const maxPrice = requireNullableNonNegativeNumber(
    record,
    'maxPrice',
    'product card summary',
    context
  );

  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    throw invalidDto(
      'product card summary.minPrice must not exceed maxPrice.',
      record,
      context
    );
  }

  requireSafeNonNegativeInteger(
    record,
    'foundInPharmaciesCount',
    'product card summary',
    context
  );

  requireSafeNonNegativeInteger(
    record,
    'availableInPharmaciesCount',
    'product card summary',
    context
  );

  requireSafeNonNegativeInteger(
    record,
    'reviewsCount',
    'product card summary',
    context
  );

  rejectFields(
    record,
    [
      'offers',
      'description',
      'dosage',
      'packageQuantity',
      'pharmacyId',
      'pharmacyName',
    ],
    'product card summary',
    context
  );

  return checked<ProductCardSummary>({
    ...record,
    category: parseProductCategoryReference(record.category, context),
  });
}

//===================================================================

export function parseProductDetails(
  value: unknown,
  context?: ApiResponseContext
): ProductDetails {
  const record = requireRecord(value, 'product', context);

  requireFields(
    record,
    'product',
    {
      id: 'string',
      name: 'string',
      publicSlugId: 'string',
      article: 'string',
      category: 'record',
      status: 'string',
      price: 'number',
      foundInPharmaciesCount: 'number',
      availableInPharmaciesCount: 'number',
      inStock: 'boolean',
      rating: 'number',
      reviewsCount: 'number',
      isFavorite: 'boolean',
      createdAt: 'string',
      updatedAt: 'string',
      offers: 'array',
    },
    context
  );

  requireSafeNonNegativeInteger(
    record,
    'foundInPharmaciesCount',
    'product',
    context
  );

  requireSafeNonNegativeInteger(
    record,
    'availableInPharmaciesCount',
    'product',
    context
  );

  requireSafeNonNegativeInteger(record, 'reviewsCount', 'product', context);

  requireOptionalFields(
    record,
    'product',
    {
      slug: 'string',
      imageUrl: 'string',
      manufacturer: 'string',
      dosage: 'string',
      packageQuantity: 'string',
      brand: 'string',
      series: 'string',
      releaseForm: 'string',
      activeIngredients: 'string',
      activeIngredientCount: 'string',
      description: 'string',
      pharmacyId: 'string',
      pharmacyName: 'string',
      isAddedToOwner: 'boolean',
      ownerAddedAt: 'string',
      hasUnpublishedChanges: 'boolean',
    },
    context
  );

  return checked<ProductDetails>({
    ...record,

    category: parseProductCategoryReference(record.category, context),
    offers: parseArray(record.offers, 'offers', parseProductOffer, context),
  });
}

//===================================================================

export function parseProductsResponse(
  value: unknown,
  context?: ApiResponseContext
): ProductsResponse {
  const record = requireRecord(value, 'products response', context);

  const pagination = requirePaginatedResponse(
    normalizePaginatedResponse(record, {
      normalizeItem: (item) => parseProductCardSummary(item, context),
    }),

    { label: 'products response', ...context }
  );

  const earliestCreatedAt = requireNullableString(
    record,
    'earliestCreatedAt',
    'products response',
    context
  );

  return checked<ProductsResponse>({ ...pagination, earliestCreatedAt });
}

//===================================================================

export function parseProductsWithOffersResponse(
  value: unknown,
  context?: ApiResponseContext
): ProductsWithOffersResponse {
  const record = requireRecord(value, 'products with offers response', context);

  const pagination = requirePaginatedResponse(
    normalizePaginatedResponse(record, {
      normalizeItem: (item) => parseProductDetails(item, context),
    }),

    { label: 'products with offers response', ...context }
  );

  const earliestCreatedAt = requireNullableString(
    record,
    'earliestCreatedAt',
    'products with offers response',
    context
  );

  const calendarDays = record.availableAddedDates;

  if (
    calendarDays !== undefined &&
    (!Array.isArray(calendarDays) ||
      !calendarDays.every(
        (day: unknown) =>
          typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
      ))
  ) {
    throw new TypeError('Invalid products available added dates.');
  }

  return checked<ProductsWithOffersResponse>({
    ...pagination,
    earliestCreatedAt,

    ...(calendarDays
      ? {
          availableAddedDates:
            calendarDays as ProductsWithOffersResponse['availableAddedDates'],
        }
      : {}),
  });
}

//===================================================================

export function parseProductDetailsResponse(
  value: unknown,
  context?: ApiResponseContext
): ProductDetailsResponse {
  const record = requireRecord(value, 'product details response', context);

  return { product: parseProductDetails(record.product, context) };
}

//===================================================================

export function parsePharmacyProductMutationResponse(
  value: unknown,
  context?: ApiResponseContext
): PharmacyProductMutationResponse {
  const record = requireRecord(value, 'product mutation response', context);

  requireFields(
    record,
    'product mutation response',
    { message: 'string' },
    context
  );

  return checked<PharmacyProductMutationResponse>({
    product: parseProductDetails(record.product, context),
    message: record.message,
  });
}

//===================================================================

function parseFilterOption(value: unknown, context?: ApiResponseContext) {
  const record = requireRecord(value, 'filter option', context);

  requireFields(
    record,
    'filter option',
    { value: 'string', label: 'string' },
    context
  );

  return { value: record.value, label: record.label };
}

//===================================================================

function parseProductCategoryFilterOption(
  value: unknown,
  context?: ApiResponseContext
) {
  const option = parseFilterOption(value, context);

  if (
    option.value !== 'all' &&
    !PRODUCT_CATEGORY_SLUG_PATTERN.test(String(option.value))
  ) {
    throw invalidDto(
      'product category filter option.value must be all or a canonical slug.',
      value,
      context
    );
  }

  const record = requireRecord(value, 'category filter option', context);

  requireOptionalFields(
    record,
    'category filter option',
    { icon: 'string' },
    context
  );

  return {
    ...option,
    ...(typeof record.icon === 'string' ? { icon: record.icon } : {}),
  };
}

//===================================================================

export function parseProductFilterOptionsResponse(
  value: unknown,
  context?: ApiResponseContext
): ProductFilterOptionsResponse {
  const record = requireRecord(
    value,
    'product filter options response',
    context
  );

  return checked<ProductFilterOptionsResponse>({
    categories: parseArray(
      record.categories,
      'categories',
      parseProductCategoryFilterOption,
      context
    ),

    availability: parseArray(
      record.availability,
      'availability',
      parseFilterOption,
      context
    ),

    sort: parseArray(record.sort, 'sort', parseFilterOption, context),
  });
}

//===================================================================

function parseProductStockMovement(
  value: unknown,
  context?: ApiResponseContext
): ProductStockMovement {
  const record = requireRecord(value, 'stock movement', context);

  requireFields(
    record,
    'stock movement',
    {
      id: 'string',
      sequence: 'number',
      occurredAt: 'string',
      eventType: 'string',
      source: 'string',
      quantity: 'number',
      stockDelta: 'number',
      reservedDelta: 'number',
      availableDelta: 'number',
      balanceAfter: 'record',
      unitPrice: 'number',
      movementValue: 'number',
      comment: 'string',
    },

    context
  );

  return checked<ProductStockMovement>(record);
}

//===================================================================

export function parseProductStockMovementsResponse(
  value: unknown,
  context?: ApiResponseContext
): ProductStockMovementsResponse {
  const record = requireRecord(value, 'stock movements response', context);

  const pagination = requirePaginatedResponse(
    normalizePaginatedResponse(record, {
      normalizeItem: (item) => {
        try {
          return parseProductStockMovement(item, context);
        } catch {
          return null;
        }
      },
    }),
    { label: 'stock movements response', ...context }
  );

  const stock = requireRecord(record.stock, 'stock balance', context);

  requireFields(
    stock,
    'stock balance',
    {
      stockQuantity: 'number',
      reservedQuantity: 'number',
      availableQuantity: 'number',
    },
    context
  );

  requireOptionalFields(
    stock,
    'stock balance',
    { reservedOrderAmount: 'number' },
    context
  );

  const earliestCreatedAt = requireNullableString(
    record,
    'earliestCreatedAt',
    'stock movements response',
    context
  );

  return checked<ProductStockMovementsResponse>({
    ...pagination,
    stock,
    earliestCreatedAt,
  });
}

//===================================================================

export function parsePharmacyCardSummary(
  value: unknown,
  context?: ApiResponseContext
): PharmacyCardSummary {
  const record = requireRecord(value, 'pharmacy card summary', context);

  requireFields(
    record,
    'pharmacy card summary',
    {
      id: 'string',
      name: 'string',
      publicSlugId: 'string',
      rating: 'number',
      availableProductsCount: 'number',
      reviewsCount: 'number',
      isFavorite: 'boolean',
    },
    context
  );

  requireOptionalFields(
    record,
    'pharmacy card summary',
    {
      location: 'record',
      email: 'string',
      phone: 'string',
      imageUrl: 'string',
    },
    context
  );

  const location =
    record.location === undefined
      ? undefined
      : parsePharmacyLocationDraft(
          record.location,
          'pharmacy card summary location',
          context
        );

  requireSafeNonNegativeInteger(
    record,
    'availableProductsCount',
    'pharmacy card summary',
    context
  );

  requireSafeNonNegativeInteger(
    record,
    'reviewsCount',
    'pharmacy card summary',
    context
  );

  rejectFields(
    record,
    [
      'address',
      'city',
      'workingHours',
      'description',
      'updatedAt',
      'bankTransferAvailable',
      'bankDetails',
    ],
    'pharmacy card summary',
    context
  );

  return checked<PharmacyCardSummary>({
    ...record,
    ...(location ? { location } : {}),
  });
}

//===================================================================

function parsePublicPharmacy(
  value: unknown,
  context?: ApiResponseContext
): PublicPharmacy {
  const record = requireRecord(value, 'pharmacy', context);

  requireFields(
    record,
    'pharmacy',
    {
      id: 'string',
      name: 'string',
      publicSlugId: 'string',
      rating: 'number',
      availableProductsCount: 'number',
      reviewsCount: 'number',
      isFavorite: 'boolean',
      bankTransferAvailable: 'boolean',
      updatedAt: 'string',
    },
    context
  );

  requireOptionalFields(
    record,
    'pharmacy',
    {
      location: 'record',
      phone: 'string',
      email: 'string',
      workingHours: 'string',
      imageUrl: 'string',
      description: 'string',
      shortDescription: 'string',
    },
    context
  );

  const location =
    record.location === undefined
      ? undefined
      : parsePharmacyLocationDraft(
          record.location,
          'pharmacy.location',
          context
        );

  requireSafeNonNegativeInteger(
    record,
    'availableProductsCount',
    'pharmacy',
    context
  );

  requireSafeNonNegativeInteger(record, 'reviewsCount', 'pharmacy', context);
  rejectFields(record, ['address', 'city', 'bankDetails'], 'pharmacy', context);

  return checked<PublicPharmacy>({
    ...record,
    ...(location ? { location } : {}),
  });
}

//===================================================================

export function parsePharmaciesResponse(
  value: unknown,
  context?: ApiResponseContext
): PharmaciesResponse {
  return requirePaginatedResponse(
    normalizePaginatedResponse(value, {
      normalizeItem: (item) => {
        try {
          return parsePharmacyCardSummary(item, context);
        } catch {
          return null;
        }
      },
    }),
    { label: 'pharmacies response', ...context }
  );
}

//===================================================================

function parsePharmacyOption(
  value: unknown,
  context?: ApiResponseContext
): PharmacyOption {
  const record = requireRecord(value, 'pharmacy option', context);

  requireFields(
    record,
    'pharmacy option',
    { id: 'string', name: 'string' },
    context
  );

  requireOptionalFields(
    record,
    'pharmacy option',
    {
      imageUrl: 'string',
      email: 'string',
      phone: 'string',
    },
    context
  );

  return checked<PharmacyOption>({
    id: record.id,
    name: record.name,

    ...(typeof record.imageUrl === 'string'
      ? { imageUrl: record.imageUrl }
      : {}),

    ...(typeof record.email === 'string' ? { email: record.email } : {}),
    ...(typeof record.phone === 'string' ? { phone: record.phone } : {}),

    ...(record.location
      ? {
          location: parsePharmacyLocationDraft(
            record.location,
            'pharmacy option location',
            context
          ),
        }
      : {}),
  });
}

//===================================================================

export function parsePharmacyOptionsResponse(
  value: unknown,
  context?: ApiResponseContext
): PharmacyOptionsResponse {
  const record = requireRecord(value, 'pharmacy options response', context);

  return {
    items: parseArray(record.items, 'items', parsePharmacyOption, context),
  };
}

//===================================================================

function parsePharmacyLocationFilterOption(
  value: unknown,
  context?: ApiResponseContext
): PharmacyFilterOptionsResponse['locations'][number] {
  const record = requireRecord(
    value,
    'pharmacy location filter option',
    context
  );

  requireFields(
    record,
    'pharmacy location filter option',
    { settlement: 'string', label: 'string' },
    context
  );

  requireOptionalFields(
    record,
    'pharmacy location filter option',
    { region: 'string' },
    context
  );

  return checked<PharmacyFilterOptionsResponse['locations'][number]>({
    settlement: record.settlement,
    ...(typeof record.region === 'string' ? { region: record.region } : {}),
    label: record.label,
  });
}

//===================================================================

export function parsePharmacyFilterOptionsResponse(
  value: unknown,
  context?: ApiResponseContext
): PharmacyFilterOptionsResponse {
  const record = requireRecord(
    value,
    'pharmacy filter options response',
    context
  );

  return checked<PharmacyFilterOptionsResponse>({
    locations: parseArray(
      record.locations,
      'locations',
      parsePharmacyLocationFilterOption,
      context
    ),

    sort: parseArray(record.sort, 'sort', parseFilterOption, context),
  });
}

//===================================================================

export function parsePharmacyDetailsResponse(
  value: unknown,
  context?: ApiResponseContext
): PharmacyDetailsResponse {
  const record = requireRecord(value, 'pharmacy details response', context);

  return { pharmacy: parsePublicPharmacy(record.pharmacy, context) };
}

//===================================================================

function parsePharmacyCheckoutDetails(
  value: unknown,
  context?: ApiResponseContext
): PharmacyCheckoutDetails {
  const record = requireRecord(value, 'pharmacy checkout details', context);

  requireFields(
    record,
    'pharmacy checkout details',
    {
      id: 'string',
      name: 'string',
      bankTransferAvailable: 'boolean',
    },
    context
  );

  requireOptionalFields(
    record,
    'pharmacy checkout details',
    {
      location: 'record',
      phone: 'string',
      email: 'string',
      workingHours: 'string',
      bankDetails: 'record',
    },
    context
  );

  rejectFields(
    record,
    ['address', 'city'],
    'pharmacy checkout details',
    context
  );

  const location =
    record.location === undefined
      ? undefined
      : parsePharmacyLocationDraft(
          record.location,
          'pharmacy checkout details location',
          context
        );

  let bankDetails: PharmacyCheckoutDetails['bankDetails'];

  if (record.bankDetails !== undefined) {
    const bankRecord = requireRecord(
      record.bankDetails,
      'pharmacy checkout bank details',
      context
    );

    requireFields(
      bankRecord,
      'pharmacy checkout bank details',
      {
        recipientName: 'string',
        taxId: 'string',
        iban: 'string',
        bankName: 'string',
        receiptEmail: 'string',
        paymentPurpose: 'string',
      },
      context
    );

    parseEditablePharmacyBankDetails(bankRecord, context);

    bankDetails =
      checked<NonNullable<PharmacyCheckoutDetails['bankDetails']>>(bankRecord);
  }

  if (record.bankTransferAvailable === true && !bankDetails) {
    throw invalidDto(
      'pharmacy checkout details must include complete bank details when bank transfer is available.',
      record,
      context
    );
  }

  if (record.bankTransferAvailable === false && bankDetails) {
    throw invalidDto(
      'pharmacy checkout details must not include bank details when bank transfer is unavailable.',
      record,
      context
    );
  }

  return checked<PharmacyCheckoutDetails>({
    ...record,
    ...(location ? { location } : {}),
    ...(bankDetails ? { bankDetails } : {}),
  });
}

//===================================================================

export function parsePharmacyCheckoutDetailsResponse(
  value: unknown,
  context?: ApiResponseContext
): PharmacyCheckoutDetailsResponse {
  const record = requireRecord(
    value,
    'pharmacy checkout details response',
    context
  );

  return { pharmacy: parsePharmacyCheckoutDetails(record.pharmacy, context) };
}

//===================================================================

function parsePharmacyProfileVerificationDocument(
  value: unknown,
  context?: ApiResponseContext
): PharmacyProfileVerificationDocument {
  const record = requireRecord(
    value,
    'pharmacy profile verification document',
    context
  );

  const id = requireObjectId(
    record,
    'id',
    'pharmacy profile verification document',
    context
  );

  const uploadedAt = requireCanonicalIsoDateTime(
    record,
    'uploadedAt',
    'pharmacy profile verification document',
    context
  );

  const size = requireSafeNonNegativeInteger(
    record,
    'size',
    'pharmacy profile verification document',
    context
  );

  if (size < 1 || size > PHARMACY_DOCUMENT_MAX_SIZE_BYTES) {
    throw invalidDto(
      'pharmacy profile verification document.size is outside the allowed range.',
      record,
      context
    );
  }

  if (typeof record.name !== 'string' || !record.name.trim()) {
    throw invalidDto(
      'pharmacy profile verification document.name must be a non-empty string.',
      record,
      context
    );
  }

  if (
    typeof record.type !== 'string' ||
    !PHARMACY_DOCUMENT_MIME_TYPES.has(record.type)
  ) {
    throw invalidDto(
      'pharmacy profile verification document.type is invalid.',
      record,
      context
    );
  }

  return {
    id,
    name: record.name,
    size,
    type: record.type,

    uploadedAt:
      checked<PharmacyProfileVerificationDocument['uploadedAt']>(uploadedAt),
  };
}

//===================================================================

function parsePharmacyVerificationDocument(
  value: unknown,
  context?: ApiResponseContext
): PharmacyVerificationDocument {
  const record = requireRecord(
    value,
    'pharmacy verification document',
    context
  );

  const id = requireObjectId(
    record,
    'id',
    'pharmacy verification document',
    context
  );

  const uploadedAt = requireCanonicalIsoDateTime(
    record,
    'uploadedAt',
    'pharmacy verification document',
    context
  );

  const size = requireSafeNonNegativeInteger(
    record,
    'size',
    'pharmacy verification document',
    context
  );

  if (size < 1 || size > PHARMACY_DOCUMENT_MAX_SIZE_BYTES) {
    throw invalidDto(
      'pharmacy verification document.size is outside the allowed range.',
      record,
      context
    );
  }

  if (typeof record.name !== 'string' || !record.name.trim()) {
    throw invalidDto(
      'pharmacy verification document.name must be a non-empty string.',
      record,
      context
    );
  }

  if (
    typeof record.type !== 'string' ||
    !PHARMACY_DOCUMENT_MIME_TYPES.has(record.type)
  ) {
    throw invalidDto(
      'pharmacy verification document.type is invalid.',
      record,
      context
    );
  }

  if (
    typeof record.sha256 !== 'string' ||
    !SHA256_PATTERN.test(record.sha256)
  ) {
    throw invalidDto(
      'pharmacy verification document.sha256 is invalid.',
      record,
      context
    );
  }

  return {
    id,
    name: record.name,
    size,
    type: record.type,
    sha256: record.sha256,
    uploadedAt: checked<PharmacyVerificationDocument['uploadedAt']>(uploadedAt),
  };
}

//===================================================================

function parsePharmacyProfileVerificationDocuments(
  value: unknown,
  label: string,
  context?: ApiResponseContext
): readonly PharmacyProfileVerificationDocument[] {
  const documents = parseArray(
    value,
    label,
    parsePharmacyProfileVerificationDocument,
    context
  );

  if (documents.length > 6) {
    throw invalidDto(
      `${label} must contain at most 6 documents.`,
      value,
      context
    );
  }

  if (
    new Set(documents.map((document) => document.id)).size !== documents.length
  ) {
    throw invalidDto(
      `${label} must not contain duplicate document IDs.`,
      value,
      context
    );
  }

  return documents;
}

//===================================================================

function isHttpPictureUrl(value: string): boolean {
  if (/^\/api\/media\/[a-f0-9]{24}\/(?:thumb|medium|large)$/.test(value))
    return true;

  try {
    const url = new URL(value);

    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

//===================================================================

function hasCompleteWorkingHours(value: string): boolean {
  if (!PROFILE_WORKING_HOURS_PATTERN.test(value)) return false;

  const expectedDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const actualDays = value.split('; ').map((entry) => entry.slice(0, 3));

  return (
    actualDays.length === expectedDays.length &&
    expectedDays.every((day, index) => actualDays[index] === day)
  );
}

//===================================================================

function validateProfileStringPattern(
  value: unknown,
  label: string,
  pattern: RegExp,
  record: UnknownRecord,
  context?: ApiResponseContext
): void {
  if (typeof value !== 'string' || !pattern.test(value)) {
    throw invalidDto(`${label} is invalid.`, record, context);
  }
}

//===================================================================

function parsePharmacyLocationDraft(
  value: unknown,
  label: string,
  context?: ApiResponseContext
): PharmacyLocationDraft {
  const record = requireRecord(value, label, context);

  requireOptionalFields(
    record,
    label,
    {
      address: 'string',
      settlement: 'string',
      region: 'string',
      countryCode: 'string',
      geo: 'record',
    },
    context
  );

  if (typeof record.address === 'string') {
    validateProfileStringPattern(
      record.address,
      `${label}.address`,
      PROFILE_ADDRESS_PATTERN,
      record,
      context
    );
  }

  for (const field of ['settlement', 'region'] as const) {
    const fieldValue = record[field];

    if (
      typeof fieldValue === 'string' &&
      !PROFILE_SEARCH_TEXT_PATTERN.test(fieldValue)
    ) {
      throw invalidDto(`${label}.${field} is invalid.`, record, context);
    }
  }

  if (
    typeof record.countryCode === 'string' &&
    !/^[A-Z]{2}$/.test(record.countryCode)
  ) {
    throw invalidDto(`${label}.countryCode is invalid.`, record, context);
  }

  let geo: PharmacyLocationDraft['geo'];

  if (record.geo !== undefined) {
    const geoRecord = requireRecord(record.geo, `${label}.geo`, context);

    requireFields(
      geoRecord,
      `${label}.geo`,
      { type: 'string', coordinates: 'array' },
      context
    );

    if (geoRecord.type !== 'Point') {
      throw invalidDto(`${label}.geo.type is invalid.`, geoRecord, context);
    }

    const coordinates = geoRecord.coordinates as unknown[];

    if (
      coordinates.length !== 2 ||
      typeof coordinates[0] !== 'number' ||
      !Number.isFinite(coordinates[0]) ||
      coordinates[0] < -180 ||
      coordinates[0] > 180 ||
      typeof coordinates[1] !== 'number' ||
      !Number.isFinite(coordinates[1]) ||
      coordinates[1] < -90 ||
      coordinates[1] > 90
    ) {
      throw invalidDto(
        `${label}.geo.coordinates are invalid.`,
        geoRecord,
        context
      );
    }

    geo = {
      type: 'Point',
      coordinates: [coordinates[0], coordinates[1]],
    };
  }

  return {
    ...(record.address !== undefined
      ? { address: record.address as string }
      : {}),

    ...(record.settlement !== undefined
      ? { settlement: record.settlement as string }
      : {}),

    ...(record.region !== undefined ? { region: record.region as string } : {}),

    ...(record.countryCode !== undefined
      ? { countryCode: record.countryCode as string }
      : {}),

    ...(geo ? { geo } : {}),
  };
}

//===================================================================

function validateOptionalPharmacyProfileSemantics(
  record: UnknownRecord,
  context?: ApiResponseContext
): void {
  if (
    typeof record.name !== 'string' ||
    (record.name.length > 0 && !PROFILE_PHARMACY_NAME_PATTERN.test(record.name))
  ) {
    throw invalidDto('pharmacy profile.name is invalid.', record, context);
  }

  if (
    typeof record.description === 'string' &&
    !PROFILE_TEXT_EDITOR_PATTERN.test(record.description)
  ) {
    throw invalidDto(
      'pharmacy profile.description is invalid.',
      record,
      context
    );
  }

  if (
    typeof record.shortDescription === 'string' &&
    (record.shortDescription.trim().length === 0 ||
      record.shortDescription.length > 200)
  ) {
    throw invalidDto(
      'pharmacy profile.shortDescription is invalid.',
      record,
      context
    );
  }

  if (typeof record.email === 'string') {
    validateProfileStringPattern(
      record.email,
      'pharmacy profile.email',
      PROFILE_EMAIL_PATTERN,
      record,
      context
    );
  }

  if (typeof record.phone === 'string') {
    validateProfileStringPattern(
      record.phone,
      'pharmacy profile.phone',
      PROFILE_PHONE_PATTERN,
      record,
      context
    );
  }

  if (
    typeof record.workingHours === 'string' &&
    !hasCompleteWorkingHours(record.workingHours)
  ) {
    throw invalidDto(
      'pharmacy profile.workingHours is invalid.',
      record,
      context
    );
  }

  if (
    record.imageUrl !== undefined &&
    (typeof record.imageUrl !== 'string' ||
      (!PROFILE_PICTURE_DATA_URL_PATTERN.test(record.imageUrl) &&
        !isHttpPictureUrl(record.imageUrl)))
  ) {
    throw invalidDto('pharmacy profile.imageUrl is invalid.', record, context);
  }
}

//===================================================================

function parseEditablePharmacyBankDetails(
  value: unknown,
  context?: ApiResponseContext
): PharmacyProfile['bankDetails'] {
  if (value === undefined) return undefined;

  const record = requireRecord(value, 'pharmacy bank details', context);
  const result: Record<string, string> = {};

  for (const key of [
    'recipientName',
    'taxId',
    'iban',
    'bankName',
    'receiptEmail',
    'paymentPurpose',
  ] as const) {
    const fieldValue = record[key];

    if (fieldValue === undefined) continue;

    if (typeof fieldValue !== 'string') {
      throw invalidDto(
        `pharmacy bank details.${key} must be a string when present.`,
        record,
        context
      );
    }

    result[key] = fieldValue;
  }

  for (const key of ['recipientName', 'bankName'] as const) {
    const value = result[key];

    if (value !== undefined && !PROFILE_BANK_TEXT_PATTERN.test(value)) {
      throw invalidDto(
        `pharmacy bank details.${key} is invalid.`,
        record,
        context
      );
    }
  }

  if (
    result.paymentPurpose !== undefined &&
    !PROFILE_PAYMENT_PURPOSE_PATTERN.test(result.paymentPurpose)
  ) {
    throw invalidDto(
      'pharmacy bank details.paymentPurpose is invalid.',
      record,
      context
    );
  }

  if (
    result.taxId !== undefined &&
    !PROFILE_TAX_ID_PATTERN.test(result.taxId)
  ) {
    throw invalidDto(
      'pharmacy bank details.taxId is invalid.',
      record,
      context
    );
  }

  if (result.iban !== undefined && !PROFILE_IBAN_PATTERN.test(result.iban)) {
    throw invalidDto('pharmacy bank details.iban is invalid.', record, context);
  }

  if (
    result.receiptEmail !== undefined &&
    !PROFILE_EMAIL_PATTERN.test(result.receiptEmail)
  ) {
    throw invalidDto(
      'pharmacy bank details.receiptEmail is invalid.',
      record,
      context
    );
  }

  return checked<NonNullable<PharmacyProfile['bankDetails']>>(result);
}

//===================================================================

function parsePendingPharmacyBankDetails(
  value: unknown,
  context?: ApiResponseContext
): NonNullable<PharmacyProfile['pendingModeration']>['bankDetails'] {
  if (value === undefined) return undefined;

  const record = requireRecord(value, 'pending pharmacy bank details', context);
  const result: Record<string, string | null> = {};

  for (const key of [
    'recipientName',
    'taxId',
    'iban',
    'bankName',
    'receiptEmail',
    'paymentPurpose',
  ] as const) {
    const fieldValue = record[key];

    if (fieldValue === undefined) continue;

    if (fieldValue !== null && typeof fieldValue !== 'string') {
      throw invalidDto(
        `pending pharmacy bank details.${key} must be a string or null when present.`,
        record,
        context
      );
    }

    result[key] = fieldValue;
  }

  const stringOnly = Object.fromEntries(
    Object.entries(result).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  );

  parseEditablePharmacyBankDetails(stringOnly, context);

  return checked<
    NonNullable<
      NonNullable<PharmacyProfile['pendingModeration']>['bankDetails']
    >
  >(result);
}

//===================================================================

function parsePharmacyPendingModeration(
  value: unknown,
  context?: ApiResponseContext
): PharmacyProfile['pendingModeration'] {
  if (value === undefined) return undefined;

  const record = requireRecord(value, 'pharmacy pending moderation', context);

  rejectFields(
    record,
    ['address', 'city'],
    'pharmacy pending moderation',
    context
  );

  const result: Record<string, unknown> = {};

  for (const key of [
    'name',
    'phone',
    'email',
    'workingHours',
    'description',
    'shortDescription',
  ] as const) {
    const fieldValue = record[key];

    if (fieldValue === undefined) continue;

    if (fieldValue !== null && typeof fieldValue !== 'string') {
      throw invalidDto(
        `pharmacy pending moderation.${key} must be a string or null when present.`,
        record,
        context
      );
    }

    result[key] = fieldValue;
  }

  if (
    typeof record.name === 'string' &&
    record.name.length > 0 &&
    !PROFILE_PHARMACY_NAME_PATTERN.test(record.name)
  ) {
    throw invalidDto(
      'pharmacy pending moderation.name is invalid.',
      record,
      context
    );
  }

  if (
    typeof record.shortDescription === 'string' &&
    (record.shortDescription.trim().length === 0 ||
      record.shortDescription.length > 200)
  ) {
    throw invalidDto(
      'pharmacy pending moderation.shortDescription is invalid.',
      record,
      context
    );
  }

  if (record.location !== undefined) {
    result.location = parsePharmacyLocationDraft(
      record.location,
      'pharmacy pending moderation.location',
      context
    );
  }

  if (
    typeof record.description === 'string' &&
    !PROFILE_TEXT_EDITOR_PATTERN.test(record.description)
  ) {
    throw invalidDto(
      'pharmacy pending moderation.description is invalid.',
      record,
      context
    );
  }

  if (typeof record.email === 'string') {
    validateProfileStringPattern(
      record.email,
      'pharmacy pending moderation.email',
      PROFILE_EMAIL_PATTERN,
      record,
      context
    );
  }

  if (typeof record.phone === 'string') {
    validateProfileStringPattern(
      record.phone,
      'pharmacy pending moderation.phone',
      PROFILE_PHONE_PATTERN,
      record,
      context
    );
  }

  if (
    typeof record.workingHours === 'string' &&
    !hasCompleteWorkingHours(record.workingHours)
  ) {
    throw invalidDto(
      'pharmacy pending moderation.workingHours is invalid.',
      record,
      context
    );
  }

  if (record.imageUrl !== undefined) {
    if (record.imageUrl !== null && typeof record.imageUrl !== 'string') {
      throw invalidDto(
        'pharmacy pending moderation.imageUrl must be a string or null.',
        record,
        context
      );
    }

    if (
      typeof record.imageUrl === 'string' &&
      !PROFILE_PICTURE_DATA_URL_PATTERN.test(record.imageUrl) &&
      !isHttpPictureUrl(record.imageUrl)
    ) {
      throw invalidDto(
        'pharmacy pending moderation.imageUrl is invalid.',
        record,
        context
      );
    }

    result.imageUrl = record.imageUrl;
  }

  if (record.documents !== undefined) {
    result.documents = parsePharmacyProfileVerificationDocuments(
      record.documents,
      'pharmacy pending moderation.documents',
      context
    );
  }

  if (record.bankDetails !== undefined) {
    result.bankDetails = parsePendingPharmacyBankDetails(
      record.bankDetails,
      context
    );
  }

  return checked<NonNullable<PharmacyProfile['pendingModeration']>>(result);
}

//===================================================================

function parsePharmacyProfile(
  value: unknown,
  context?: ApiResponseContext
): MyPharmacyProfile {
  const record = requireRecord(value, 'pharmacy profile', context);
  const id = requireObjectId(record, 'id', 'pharmacy profile', context);

  const updatedAt = requireCanonicalIsoDateTime(
    record,
    'updatedAt',
    'pharmacy profile',
    context
  );

  requireFields(
    record,
    'pharmacy profile',
    {
      name: 'string',
      membershipRole: 'string',
      bankTransferAvailable: 'boolean',
      documents: 'array',
      status: 'string',
      rating: 'number',
      reviewsCount: 'number',
    },
    context
  );

  requireOptionalFields(
    record,
    'pharmacy profile',
    {
      location: 'record',
      phone: 'string',
      email: 'string',
      workingHours: 'string',
      imageUrl: 'string',
      description: 'string',
      shortDescription: 'string',
      statusReason: 'string',
      blockSource: 'string',
      reviewState: 'string',
      reviewFeedback: 'string',
      reviewedAt: 'string',
      reviewedBy: 'string',
    },
    context
  );

  rejectFields(record, ['address', 'city'], 'pharmacy profile', context);
  validateOptionalPharmacyProfileSemantics(record, context);

  if (!PHARMACY_MEMBERSHIP_ROLES.has(record.membershipRole as string)) {
    throw invalidDto(
      'pharmacy profile.membershipRole is invalid.',
      record,
      context
    );
  }

  if (!PHARMACY_STATUSES.has(record.status as string)) {
    throw invalidDto('pharmacy profile.status is invalid.', record, context);
  }

  if (
    record.blockSource !== undefined &&
    record.blockSource !== 'owner_deactivated' &&
    record.blockSource !== 'admin_blocked'
  ) {
    throw invalidDto(
      'pharmacy profile.blockSource is invalid.',
      record,
      context
    );
  }

  if (
    record.reviewState !== undefined &&
    record.reviewState !== 'pending' &&
    record.reviewState !== 'changes_requested'
  ) {
    throw invalidDto(
      'pharmacy profile.reviewState is invalid.',
      record,
      context
    );
  }

  if (
    record.reviewState !== undefined &&
    record.status !== 'on_verification' &&
    record.status !== 'on_moderation' &&
    record.status !== 'on_reactivation'
  ) {
    throw invalidDto(
      'pharmacy profile.reviewState is incompatible with status.',
      record,
      context
    );
  }

  if (
    record.reviewedAt !== undefined &&
    (Number.isNaN(Date.parse(record.reviewedAt as string)) ||
      new Date(record.reviewedAt as string).toISOString() !== record.reviewedAt)
  ) {
    throw invalidDto(
      'pharmacy profile.reviewedAt is invalid.',
      record,
      context
    );
  }

  if (
    record.reviewedBy !== undefined &&
    !/^[0-9a-f]{24}$/i.test(record.reviewedBy as string)
  ) {
    throw invalidDto(
      'pharmacy profile.reviewedBy is invalid.',
      record,
      context
    );
  }

  const rating = requireNonNegativeFiniteNumber(
    record,
    'rating',
    'pharmacy profile',
    context
  );

  if (rating > 5) {
    throw invalidDto(
      'pharmacy profile.rating must not exceed 5.',
      record,
      context
    );
  }

  const reviewsCount = requireSafeNonNegativeInteger(
    record,
    'reviewsCount',
    'pharmacy profile',
    context
  );

  return {
    id,

    membershipRole: checked<MyPharmacyProfile['membershipRole']>(
      record.membershipRole
    ),

    name: record.name as string,

    ...(record.location !== undefined
      ? {
          location: parsePharmacyLocationDraft(
            record.location,
            'pharmacy profile.location',
            context
          ),
        }
      : {}),

    ...(record.phone !== undefined ? { phone: record.phone as string } : {}),
    ...(record.email !== undefined ? { email: record.email as string } : {}),

    ...(record.workingHours !== undefined
      ? { workingHours: record.workingHours as string }
      : {}),

    ...(record.bankDetails !== undefined
      ? {
          bankDetails: parseEditablePharmacyBankDetails(
            record.bankDetails,
            context
          ),
        }
      : {}),

    bankTransferAvailable: record.bankTransferAvailable as boolean,

    documents: parsePharmacyProfileVerificationDocuments(
      record.documents,
      'pharmacy profile.documents',
      context
    ),

    status: checked<PharmacyProfile['status']>(record.status),
    rating,

    ...(record.imageUrl !== undefined
      ? { imageUrl: record.imageUrl as string }
      : {}),

    ...(record.description !== undefined
      ? { description: record.description as string }
      : {}),

    ...(record.shortDescription !== undefined
      ? { shortDescription: record.shortDescription as string }
      : {}),

    ...(record.statusReason !== undefined
      ? { statusReason: record.statusReason as string }
      : {}),

    ...(record.blockSource === 'owner_deactivated' ||
    record.blockSource === 'admin_blocked'
      ? { blockSource: record.blockSource }
      : {}),

    ...(record.reviewState !== undefined
      ? { reviewState: record.reviewState as 'pending' | 'changes_requested' }
      : {}),

    ...(record.reviewFeedback !== undefined
      ? { reviewFeedback: record.reviewFeedback as string }
      : {}),

    ...(record.reviewedAt !== undefined
      ? {
          reviewedAt: checked<PharmacyProfile['reviewedAt']>(record.reviewedAt),
        }
      : {}),

    ...(record.reviewedBy !== undefined
      ? {
          reviewedBy: checked<PharmacyProfile['reviewedBy']>(record.reviewedBy),
        }
      : {}),

    ...(record.pendingModeration !== undefined
      ? {
          pendingModeration: parsePharmacyPendingModeration(
            record.pendingModeration,
            context
          )!,
        }
      : {}),

    reviewsCount,
    updatedAt: checked<PharmacyProfile['updatedAt']>(updatedAt),
  };
}

//===================================================================

export function parsePharmacyRegistrationUploadSessionResponse(
  value: unknown,
  context?: ApiResponseContext
): PharmacyRegistrationUploadSessionResponse {
  const record = requireRecord(
    value,
    'pharmacy registration upload session response',
    context
  );

  const uploadSessionId = requireObjectId(
    record,
    'uploadSessionId',
    'pharmacy registration upload session response',
    context
  );

  const expiresAt = requireCanonicalIsoDateTime(
    record,
    'expiresAt',
    'pharmacy registration upload session response',
    context
  );

  if (
    typeof record.uploadToken !== 'string' ||
    !/^[a-f\d]{64}$/i.test(record.uploadToken)
  ) {
    throw invalidDto(
      'pharmacy registration upload session response.uploadToken is invalid.',
      record,
      context
    );
  }

  const maxFiles = requireSafeNonNegativeInteger(
    record,
    'maxFiles',
    'pharmacy registration upload session response',
    context
  );

  const maxTotalSizeBytes = requireSafeNonNegativeInteger(
    record,
    'maxTotalSizeBytes',
    'pharmacy registration upload session response',
    context
  );

  if (maxFiles < 1 || maxTotalSizeBytes < 1) {
    throw invalidDto(
      'pharmacy registration upload session limits are invalid.',
      record,
      context
    );
  }

  return {
    uploadSessionId,
    uploadToken: record.uploadToken,

    expiresAt:
      checked<PharmacyRegistrationUploadSessionResponse['expiresAt']>(
        expiresAt
      ),

    maxFiles,
    maxTotalSizeBytes,
  };
}

//===================================================================

export function parsePharmacyRegistrationDocumentUploadResponse(
  value: unknown,
  context?: ApiResponseContext
): PharmacyRegistrationDocumentUploadResponse {
  const record = requireRecord(
    value,
    'pharmacy registration document upload response',
    context
  );

  if (
    typeof record.claimToken !== 'string' ||
    !/^[a-f\d]{64}$/i.test(record.claimToken)
  ) {
    throw invalidDto(
      'pharmacy document claimToken is invalid.',
      record,
      context
    );
  }

  return {
    document: parsePharmacyVerificationDocument(record.document, context),
    claimToken: record.claimToken,
  };
}

//===================================================================

export function parsePharmacyProfileDocumentUploadResponse(
  value: unknown,
  context?: ApiResponseContext
): PharmacyProfileDocumentUploadResponse {
  const record = requireRecord(
    value,
    'pharmacy profile document upload response',
    context
  );

  return {
    document: parsePharmacyVerificationDocument(record.document, context),
  };
}

//===================================================================

export function parseCurrentPharmacySummaryResponse(
  value: unknown,
  context?: ApiResponseContext
): CurrentPharmacySummaryResponse {
  const record = requireRecord(
    value,
    'current pharmacy summary response',
    context
  );

  // A freshly registered owner is not required to have a Pharmacy yet.
  if (record.pharmacy === null) {
    return { pharmacy: null };
  }

  const pharmacy = requireRecord(
    record.pharmacy,
    'current pharmacy summary',
    context
  );

  requireFields(
    pharmacy,
    'current pharmacy summary',
    {
      name: 'string',
      status: 'string',
      membershipRole: 'string',
    },
    context
  );

  requireOptionalFields(
    pharmacy,
    'current pharmacy summary',
    {
      imageUrl: 'string',
    },
    context
  );

  const id = requireObjectId(
    pharmacy,
    'id',
    'current pharmacy summary',
    context
  );

  const allowedFields = new Set([
    'id',
    'name',
    'status',
    'imageUrl',
    'membershipRole',
  ]);

  for (const field of Object.keys(pharmacy)) {
    if (!allowedFields.has(field)) {
      throw invalidDto(
        `current pharmacy summary.${field} must not be exposed.`,
        pharmacy,
        context
      );
    }
  }

  if (!PHARMACY_STATUSES.has(pharmacy.status as string)) {
    throw invalidDto(
      'current pharmacy summary.status is invalid.',
      pharmacy,
      context
    );
  }

  if (!PHARMACY_MEMBERSHIP_ROLES.has(pharmacy.membershipRole as string)) {
    throw invalidDto(
      'current pharmacy summary.membershipRole is invalid.',
      pharmacy,
      context
    );
  }

  return {
    pharmacy: checked<CurrentPharmacySummary>({
      id,
      name: pharmacy.name as string,
      status: checked<CurrentPharmacySummary['status']>(pharmacy.status),

      ...(pharmacy.imageUrl !== undefined
        ? { imageUrl: pharmacy.imageUrl as string }
        : {}),

      membershipRole: checked<CurrentPharmacySummary['membershipRole']>(
        pharmacy.membershipRole
      ),
    }),
  };
}

//===================================================================

export function parsePharmacyProfileResponse(
  value: unknown,
  context?: ApiResponseContext
): PharmacyProfileResponse {
  const record = requireRecord(value, 'pharmacy profile response', context);

  return { pharmacy: parsePharmacyProfile(record.pharmacy, context) };
}

//===================================================================

export function parseSendPharmacyForVerificationResponse(
  value: unknown,
  context?: ApiResponseContext
): SendPharmacyForVerificationResponse {
  const record = requireRecord(
    value,
    'send pharmacy for verification response',
    context
  );

  requireFields(
    record,
    'send pharmacy for verification response',
    {
      message: 'string',
    },
    context
  );

  return checked<SendPharmacyForVerificationResponse>({
    pharmacy: parsePharmacyProfile(record.pharmacy, context),
    message: record.message,
  });
}

//===================================================================

function parseReview(value: unknown, context?: ApiResponseContext): Review {
  const record = requireRecord(value, 'review', context);

  requireFields(
    record,
    'review',
    {
      id: 'string',
      userName: 'string',
      rating: 'number',
      comment: 'string',
      createdAt: 'string',
    },
    context
  );

  return checked<Review>(record);
}

//===================================================================

export function parseReviewsResponse(
  value: unknown,
  context?: ApiResponseContext
): ReviewsResponse {
  const record = requireRecord(value, 'reviews response', context);

  requireFields(record, 'reviews response', { total: 'number' }, context);

  return checked<ReviewsResponse>({
    items: parseArray(record.items, 'items', parseReview, context),
    total: record.total,
  });
}

//===================================================================

export function parseReviewMutationResponse(
  value: unknown,
  context?: ApiResponseContext
): ReviewMutationResponse {
  const record = requireRecord(value, 'review mutation response', context);

  requireFields(
    record,
    'review mutation response',
    { message: 'string' },
    context
  );

  return checked<ReviewMutationResponse>({ message: record.message });
}

//===================================================================

export function parseFavoriteIdsResponse(
  value: unknown,
  context?: ApiResponseContext
): FavoriteIdsResponse {
  const record = requireRecord(value, 'favorite ids response', context);

  const ids = parseArray(
    record.ids,
    'ids',
    (id) => {
      if (typeof id !== 'string') {
        throw invalidDto('Favorite id must be a string.', id, context);
      }
      return id;
    },
    context
  );

  return { ids };
}

//===================================================================

export function parseFavoriteMutationResponse(
  value: unknown,
  context?: ApiResponseContext
): FavoriteMutationResponse {
  const record = requireRecord(value, 'favorite mutation response', context);

  requireFields(
    record,
    'favorite mutation response',
    {
      isFavorite: 'boolean',
      message: 'string',
    },
    context
  );

  return checked<FavoriteMutationResponse>({
    isFavorite: record.isFavorite,
    message: record.message,
  });
}

//===================================================================

export type MessageResponse = Readonly<{ message: string }>;

//===================================================================

export function parseMessageResponse(
  value: unknown,
  context?: ApiResponseContext
): MessageResponse {
  const record = requireRecord(value, 'message response', context);

  requireFields(record, 'message response', { message: 'string' }, context);

  return checked<MessageResponse>({ message: record.message });
}

//===================================================================

function parseCartProduct(
  value: unknown,
  context?: ApiResponseContext
): CartItem['product'] {
  const record = requireRecord(value, 'cart product', context);

  requireFields(
    record,
    'cart product',
    {
      id: 'string',
      name: 'string',
      article: 'string',
      category: 'record',
      price: 'number',
      inStock: 'boolean',
    },
    context
  );

  requireOptionalFields(
    record,
    'cart product',
    {
      imageUrl: 'string',
      pharmacyName: 'string',
      rating: 'number',
      reviewsCount: 'number',
    },
    context
  );

  requireObjectId(record, 'id', 'cart product', context);
  requireNonNegativeFiniteNumber(record, 'price', 'cart product', context);

  if (record.rating !== undefined) {
    requireNonNegativeFiniteNumber(record, 'rating', 'cart product', context);
  }

  if (record.reviewsCount !== undefined) {
    requireSafeNonNegativeInteger(
      record,
      'reviewsCount',
      'cart product',
      context
    );
  }

  return checked<CartItem['product']>({
    ...record,
    category: parseProductCategoryReference(record.category, context),
  });
}

//===================================================================

function parseCartItem(value: unknown, context?: ApiResponseContext): CartItem {
  const record = requireRecord(value, 'cart item', context);

  requireFields(
    record,
    'cart item',
    {
      id: 'string',
      productOfferId: 'string',
      productId: 'string',
      pharmacyId: 'string',
      product: 'record',
      pharmacyName: 'string',
      stockQuantity: 'number',
      quantity: 'number',
      unitPrice: 'number',
      totalPrice: 'number',
      expiresAt: 'string',
    },
    context
  );

  requireOptionalFields(
    record,
    'cart item',
    {
      pharmacyImageUrl: 'string',
      pharmacyRating: 'number',
      pharmacyReviewsCount: 'number',
      pharmacyLocation: 'record',
    },
    context
  );

  const id = requireObjectId(record, 'id', 'cart item', context);

  const productOfferId = requireObjectId(
    record,
    'productOfferId',
    'cart item',
    context
  );

  const productId = requireObjectId(record, 'productId', 'cart item', context);

  const pharmacyId = requireObjectId(
    record,
    'pharmacyId',
    'cart item',
    context
  );

  const stockQuantity = requireSafeNonNegativeInteger(
    record,
    'stockQuantity',
    'cart item',
    context
  );

  const quantity = requireSafePositiveInteger(
    record,
    'quantity',
    'cart item',
    context
  );

  const unitPrice = requireNonNegativeFiniteNumber(
    record,
    'unitPrice',
    'cart item',
    context
  );

  const totalPrice = requireNonNegativeFiniteNumber(
    record,
    'totalPrice',
    'cart item',
    context
  );

  const expiresAt = requireCanonicalIsoDateTime(
    record,
    'expiresAt',
    'cart item',
    context
  );

  const product = parseCartProduct(record.product, context);

  if (record.pharmacyLocation !== undefined) {
    const location = requireRecord(
      record.pharmacyLocation,
      'cart item pharmacy location',
      context
    );

    requireOptionalFields(
      location,
      'cart item pharmacy location',
      {
        settlement: 'string',
        region: 'string',
      },
      context
    );
  }

  if (product.id !== productId) {
    throw invalidDto(
      'cart item.product.id must equal productId.',
      record,
      context
    );
  }

  if (product.price !== unitPrice) {
    throw invalidDto(
      'cart item.product.price must equal unitPrice.',
      record,
      context
    );
  }

  if (
    product.pharmacyName !== undefined &&
    product.pharmacyName !== record.pharmacyName
  ) {
    throw invalidDto(
      'cart item.product.pharmacyName must equal pharmacyName when present.',
      record,
      context
    );
  }

  if (product.inStock !== stockQuantity > 0) {
    throw invalidDto(
      'cart item.product.inStock must equal stockQuantity > 0.',
      record,
      context
    );
  }

  if (record.pharmacyRating !== undefined) {
    requireNonNegativeFiniteNumber(
      record,
      'pharmacyRating',
      'cart item',
      context
    );
  }

  if (record.pharmacyReviewsCount !== undefined) {
    requireSafeNonNegativeInteger(
      record,
      'pharmacyReviewsCount',
      'cart item',
      context
    );
  }

  assertMoneyEqual(
    totalPrice,
    quantity * unitPrice,
    'cart item.totalPrice must equal quantity * unitPrice.',
    record,
    context
  );

  return checked<CartItem>({
    ...record,
    id,
    productOfferId,
    productId,
    pharmacyId,
    product,
    stockQuantity,
    quantity,
    unitPrice,
    totalPrice,
    expiresAt,
  });
}

//===================================================================

function assertCartPharmacyMetadataConsistency(
  items: readonly CartItem[],
  source: unknown,
  context?: ApiResponseContext
): void {
  const metadataByPharmacy = new Map<
    string,
    Readonly<{
      pharmacyName: string;
      pharmacyImageUrl?: string;
      pharmacyRating?: number;
      pharmacyReviewsCount?: number;
    }>
  >();

  for (const item of items) {
    const metadata = {
      pharmacyName: item.pharmacyName,

      ...(item.pharmacyImageUrl !== undefined
        ? { pharmacyImageUrl: item.pharmacyImageUrl }
        : {}),

      ...(item.pharmacyRating !== undefined
        ? { pharmacyRating: item.pharmacyRating }
        : {}),

      ...(item.pharmacyReviewsCount !== undefined
        ? { pharmacyReviewsCount: item.pharmacyReviewsCount }
        : {}),
    };

    const existing = metadataByPharmacy.get(item.pharmacyId);

    if (!existing) {
      metadataByPharmacy.set(item.pharmacyId, metadata);
      continue;
    }

    if (
      existing.pharmacyName !== metadata.pharmacyName ||
      existing.pharmacyImageUrl !== metadata.pharmacyImageUrl ||
      existing.pharmacyRating !== metadata.pharmacyRating ||
      existing.pharmacyReviewsCount !== metadata.pharmacyReviewsCount
    ) {
      throw invalidDto(
        'cart items for one pharmacy must share canonical pharmacy metadata.',
        source,
        context
      );
    }
  }
}

//===================================================================

function parseCartIssue(
  value: unknown,
  context?: ApiResponseContext
): CartIssue {
  const record = requireRecord(value, 'cart issue', context);

  requireFields(
    record,
    'cart issue',
    { cartItemId: 'string', reason: 'string' },
    context
  );

  const cartItemId = requireObjectId(
    record,
    'cartItemId',
    'cart issue',
    context
  );

  if (!CART_ISSUE_REASONS.has(String(record.reason))) {
    throw invalidDto('cart issue.reason is not supported.', record, context);
  }

  return checked<CartIssue>({ cartItemId, reason: record.reason });
}

//===================================================================

function parseCart(value: unknown, context?: ApiResponseContext): Cart {
  const record = requireRecord(value, 'cart', context);

  requireFields(
    record,
    'cart',
    {
      revision: 'number',
      items: 'array',
      totalItems: 'number',
      totalPrice: 'number',
      issues: 'array',
    },
    context
  );

  const revision = requireSafeNonNegativeInteger(
    record,
    'revision',
    'cart',
    context
  );

  const items = parseArray(record.items, 'items', parseCartItem, context);

  assertCartPharmacyMetadataConsistency(items, record, context);

  const totalItems = requireSafeNonNegativeInteger(
    record,
    'totalItems',
    'cart',
    context
  );

  const totalPrice = requireNonNegativeFiniteNumber(
    record,
    'totalPrice',
    'cart',
    context
  );

  const issues = parseArray(record.issues, 'issues', parseCartIssue, context);

  const expectedTotalItems = items.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  if (totalItems !== expectedTotalItems) {
    throw invalidDto(
      'cart.totalItems must equal the sum of item quantities.',
      record,
      context
    );
  }

  const expectedTotalPrice = items.reduce(
    (sum, item) => sum + item.totalPrice,
    0
  );

  assertMoneyEqual(
    totalPrice,
    expectedTotalPrice,
    'cart.totalPrice must equal the sum of item totalPrice values.',
    record,
    context
  );

  return checked<Cart>({ revision, items, totalItems, totalPrice, issues });
}

//===================================================================

export function parseCartResponse(
  value: unknown,
  context?: ApiResponseContext
): CartResponse {
  const record = requireRecord(value, 'cart response', context);

  return { cart: parseCart(record.cart, context) };
}

//===================================================================

function assertClientOrderPrivacy(
  record: UnknownRecord,
  context?: ApiResponseContext
): void {
  if (
    record.managerComment !== undefined ||
    record.managerComments !== undefined ||
    (record.managerCommentsCount !== undefined &&
      record.managerCommentsCount !== 0)
  ) {
    throw invalidDto(
      'Private pharmacy comments are not allowed in client orders.',
      undefined,
      context
    );
  }
}

//===================================================================

function parseClientOrder(
  value: unknown,
  context?: ApiResponseContext
): ClientOrder {
  const record = requireRecord(value, 'client order', context);

  assertClientOrderPrivacy(record, context);

  requireFields(
    record,
    'client order',
    {
      id: 'string',
      orderNumber: 'string',
      createdAt: 'string',
      pharmacyId: 'string',
      pharmacyName: 'string',
      totalItems: 'number',
      totalPrice: 'number',
      currency: 'string',
      status: 'string',
      createdByType: 'string',
      statusHistory: 'array',
      activityHistory: 'array',
      paymentMethod: 'string',
      delivery: 'record',
      managerCommentsCount: 'number',
      items: 'array',
    },
    context
  );

  requireOptionalFields(
    record,
    'client order',
    { pharmacyImageUrl: 'string', pharmacyLocation: 'record' },
    context
  );

  rejectFields(record, ['pharmacyAddress'], 'client order', context);

  const pharmacyLocation =
    record.pharmacyLocation === undefined
      ? undefined
      : parsePharmacyLocationDraft(
          record.pharmacyLocation,
          'client order pharmacyLocation',
          context
        );

  return checked<ClientOrder>({
    ...record,
    ...(pharmacyLocation ? { pharmacyLocation } : {}),
  });
}

//===================================================================

export function parseClientOrdersResponse(
  value: unknown,
  context?: ApiResponseContext
): ClientOrdersResponse {
  const record = requireRecord(value, 'client orders response', context);

  // Do not silently drop a privacy-violating order while accepting its
  // pagination metadata. Reject the entire response before normalization.
  if (Array.isArray(record.items)) {
    for (const item of record.items) {
      if (isRecord(item)) assertClientOrderPrivacy(item, context);
    }
  }

  const pagination = requirePaginatedResponse(
    normalizePaginatedResponse(record, {
      normalizeItem: (item) => {
        try {
          return parseClientOrder(item, context);
        } catch {
          return null;
        }
      },
    }),
    { label: 'client orders response', ...context }
  );

  const statistics = requireRecord(
    record.statistics,
    'order statistics',
    context
  );

  const calendar = readOrderCalendar(
    record.earliestCreatedAt,
    record.availableOrderDates
  );
  if (!calendar) {
    throw invalidDto('Invalid client order dates.', record, context);
  }

  return checked<ClientOrdersResponse>({
    ...pagination,
    statistics,
    ...calendar,

    ...(Array.isArray(record.orderNumberOptions)
      ? {
          orderNumberOptions: record.orderNumberOptions.filter(
            (value): value is string => typeof value === 'string'
          ),
        }
      : {}),

    pharmacyOptions: Array.isArray(record.pharmacyOptions)
      ? record.pharmacyOptions.flatMap((raw) => {
          if (!raw || typeof raw !== 'object') return [];

          const pharmacy = raw as Record<string, unknown>;

          if (
            typeof pharmacy.id !== 'string' ||
            typeof pharmacy.name !== 'string'
          )
            return [];

          return [
            {
              id: pharmacy.id,
              name: pharmacy.name,

              ...(typeof pharmacy.phone === 'string'
                ? { phone: pharmacy.phone }
                : {}),

              ...(typeof pharmacy.email === 'string'
                ? { email: pharmacy.email }
                : {}),

              ...(typeof pharmacy.address === 'string'
                ? { address: pharmacy.address }
                : {}),

              ...(typeof pharmacy.imageUrl === 'string'
                ? { imageUrl: pharmacy.imageUrl }
                : {}),
            },
          ];
        })
      : undefined,
  });
}

//===================================================================

export function parseClientOrderDetailsResponse(
  value: unknown,
  context?: ApiResponseContext
): ClientOrderDetailsResponse {
  const record = requireRecord(value, 'client order details response', context);

  return { order: parseClientOrder(record.order, context) };
}

//===================================================================

export function parseCheckoutOrderResponse(
  value: unknown,
  context?: ApiResponseContext
): CheckoutOrderResponse {
  const record = requireRecord(value, 'checkout response', context);

  return {
    order: parseClientOrder(record.order, context),
    cart: parseCart(record.cart, context),
  };
}

//===================================================================

export function parseOrderManagerCommentsResponse(
  value: unknown,
  context?: ApiResponseContext
): OrderManagerCommentsResponse {
  return checked<OrderManagerCommentsResponse>(
    requirePaginatedResponse(
      normalizePaginatedResponse(value, {
        normalizeItem: (item) => {
          const record = isRecord(item) ? item : null;

          if (!record) return null;

          if (
            typeof record.id !== 'string' ||
            typeof record.text !== 'string' ||
            typeof record.createdAt !== 'string' ||
            typeof record.createdBy !== 'string'
          )
            return null;
          return record;
        },
      }),
      { label: 'order manager comments response', ...context }
    )
  );
}

//===================================================================

function parseActiveSession(
  value: unknown,
  context?: ApiResponseContext
): ActiveSession {
  const record = requireRecord(value, 'active session', context);

  requireFields(
    record,
    'active session',
    {
      id: 'string',
      roleAtLogin: 'string',
      lastUsedAt: 'string',
      expiresAt: 'string',
      isCurrent: 'boolean',
    },
    context
  );

  requireOptionalFields(
    record,
    'active session',
    {
      deviceName: 'string',
      userAgent: 'string',
      ip: 'string',
      createdAt: 'string',
      revokedAt: 'string',
      revokedReason: 'string',
    },
    context
  );

  const id = requireObjectId(record, 'id', 'active session', context);
  const roleAtLogin = record.roleAtLogin;

  if (typeof roleAtLogin !== 'string' || !USER_ROLES.has(roleAtLogin)) {
    throw invalidDto(
      'active session.roleAtLogin must be a declared user role.',
      record,
      context
    );
  }

  const lastUsedAt = requireCanonicalIsoDateTime(
    record,
    'lastUsedAt',
    'active session',
    context
  );

  const expiresAt = requireCanonicalIsoDateTime(
    record,
    'expiresAt',
    'active session',
    context
  );

  const createdAt =
    record.createdAt === undefined
      ? undefined
      : requireCanonicalIsoDateTime(
          record,
          'createdAt',
          'active session',
          context
        );

  const revokedAt =
    record.revokedAt === undefined
      ? undefined
      : requireCanonicalIsoDateTime(
          record,
          'revokedAt',
          'active session',
          context
        );

  const allowedRevocationReasons = [
    'logout',
    'logout_all',
    'password_changed',
    'user_blocked',
    'token_reuse',
    'admin_revoked',
  ];

  if (
    record.revokedReason !== undefined &&
    !allowedRevocationReasons.includes(record.revokedReason as string)
  ) {
    throw invalidDto(
      'active session.revokedReason is invalid.',
      record,
      context
    );
  }

  return {
    id,

    ...(revokedAt !== undefined
      ? {
          revokedAt:
            checked<NonNullable<ActiveSession['revokedAt']>>(revokedAt),
        }
      : {}),

    ...(record.revokedReason !== undefined
      ? {
          revokedReason: checked<NonNullable<ActiveSession['revokedReason']>>(
            record.revokedReason
          ),
        }
      : {}),

    roleAtLogin: checked<ActiveSession['roleAtLogin']>(roleAtLogin),
    lastUsedAt: checked<ActiveSession['lastUsedAt']>(lastUsedAt),
    expiresAt: checked<ActiveSession['expiresAt']>(expiresAt),
    isCurrent: record.isCurrent as boolean,

    ...(record.deviceName !== undefined
      ? { deviceName: record.deviceName as string }
      : {}),

    ...(record.userAgent !== undefined
      ? { userAgent: record.userAgent as string }
      : {}),

    ...(record.ip !== undefined ? { ip: record.ip as string } : {}),

    ...(createdAt !== undefined
      ? {
          createdAt:
            checked<NonNullable<ActiveSession['createdAt']>>(createdAt),
        }
      : {}),
  };
}

//===================================================================

export function parseActiveSessionsResponse(
  value: unknown,
  context?: ApiResponseContext
): ActiveSessionsResponse {
  const record = requireRecord(value, 'active sessions response', context);

  return {
    sessions: parseArray(
      record.sessions,
      'sessions',
      parseActiveSession,
      context
    ),
  };
}

//===================================================================

export type HealthResponse = Readonly<{ status: string }>;

//===================================================================

export function parseHealthResponse(
  value: unknown,
  context?: ApiResponseContext
): HealthResponse {
  const record = requireRecord(value, 'health response', context);

  requireFields(record, 'health response', { status: 'string' }, context);

  return checked<HealthResponse>({ status: record.status });
}
