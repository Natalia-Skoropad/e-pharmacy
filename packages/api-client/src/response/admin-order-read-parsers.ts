import type {
  AdminOrderBankDetails,
  AdminOrderDeliveryResponse,
  AdminOrderPaymentResponse,
  AdminOrderDetailItem,
  AdminOrderDetailResponse,
  AdminOrderListResponse,
  AdminOrderOption,
  AdminOrderOptionsResponse,
  AdminOrderProductSelection,
  AdminOrderRelation,
  AdminOrderRow,
  AdminOrderStatistics,
} from '@e-pharmacy/types/admin';

import type { ISODateTimeString } from '@e-pharmacy/types/primitives';

import { ApiError } from '../transport/api-error';

import { normalizePaginatedResponse } from './pagination';
import { readOrderCalendar } from './order-calendar';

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

function coreRow(value: unknown): Omit<AdminOrderRow, 'productSelection'> {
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
  };
}

//===================================================================

function row(value: unknown): AdminOrderRow {
  const raw = record(value);

  if (raw.productSelection !== undefined && raw.clientComment !== undefined)
    return invalid();

  return {
    ...coreRow(raw),

    ...(raw.productSelection === undefined
      ? {}
      : { productSelection: productSelection(raw.productSelection) }),
  };
}

//===================================================================

function detailItem(
  value: unknown,
  orderId: string,
  index: number
): AdminOrderDetailItem {
  const raw = record(value);
  const lineId = text(raw.id);
  const exists = bool(raw.exists);
  const canOpen = bool(raw.canOpen);

  if (canOpen && !exists) return invalid();

  const category =
    raw.category === undefined ? undefined : record(raw.category);

  const rating = raw.rating === undefined ? undefined : amount(raw.rating);

  if (rating !== undefined && rating > 5) return invalid();

  return {
    id: lineId === `${orderId}-line-${index + 1}` ? lineId : id(lineId),
    productId: id(raw.productId),
    name: text(raw.name),
    article: text(raw.article),
    quantity: positiveCount(raw.quantity),
    unitPrice: amount(raw.unitPrice),
    totalPrice: amount(raw.totalPrice),
    exists,
    canOpen,

    ...(raw.imageUrl === undefined ? {} : { imageUrl: text(raw.imageUrl) }),
    ...(rating === undefined ? {} : { rating }),

    ...(raw.reviewsCount === undefined
      ? {}
      : { reviewsCount: count(raw.reviewsCount) }),

    ...(category === undefined
      ? {}
      : {
          category: {
            ...(category.id === undefined ? {} : { id: id(category.id) }),

            name: text(category.name),
            slug: text(category.slug),

            ...(category.icon === undefined
              ? {}
              : { icon: text(category.icon) }),
          },
        }),
  };
}

//===================================================================

export function parseAdminOrderDetailResponse(
  value: unknown
): AdminOrderDetailResponse {
  const raw = record(value);
  const order = coreRow(raw);

  if (!Array.isArray(raw.items) || !raw.items.length) return invalid();

  const items = Array.from(raw.items, (item, index) =>
    detailItem(item, order.id, index)
  );

  if (new Set(items.map((item) => item.id)).size !== items.length)
    return invalid();

  // Only rejected orders carry the rejection metadata. Preserve historical
  // amounts without calculating new totals or requiring live product data.
  if (
    order.status !== 'rejected' &&
    (raw.rejectionReason !== undefined ||
      raw.rejectionReasonCode !== undefined ||
      raw.rejectedAt !== undefined)
  )
    return invalid();

  return {
    ...order,
    items,

    ...(raw.rejectionReason === undefined
      ? {}
      : { rejectionReason: text(raw.rejectionReason) }),

    ...(raw.rejectionReasonCode === undefined
      ? {}
      : { rejectionReasonCode: text(raw.rejectionReasonCode) }),

    ...(raw.rejectedAt === undefined
      ? {}
      : { rejectedAt: date(raw.rejectedAt) }),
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

  // An empty filtered table may legitimately retain nonzero calendar days.
  const calendar = readOrderCalendar(
    raw.earliestCreatedAt,
    raw.availableOrderDates
  );

  if (!calendar) return invalid();

  return {
    ...page,
    statistics: stats,
    ...calendar,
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

//===================================================================

// Explicit property allowlists preserve partial historical snapshots without
// ever forwarding arbitrary model properties.
function snapshotFields<K extends string>(
  value: unknown,
  fields: readonly K[]
): Partial<Record<K, string>> {
  const raw = record(value);
  const result: Partial<Record<K, string>> = {};

  for (const field of fields) {
    if (raw[field] !== undefined) result[field] = text(raw[field]);
  }

  return result;
}

//===================================================================

export function parseAdminOrderDeliveryResponse(
  value: unknown
): AdminOrderDeliveryResponse {
  const raw = record(value);
  const base = { id: id(raw.id) };
  const method = choice(raw.method, ['pickup', 'postal_delivery'] as const);

  if (method === 'pickup') {
    if (raw.recipient !== undefined) return invalid();

    return {
      ...base,
      method,

      pickup: snapshotFields(raw.pickup, [
        'phone',
        'email',
        'workingHours',
        'address',
      ]),
    };
  }

  if (raw.pickup !== undefined) return invalid();

  return {
    ...base,
    method,
    recipient: snapshotFields(raw.recipient, ['name', 'phone', 'address']),
  };
}

//===================================================================

export function parseAdminOrderPaymentResponse(
  value: unknown
): AdminOrderPaymentResponse {
  const raw = record(value);
  const base = { id: id(raw.id) };
  const method = choice(raw.method, ['cash', 'bank_transfer'] as const);

  const state = choice(raw.bankDetailsState, [
    'not_applicable',
    'restricted',
    'unavailable',
    'available',
  ] as const);

  if (
    (method === 'cash') !== (state === 'not_applicable') ||
    (state === 'available') !== (raw.bankDetails !== undefined)
  )
    return invalid();

  if (state !== 'available')
    return { ...base, method, bankDetailsState: state };

  const bankDetails: AdminOrderBankDetails = snapshotFields(raw.bankDetails, [
    'recipientName',
    'taxId',
    'iban',
    'bankName',
    'paymentPurpose',
    'receiptEmail',
  ]);

  if (!Object.keys(bankDetails).length) return invalid();

  return { ...base, method, bankDetailsState: state, bankDetails };
}
