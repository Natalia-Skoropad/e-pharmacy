import type {
  AdminClientComment,
  AdminClientDetailResponse,
  AdminClientOption,
  AdminClientOptionsResponse,
  AdminClientRegistryResponse,
  AdminClientRow,
  AdminProductClientRow,
  AdminProductClientsResponse,
} from '@e-pharmacy/types/admin';

import type { ProductStatus } from '@e-pharmacy/types/products';

import { ApiError } from '../transport/api-error';

import {
  normalizePaginatedResponse,
  requirePaginatedResponse,
} from './pagination';

//===================================================================

function invalid(): never {
  throw new ApiError('Invalid Admin Clients response.', {
    transportCode: 'INVALID_RESPONSE',
  });
}

//===================================================================

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : invalid();
}

//===================================================================

function text(value: unknown): string {
  return typeof value === 'string' ? value : invalid();
}

//===================================================================

function nullableText(value: unknown): string | null {
  return value === null ? null : text(value);
}

//===================================================================

function id(value: unknown): string {
  const result = text(value);

  return /^[a-f\d]{24}$/i.test(result) ? result : invalid();
}

//===================================================================

function date(value: unknown): string {
  const result = text(value);
  const parsed = new Date(result);

  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === result
    ? result
    : invalid();
}

//===================================================================

function calendarDate(value: unknown): string {
  const result = text(value);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) return invalid();

  const parsed = new Date(`${result}T00:00:00.000Z`);

  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === result
    ? result
    : invalid();
}

//===================================================================

function bool(value: unknown): boolean {
  return typeof value === 'boolean' ? value : invalid();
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

function option(value: unknown): AdminClientOption {
  const row = record(value);
  const name = text(row.name);
  const isDefault = bool(row.isDefault);
  const pharmacyName = nullableText(row.pharmacyName);

  if (!name.trim() || (!isDefault && pharmacyName !== null)) return invalid();

  return {
    id: id(row.id),
    name,
    isDefault,
    pharmacyName,
    photoUrl: nullableText(row.photoUrl),
  };
}

//===================================================================

function row(value: unknown): AdminClientRow {
  const raw = record(value);
  const base = option(raw);
  const status = raw.status;

  if (status !== 'active' && status !== 'blocked') return invalid();

  const email = text(raw.email);
  const phone = text(raw.phone);
  const address = text(raw.address);
  const pharmacyId = raw.pharmacyId === null ? null : id(raw.pharmacyId);

  if (
    (base.isDefault && (email || phone || address)) ||
    (!base.isDefault && pharmacyId !== null)
  )
    return invalid();

  return {
    ...base,
    status,
    email,
    phone,
    address,
    pharmacyId,
    createdAt: date(raw.createdAt),
    firstOrderAt: raw.firstOrderAt === null ? null : date(raw.firstOrderAt),
    successfulOrdersCount: count(raw.successfulOrdersCount),
    successfulOrdersAmount: amount(raw.successfulOrdersAmount),
  };
}

//===================================================================

function parseRegistry<T extends AdminClientRow>(
  value: unknown,
  normalizeItem: (value: unknown) => T
) {
  const raw = record(value);

  const pagination = requirePaginatedResponse(
    normalizePaginatedResponse(raw, { normalizeItem })
  );

  const stats = record(raw.statistics);

  const statistics = {
    total: count(stats.total),
    active: count(stats.active),
    blocked: count(stats.blocked),
  };

  if (
    statistics.total !== statistics.active + statistics.blocked ||
    pagination.total > statistics.total ||
    !Array.isArray(raw.availableClientAddedDates)
  )
    return invalid();

  const availableClientAddedDates =
    raw.availableClientAddedDates.map(calendarDate);

  if (
    new Set(availableClientAddedDates).size !== availableClientAddedDates.length
  )
    return invalid();

  return {
    ...pagination,

    statistics,
    availableClientAddedDates,

    earliestCreatedAt:
      raw.earliestCreatedAt === null
        ? null
        : calendarDate(raw.earliestCreatedAt),
  };
}

//===================================================================

export function parseAdminClientRegistryResponse(
  value: unknown
): AdminClientRegistryResponse {
  return parseRegistry(value, row);
}

//===================================================================

export function parseAdminProductClientsResponse(
  value: unknown
): AdminProductClientsResponse {
  const raw = record(value);

  const { earliestCreatedAt, availableClientAddedDates, ...result } =
    parseRegistry(
      {
        ...raw,
        earliestCreatedAt: raw.earliestFirstOrderDate,
        availableClientAddedDates: raw.availableFirstOrderDates,
      },

      (value): AdminProductClientRow => {
        const result = row(value);
        const item = record(value);
        const productQuantity = count(item.productQuantity);
        const lastOrderAt = date(item.lastOrderAt);

        if (
          !result.firstOrderAt ||
          result.successfulOrdersCount < 1 ||
          productQuantity < result.successfulOrdersCount ||
          lastOrderAt < result.firstOrderAt
        )
          return invalid();

        return { ...result, productQuantity, lastOrderAt };
      }
    );

  // Product buyers have exactly one row per account and a closed page-size
  // contract. Do not render misleading duplicate buyers or invalid statistics.
  if (
    ![20, 50, 100].includes(result.perPage) ||
    new Set(result.items.map((item) => item.id.toLowerCase())).size !==
      result.items.length ||
    (result.statistics.total === 0) !== (earliestCreatedAt === null) ||
    (result.total > 0 && availableClientAddedDates.length === 0) ||
    availableClientAddedDates.some(
      (day, index) =>
        earliestCreatedAt === null ||
        day < earliestCreatedAt ||
        (index > 0 && day <= availableClientAddedDates[index - 1]!)
    )
  )
    return invalid();

  return {
    ...result,
    earliestFirstOrderDate: earliestCreatedAt,
    availableFirstOrderDates: availableClientAddedDates,
  };
}

//===================================================================

export function parseAdminClientOptionsResponse(
  value: unknown
): AdminClientOptionsResponse {
  return requirePaginatedResponse(
    normalizePaginatedResponse(value, { normalizeItem: option })
  );
}

//===================================================================

export function parseAdminClientDetailResponse(
  value: unknown
): AdminClientDetailResponse {
  const raw = record(value);
  const account = record(raw.client);

  const client = {
    ...row(account),

    revision: date(account.revision),
    statusReason: nullableText(account.statusReason),
  };

  const permissions = record(raw.access);

  const access = {
    canView: bool(permissions.canView),
    canEdit: bool(permissions.canEdit),
    canChangeStatus: bool(permissions.canChangeStatus),
    canViewActivity: bool(permissions.canViewActivity),
    canViewOwners: bool(permissions.canViewOwners),
    canViewPharmacies: bool(permissions.canViewPharmacies),
    canViewProducts: bool(permissions.canViewProducts),
  };

  if (
    !access.canView ||
    access.canChangeStatus !== (access.canEdit && !client.isDefault) ||
    (client.isDefault && client.statusReason !== null)
  )
    return invalid();

  return { client, access };
}

//===================================================================

// Historical purchases retain their snapshot even if the global product is gone.
function purchasedCategory(value: unknown) {
  const raw = record(value);
  const slug = text(raw.slug);

  if (slug.length > 100 || !/^[a-z]+(?:_[a-z]+)*$/.test(slug)) return invalid();

  return {
    ...(raw.id === undefined ? {} : { id: id(raw.id) }),

    name: text(raw.name),
    slug,
  };
}

//===================================================================

function purchasedProductStatus(value: unknown): ProductStatus | null {
  return value === null ||
    value === 'new' ||
    value === 'active' ||
    value === 'blocked'
    ? value
    : invalid();
}

//===================================================================

export function parseAdminClientProductsResponse(value: unknown) {
  const raw = record(value);

  const pagination = requirePaginatedResponse(
    normalizePaginatedResponse(raw, {
      normalizeItem(value) {
        const item = record(value);
        const status = purchasedProductStatus(item.currentStatus);
        const exists = bool(item.currentProductExists);

        if (exists !== (status !== null)) return invalid();

        const hasUnpublishedChanges =
          item.hasUnpublishedChanges === undefined
            ? undefined
            : bool(item.hasUnpublishedChanges);

        if (hasUnpublishedChanges && status !== 'active') return invalid();

        const productId = id(item.productId);

        if (id(item.id) !== productId) return invalid();

        return {
          id: productId,
          productId,
          firstOrderDate: date(item.firstOrderDate),
          photoUrl: nullableText(item.photoUrl),
          article: text(item.article),
          name: text(item.name),

          category:
            item.category === undefined
              ? undefined
              : purchasedCategory(item.category),

          quantity: count(item.quantity),
          totalAmount: amount(item.totalAmount),
          ordersCount: count(item.ordersCount),
          currentProductExists: exists,
          currentStatus: status,

          ...(hasUnpublishedChanges === undefined
            ? {}
            : { hasUnpublishedChanges }),
        };
      },
    })
  );

  if (
    !Array.isArray(raw.categories) ||
    !Array.isArray(raw.availableFirstOrderDates)
  )
    return invalid();

  return {
    ...pagination,
    categories: raw.categories.map(purchasedCategory),

    earliestCreatedAt:
      raw.earliestCreatedAt === null
        ? null
        : calendarDate(raw.earliestCreatedAt),

    availableFirstOrderDates: raw.availableFirstOrderDates.map(calendarDate),
  };
}

//===================================================================

function parseAdminClientComment(
  value: unknown,
  clientId: string
): AdminClientComment {
  const row = record(value);
  const author = record(row.author);
  const commentText = text(row.text);
  const displayName = text(author.displayName);
  const target = id(row.clientId);
  const pictureUrl = author.pictureUrl;

  if (
    target.toLowerCase() !== clientId.toLowerCase() ||
    !commentText.trim() ||
    commentText.length > 1000 ||
    !displayName.trim() ||
    (pictureUrl !== undefined &&
      (typeof pictureUrl !== 'string' || !pictureUrl.trim()))
  )
    return invalid();

  return {
    id: id(row.id),
    clientId: target,
    text: commentText,
    createdAt: date(row.createdAt),

    author: {
      userId: id(author.userId),
      displayName,

      ...(typeof pictureUrl === 'string' ? { pictureUrl } : {}),
    },
  };
}

//===================================================================

export function parseAdminClientCommentsResponse(
  value: unknown,
  clientId: string
) {
  const row = record(value);

  if (!Array.isArray(row.comments)) return invalid();

  return {
    comments: row.comments.map((comment: unknown) =>
      parseAdminClientComment(comment, clientId)
    ),
  };
}

//===================================================================

export function parseAdminClientCommentResponse(
  value: unknown,
  clientId: string
) {
  return { comment: parseAdminClientComment(record(value).comment, clientId) };
}
