import type {
  AdminProductOption,
  AdminProductListItem,
  AdminProductListResponse,
  AdminProductOptionsResponse,
  AdminProductStatistics,
  AdminProductSales,
  AdminProductPharmacies,
  AdminProductPharmacyRow,
  AdminProductDetail,
  AdminProductStatusResponse,
  ProductStatus,
} from '@e-pharmacy/types/products';

import type { ISODateTimeString } from '@e-pharmacy/types/primitives';

import {
  requirePaginatedResponse,
  normalizePaginatedResponse,
} from './pagination';

import { parseProductCategoryReference } from './shared-dto-parsers';

//===================================================================

function invalid(): never {
  throw new TypeError('Invalid Admin Products read response.');
}

//===================================================================

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return invalid();

  return value as Record<string, unknown>;
}

//===================================================================
function text(value: unknown): string {
  return typeof value === 'string' ? value : invalid();
}

//===================================================================

function nonempty(value: unknown): string {
  const result = text(value);

  return result.trim() ? result : invalid();
}

//===================================================================

function id(value: unknown): string {
  const result = text(value);

  return /^[a-f\d]{24}$/i.test(result) ? result : invalid();
}

//===================================================================

function nullable<T>(value: unknown, read: (v: unknown) => T): T | null {
  return value === null ? null : read(value);
}

//===================================================================

function date(value: unknown): ISODateTimeString {
  const result = text(value);
  const parsed = new Date(result);

  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString() !== result)
    return invalid();

  return result as ISODateTimeString;
}

//===================================================================

function amount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : invalid();
}

//===================================================================

function count(value: unknown): number {
  const result = amount(value);

  return Number.isSafeInteger(result) ? result : invalid();
}

//===================================================================

function bool(value: unknown): boolean {
  return typeof value === 'boolean' ? value : invalid();
}

//===================================================================

function base(value: unknown): AdminProductOption {
  const row = record(value);
  const status = row.status;

  if (status !== 'new' && status !== 'active' && status !== 'blocked')
    return invalid();

  const imageUrl = nullable(row.imageUrl, nonempty);

  if (status === 'new' && imageUrl !== null) return invalid();

  const privatePhotoAvailable =
    row.privatePhotoAvailable === undefined
      ? undefined
      : bool(row.privatePhotoAvailable);

  if (privatePhotoAvailable && imageUrl !== null) return invalid();

  const category = nullable(row.category, (v) => {
    const c = parseProductCategoryReference(v);

    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      color: c.color,
      icon: c.icon,
    };
  });

  return {
    id: id(row.id),
    name: nonempty(row.name),
    article: nullable(row.article, nonempty),
    category,
    status,

    ...(row.hasUnpublishedChanges === undefined
      ? {}
      : { hasUnpublishedChanges: bool(row.hasUnpublishedChanges) }),

    imageUrl,

    ...(privatePhotoAvailable === undefined ? {} : { privatePhotoAvailable }),

    createdAt: date(row.createdAt),
    updatedAt: date(row.updatedAt),
  };
}

//===================================================================

function scopeInventory(value: unknown) {
  const row = record(value);

  const result = {
    pharmaciesCount: count(row.pharmaciesCount),
    stockQuantity: amount(row.stockQuantity),
    reservedQuantity: amount(row.reservedQuantity),
    availableQuantity: amount(row.availableQuantity),
    price: nullable(row.price, amount),
  };

  if (
    result.reservedQuantity + result.availableQuantity !==
    result.stockQuantity
  )
    return invalid();

  return result;
}

//===================================================================

function listItem(
  value: unknown
): Omit<AdminProductListItem, 'scopeInventory'> {
  const row = record(value);

  const result = {
    ...base(row),

    rating: amount(row.rating),
    reviewsCount: count(row.reviewsCount),
    pharmaciesCount: count(row.pharmaciesCount),
    ownersCount: count(row.ownersCount),
    requestsCount: count(row.requestsCount),
    stockQuantity: amount(row.stockQuantity),
    reservedQuantity: amount(row.reservedQuantity),
    pharmaciesWithStock: count(row.pharmaciesWithStock),
    invalidBalances: count(row.invalidBalances),
    newOrders: count(row.newOrders),
    inProgressOrders: count(row.inProgressOrders),
    eligibleForDeactivation: bool(row.eligibleForDeactivation),
    lastSuccessfulOrderAt: nullable(row.lastSuccessfulOrderAt, date),
    lastAddedToPharmacyAt: nullable(row.lastAddedToPharmacyAt, date),
  };

  if (
    result.rating > 5 ||
    result.pharmaciesWithStock > result.pharmaciesCount ||
    result.invalidBalances > result.pharmaciesCount ||
    result.reservedQuantity > result.stockQuantity ||
    result.eligibleForDeactivation !==
      (result.status === 'active' &&
        result.stockQuantity === 0 &&
        result.reservedQuantity === 0 &&
        result.invalidBalances === 0 &&
        result.newOrders === 0 &&
        result.inProgressOrders === 0)
  )
    return invalid();

  return result;
}

//===================================================================

export function parseAdminProductListResponse(
  value: unknown
): AdminProductListResponse {
  return requirePaginatedResponse(
    normalizePaginatedResponse(value, {
      normalizeItem: (item) => ({
        ...listItem(item),

        scopeInventory: scopeInventory(record(item).scopeInventory),
      }),
    })
  );
}

//===================================================================

export function parseAdminProductOptionsResponse(
  value: unknown
): AdminProductOptionsResponse {
  return requirePaginatedResponse(
    normalizePaginatedResponse(value, { normalizeItem: base })
  );
}

//===================================================================

export function parseAdminProductStatistics(
  value: unknown
): AdminProductStatistics {
  const row = record(value);

  const result = {
    total: count(row.total),
    new: count(row.new),
    active: count(row.active),
    blocked: count(row.blocked),
  };

  if (result.total !== result.new + result.active + result.blocked)
    return invalid();

  return result;
}

//===================================================================

function file(value: unknown) {
  const row = record(value);
  const size = count(row.size);

  if (size === 0) return invalid();

  return { name: nonempty(row.name), type: nonempty(row.type), size };
}

//===================================================================

export function parseAdminProductDetail(value: unknown): AdminProductDetail {
  const row = record(value);

  if (
    !Array.isArray(row.additionalFiles) ||
    !Array.isArray(row.missingActivationFields)
  )
    return invalid();

  const result = {
    ...listItem(row),

    categoryId: nullable(row.categoryId, id),
    sourceRequestId: nullable(row.sourceRequestId, id),
    canEdit: bool(row.canEdit),

    hasUnpublishedChanges:
      row.hasUnpublishedChanges === undefined
        ? false
        : bool(row.hasUnpublishedChanges),

    publishedName:
      row.publishedName === undefined
        ? nonempty(row.name)
        : nonempty(row.publishedName),

    unpublishedSections:
      row.unpublishedSections === undefined
        ? []
        : Array.isArray(row.unpublishedSections)
          ? row.unpublishedSections.map((section: unknown) => {
              if (
                section !== 'Product data' &&
                section !== 'Characteristics' &&
                section !== 'About product'
              )
                return invalid();
              return section;
            })
          : invalid(),

    publishedValues: nullable(row.publishedValues ?? null, (value) => {
      const published = record(value);
      const categoryId = id(published.categoryId);

      const category = nullable(published.category, (raw) => {
        const c = parseProductCategoryReference(raw);

        return {
          id: c.id,
          name: c.name,
          slug: c.slug,
          color: c.color,
          icon: c.icon,
        };
      });

      if (category && category.id !== categoryId) return invalid();

      return {
        name: nonempty(published.name),
        article: nonempty(published.article),
        categoryId,
        category,
        brand: nullable(published.brand, text),
        series: nullable(published.series, text),
        manufacturer: nullable(published.manufacturer, text),
        releaseForm: nullable(published.releaseForm, text),
        activeIngredients: nullable(published.activeIngredients, text),
        activeIngredientCount: nullable(published.activeIngredientCount, text),
        description: nullable(published.description, text),

        productImage: nullable(published.productImage, (v) => ({
          ...file(v),

          mediaId: id(record(v).mediaId),
        })),

        imageUrl: nullable(published.imageUrl, text),
      };
    }),

    canDelete: bool(row.canDelete),
    hasDeleteDependencies: bool(row.hasDeleteDependencies),

    statusActivity: nullable(row.statusActivity, (value) => {
      const activity = record(value);

      const status = (v: unknown): ProductStatus =>
        v === 'new' || v === 'active' || v === 'blocked' ? v : invalid();

      return {
        created: bool(activity.created),
        before: nullable(activity.before, status),
        after: status(activity.after),
        actorName: nonempty(activity.actorName),
        reason: nullable(activity.reason, text),
        createdAt: date(activity.createdAt),
      };
    }),

    customCategory: nullable(row.customCategory, text),
    description: nullable(row.description, text),
    brand: nullable(row.brand, text),
    series: nullable(row.series, text),
    manufacturer: nullable(row.manufacturer, text),
    releaseForm: nullable(row.releaseForm, text),
    activeIngredients: nullable(row.activeIngredients, text),
    activeIngredientCount: nullable(row.activeIngredientCount, text),
    noteForAdmin: nullable(row.noteForAdmin, text),

    productImage: nullable(row.productImage, (v) => ({
      ...file(v),

      mediaId: id(record(v).mediaId),
    })),

    additionalFiles: row.additionalFiles.map((v: unknown) => ({
      ...file(v),

      documentId: id(record(v).documentId),
    })),

    createdBy: nullable(row.createdBy, id),
    updatedBy: nullable(row.updatedBy, id),
    lastStockMovementAt: nullable(row.lastStockMovementAt, date),
    missingActivationFields: row.missingActivationFields.map(nonempty),
  };

  if (result.category && result.category.id !== result.categoryId)
    return invalid();

  return result;
}

//===================================================================

export function parseAdminProductStatusResponse(
  value: unknown
): AdminProductStatusResponse {
  const row = record(value);

  if (row.status !== 'active' && row.status !== 'blocked') return invalid();

  return { id: id(row.id), status: row.status, updatedAt: date(row.updatedAt) };
}

//===================================================================

export function parseAdminProductSales(value: unknown): AdminProductSales {
  const raw = record(value);
  const groupBy = raw.groupBy;

  if (
    raw.currency !== '₴' ||
    (groupBy !== 'day' && groupBy !== 'month') ||
    !Array.isArray(raw.points) ||
    raw.points.length > 366
  )
    return invalid();

  const points = raw.points.map((value) => {
    const point = record(value);
    const key = text(point.key);
    const pattern = groupBy === 'day' ? /^\d{4}-\d{2}-\d{2}$/ : /^\d{4}-\d{2}$/;

    if (!pattern.test(key)) return invalid();

    const day = groupBy === 'day' ? key : `${key}-01`;
    const parsed = new Date(`${day}T00:00:00.000Z`);

    if (
      !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== day
    )
      return invalid();

    return {
      key,
      label: nonempty(point.label),
      quantity: count(point.quantity),
      amount: amount(point.amount),
    };
  });

  if (
    points.some(
      (point, index) => index > 0 && point.key <= points[index - 1].key
    )
  )
    return invalid();

  return { currency: '₴', groupBy, points };
}

//===================================================================

export function parseAdminProductPharmacies(
  value: unknown
): AdminProductPharmacies {
  const raw = record(value);

  const result = requirePaginatedResponse(
    normalizePaginatedResponse(raw, {
      normalizeItem: (value): AdminProductPharmacyRow => {
        const row = record(value);
        const { status, reviewState, blockSource } = row;

        if (
          status !== 'new' &&
          status !== 'on_verification' &&
          status !== 'active' &&
          status !== 'on_moderation' &&
          status !== 'on_reactivation' &&
          status !== 'blocked'
        )
          return invalid();

        if (
          reviewState !== null &&
          reviewState !== 'pending' &&
          reviewState !== 'changes_requested'
        )
          return invalid();

        if (
          blockSource !== null &&
          blockSource !== 'owner_deactivated' &&
          blockSource !== 'admin_blocked'
        )
          return invalid();

        return {
          id: id(row.id),
          ownerId: id(row.ownerId),
          ownerName: nullable(row.ownerName, nonempty),
          ownerPictureUrl: nullable(row.ownerPictureUrl, nonempty),
          name: nonempty(row.name),
          imageUrl: nullable(row.imageUrl, nonempty),
          status,
          reviewState,
          blockSource,
          addedAt: date(row.addedAt),
          lastPriceUpdate: nullable(row.lastPriceUpdate, date),

          ...(row.lastPriceUpdateReconstructed !== undefined
            ? {
                lastPriceUpdateReconstructed: bool(
                  row.lastPriceUpdateReconstructed
                ),
              }
            : {}),

          price: amount(row.price),
          stock: count(row.stock),
          reserved: count(row.reserved),
          available: count(row.available),
          sellable: bool(row.sellable),
        };
      },
    })
  );

  const options = record(raw.filterOptions);

  if (!Array.isArray(options.dates) || !Array.isArray(options.locations))
    return invalid();

  const dates = options.dates.map((value) => {
    const day = text(value);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return invalid();

    const parsed = new Date(`${day}T00:00:00.000Z`);

    if (
      !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== day
    )
      return invalid();

    return day;
  });

  const locations = options.locations.map((value) => {
    const location = record(value);

    return {
      region: nonempty(location.region),
      settlement: text(location.settlement),
    };
  });

  return { ...result, filterOptions: { dates, locations } };
}
