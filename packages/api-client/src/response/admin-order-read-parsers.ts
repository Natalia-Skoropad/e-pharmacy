import type {
  AdminOrderListResponse,
  AdminOrderOption,
  AdminOrderOptionsResponse,
  AdminOrderProductSelection,
  AdminOrderRelation,
  AdminOrderRow,
  AdminOrderStatistics,
} from '@e-pharmacy/types/admin';

import type {
  CalendarDateString,
  ISODateTimeString,
} from '@e-pharmacy/types/primitives';

import { ApiError } from '../transport/api-error';

import { normalizePaginatedResponse } from './pagination';

//===================================================================

function invalid(): never {
  throw new ApiError('Invalid Admin Orders response.', {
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
  return typeof value === 'string' && value.trim() ? value : invalid();
}

//===================================================================

function id(value: unknown): string {
  const result = text(value);

  return /^[a-f\d]{24}$/i.test(result) ? result.toLowerCase() : invalid();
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

function positiveCount(value: unknown): number {
  const result = count(value);

  return result > 0 ? result : invalid();
}

//===================================================================

function choice<T extends string>(value: unknown, values: readonly T[]): T {
  return values.find((candidate) => candidate === value) ?? invalid();
}

//===================================================================

function date(value: unknown): ISODateTimeString {
  const result = text(value);
  const parsed = new Date(result);

  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === result
    ? (result as ISODateTimeString)
    : invalid();
}

//===================================================================

function calendarDate(value: unknown): CalendarDateString {
  const result = text(value);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) return invalid();

  const parsed = new Date(`${result}T00:00:00.000Z`);

  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === result
    ? (result as CalendarDateString)
    : invalid();
}

//===================================================================

function relation(value: unknown): AdminOrderRelation {
  const raw = record(value);
  const exists = bool(raw.exists);
  const canOpen = bool(raw.canOpen);

  if (canOpen && !exists) return invalid();

  return {
    id: id(raw.id),
    name: text(raw.name),
    exists,
    canOpen,

    ...(raw.photoUrl === undefined ? {} : { photoUrl: text(raw.photoUrl) }),
  };
}

//===================================================================

function productSelection(value: unknown): AdminOrderProductSelection {
  const raw = record(value);
  const multipleUnitPrices = bool(raw.multipleUnitPrices);
  const unitPrice = raw.unitPrice === null ? null : amount(raw.unitPrice);

  if (multipleUnitPrices !== (unitPrice === null)) return invalid();

  return {
    productId: id(raw.productId),
    quantity: positiveCount(raw.quantity),
    amount: amount(raw.amount),
    unitPrice,
    multipleUnitPrices,
  };
}

//===================================================================

function row(value: unknown): AdminOrderRow {
  const raw = record(value);
  const owner = raw.owner === null ? null : relation(raw.owner);
  const pharmacy = relation(raw.pharmacy);
  const client = relation(raw.client);

  // Missing current references must never become navigable.
  if (owner && (!owner.exists || !pharmacy.exists)) return invalid();

  return {
    id: id(raw.id),
    orderNumber: text(raw.orderNumber),
    createdAt: date(raw.createdAt),

    status: choice(raw.status, [
      'new',
      'in_progress',
      'successful',
      'rejected',
    ]),

    createdByType: choice(raw.createdByType, ['client', 'manager']),
    paymentMethod: choice(raw.paymentMethod, ['cash', 'bank_transfer']),
    deliveryMethod: choice(raw.deliveryMethod, ['pickup', 'postal_delivery']),
    totalItems: positiveCount(raw.totalItems),
    totalPrice: amount(raw.totalPrice),
    currency: choice(raw.currency, ['₴']),

    ...(raw.clientComment === undefined
      ? {}
      : {
          clientComment:
            typeof raw.clientComment === 'string'
              ? raw.clientComment
              : invalid(),
        }),

    ...(raw.rejectedByType === undefined
      ? {}
      : {
          rejectedByType: choice(raw.rejectedByType, [
            'client',
            'manager',
          ] as const),
        }),

    owner,
    pharmacy,
    client,

    ...(raw.productSelection === undefined
      ? {}
      : { productSelection: productSelection(raw.productSelection) }),
  };
}

//===================================================================

function statistics(value: unknown): AdminOrderStatistics {
  const raw = record(value);

  function group(value: unknown) {
    const item = record(value);

    return { count: count(item.count), amount: amount(item.amount) };
  }

  return {
    new: group(raw.new),
    in_progress: group(raw.in_progress),
    successful: group(raw.successful),
    rejected: group(raw.rejected),
  };
}

//===================================================================

function pagination<T extends { id: string }>(
  value: unknown,
  normalizeItem: (item: unknown) => T
) {
  const result = normalizePaginatedResponse(value, { normalizeItem });

  if (!result.success) return invalid();

  const { data } = result;

  if (
    ![data.page, data.perPage, data.total, data.totalPages].every(
      Number.isSafeInteger
    ) ||
    new Set(data.items.map((item) => item.id)).size !== data.items.length
  )
    return invalid();

  return data;
}

//===================================================================

export function parseAdminOrderListResponse(
  value: unknown
): AdminOrderListResponse {
  const raw = record(value);
  const page = pagination(raw, row);
  const stats = statistics(raw.statistics);

  if (
    ![20, 50, 100].includes(page.perPage) ||
    page.total >
      Object.values(stats).reduce((sum, group) => sum + group.count, 0) ||
    !Array.isArray(raw.availableOrderDates)
  )
    return invalid();

  const availableOrderDates = raw.availableOrderDates.map(calendarDate);

  const earliestCreatedAt =
    raw.earliestCreatedAt === null ? null : calendarDate(raw.earliestCreatedAt);

  // The date calendar is broader than the filtered table; an empty table
  // may legitimately retain dates and nonzero statistics.
  if (
    earliestCreatedAt !== (availableOrderDates[0] ?? null) ||
    availableOrderDates.some(
      (day, index) => index > 0 && day <= availableOrderDates[index - 1]!
    )
  )
    return invalid();

  return {
    ...page,
    statistics: stats,
    earliestCreatedAt,
    availableOrderDates,
  };
}

//===================================================================

function option(value: unknown): AdminOrderOption {
  const raw = record(value);
  const photoUrl = raw.photoUrl === undefined ? undefined : text(raw.photoUrl);

  if (photoUrl !== undefined && photoUrl.length > 4096) return invalid();

  return {
    id: id(raw.id),
    label: text(raw.label),

    ...(photoUrl === undefined ? {} : { photoUrl }),
  };
}

//===================================================================

export function parseAdminOrderOptionsResponse(
  value: unknown
): AdminOrderOptionsResponse {
  const raw = record(value);
  const page = pagination(raw, option);

  if (page.perPage > 50) return invalid();

  return {
    ...page,

    selected: raw.selected === null ? null : option(raw.selected),
  };
}
