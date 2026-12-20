import {
  ADMIN_ORDER_SCOPES,
  ADMIN_ORDER_OPTION_KINDS,
  ADMIN_ORDER_LIST_PER_PAGE_VALUES,
  ADMIN_ORDER_MAX_PAGE,
  DELIVERY_METHODS,
  ORDER_CREATED_BY_TYPES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
} from '@e-pharmacy/config/orders';

import type {
  AdminOrderListPerPage,
  AdminOrderListQuery,
  AdminOrderOptionsQuery,
} from '@e-pharmacy/types/admin';

import { isCalendarDateString } from '../dates';

//===================================================================

type QueryRecord = Record<string, unknown>;
type CommonQuery = Omit<AdminOrderListQuery, 'page' | 'perPage'>;

type NormalizedListQuery = AdminOrderListQuery &
  Readonly<{ page: number; perPage: AdminOrderListPerPage }>;

type NormalizedOptionsQuery = AdminOrderOptionsQuery &
  Readonly<{ page: number; perPage: number }>;

type QueryIssue = Readonly<{ field: string; message: string }>;

type QueryResult<T> =
  | Readonly<{ success: true; data: T }>
  | Readonly<{ success: false; issues: readonly QueryIssue[] }>;

//===================================================================

const COMMON_FIELDS = [
  'scope',
  'scopeId',
  'ownerId',
  'pharmacyId',
  'clientId',
  'orderId',
  'orderNumber',
  'dateFrom',
  'dateTo',
  'status',
  'deliveryMethod',
  'paymentMethod',
  'createdByType',
  'page',
  'perPage',
] as const;

//===================================================================

const OPTIONS_FIELDS = [
  ...COMMON_FIELDS,
  'kind',
  'search',
  'selectedId',
] as const;

//===================================================================

const ID_PATTERN = /^[a-f\d]{24}$/i;
const ORDER_NUMBER_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,79}$/;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/u;
const DECIMAL_PATTERN = /^[1-9]\d*$/;

//===================================================================

const MAX_SEARCH_LENGTH = 80;

//===================================================================

function failure(field: string, message: string): QueryResult<never> {
  return { success: false, issues: [{ field, message }] };
}

//===================================================================

// Preserve duplicates before normalization. Never use Object.fromEntries
// on URLSearchParams: doing so can silently discard a conflicting filter.
function readQueryRecord(
  input: unknown,
  allowedFields: readonly string[]
): QueryResult<QueryRecord> {
  const result: QueryRecord = Object.create(null);

  if (input instanceof URLSearchParams) {
    for (const [field, value] of input) {
      if (!allowedFields.includes(field))
        return failure('query', 'Unknown query parameter.');

      if (Object.hasOwn(result, field))
        return failure(field, 'Duplicate query parameter.');

      result[field] = value;
    }
  } else {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      (Object.getPrototypeOf(input) !== Object.prototype &&
        Object.getPrototypeOf(input) !== null)
    ) {
      return failure('query', 'Expected a query object.');
    }

    for (const field of Reflect.ownKeys(input)) {
      if (typeof field !== 'string' || !allowedFields.includes(field))
        return failure('query', 'Unknown query parameter.');

      const descriptor = Object.getOwnPropertyDescriptor(input, field);

      if (!descriptor || !('value' in descriptor))
        return failure(field, 'Invalid query parameter.');

      result[field] = descriptor.value;
    }
  }

  return { success: true, data: result };
}

//===================================================================

function enumValue<T extends string>(
  record: QueryRecord,
  field: string,
  values: readonly T[],
  issues: QueryIssue[],
  required = false
): T | undefined {
  const raw = record[field];

  if (raw === undefined && !required) return undefined;

  const value = values.find((option) => option === raw);

  if (value === undefined)
    issues.push({ field, message: 'Invalid query value.' });

  return value;
}

//===================================================================

function optionalText(
  record: QueryRecord,
  field: string,
  validate: (value: string) => boolean,
  issues: QueryIssue[],
  rejectControls = false
): string | undefined {
  const raw = record[field];

  if (raw === undefined) return undefined;

  if (
    typeof raw === 'string' &&
    !(rejectControls && CONTROL_CHARACTER_PATTERN.test(raw))
  ) {
    const trimmed = raw.trim();
    if (validate(trimmed)) return trimmed;
  }

  issues.push({ field, message: 'Invalid query value.' });

  return undefined;
}

//===================================================================

function optionalId(record: QueryRecord, field: string, issues: QueryIssue[]) {
  return optionalText(
    record,
    field,
    (value) => ID_PATTERN.test(value),
    issues
  )?.toLowerCase();
}

//===================================================================

function decimalValue(
  record: QueryRecord,
  field: string,
  defaultValue: number,
  maximum: number,
  issues: QueryIssue[]
): number {
  const raw = record[field];

  if (raw === undefined) return defaultValue;

  const candidate =
    typeof raw === 'string' && DECIMAL_PATTERN.test(raw) ? Number(raw) : raw;

  if (
    typeof candidate === 'number' &&
    Number.isSafeInteger(candidate) &&
    candidate >= 1 &&
    candidate <= maximum
  )
    return candidate;

  issues.push({ field, message: 'Invalid pagination value.' });

  return defaultValue;
}

//===================================================================

function parseCommon(
  record: QueryRecord,
  issues: QueryIssue[]
): CommonQuery | undefined {
  const scope = enumValue(record, 'scope', ADMIN_ORDER_SCOPES, issues, true);
  const scopeId = optionalId(record, 'scopeId', issues);
  const ownerId = optionalId(record, 'ownerId', issues);
  const pharmacyId = optionalId(record, 'pharmacyId', issues);
  const clientId = optionalId(record, 'clientId', issues);
  const orderId = optionalId(record, 'orderId', issues);

  const orderNumber = optionalText(
    record,
    'orderNumber',
    (value) => ORDER_NUMBER_PATTERN.test(value),
    issues
  );

  const dateFrom = optionalText(
    record,
    'dateFrom',
    isCalendarDateString,
    issues
  );

  const dateTo = optionalText(record, 'dateTo', isCalendarDateString, issues);
  const status = enumValue(record, 'status', ORDER_STATUSES, issues);

  const deliveryMethod = enumValue(
    record,
    'deliveryMethod',
    DELIVERY_METHODS,
    issues
  );

  const paymentMethod = enumValue(
    record,
    'paymentMethod',
    PAYMENT_METHODS,
    issues
  );

  const createdByType = enumValue(
    record,
    'createdByType',
    ORDER_CREATED_BY_TYPES,
    issues
  );

  if (!scope) return undefined;

  const query: CommonQuery = {
    scope,
    ...(scopeId !== undefined ? { scopeId } : {}),
    ...(ownerId !== undefined ? { ownerId } : {}),
    ...(pharmacyId !== undefined ? { pharmacyId } : {}),
    ...(clientId !== undefined ? { clientId } : {}),
    ...(orderId !== undefined ? { orderId } : {}),
    ...(orderNumber !== undefined ? { orderNumber } : {}),
    ...(dateFrom !== undefined ? { dateFrom } : {}),
    ...(dateTo !== undefined ? { dateTo } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(deliveryMethod !== undefined ? { deliveryMethod } : {}),
    ...(paymentMethod !== undefined ? { paymentMethod } : {}),
    ...(createdByType !== undefined ? { createdByType } : {}),
  };

  validateScope(query, issues);

  return query;
}

//===================================================================

// Only syntax and dependencies. Entity existence, actual ownership,
// permissions and literal regex escaping remain mandatory backend checks.
function validateScope(query: CommonQuery, issues: QueryIssue[]) {
  const invalid = (field: keyof CommonQuery, message: string) =>
    issues.push({ field, message });

  if (query.scope === 'global' ? query.scopeId !== undefined : !query.scopeId)
    invalid(
      'scopeId',
      'Global scope has no parent; other scopes require a parent ID.'
    );

  if ((query.scope === 'owner' || query.scope === 'pharmacy') && query.ownerId)
    invalid('ownerId', 'The fixed parent cannot be overridden.');

  if (query.scope === 'pharmacy' && query.pharmacyId)
    invalid('pharmacyId', 'The fixed pharmacy cannot be overridden.');

  if (query.scope === 'client' && query.clientId)
    invalid('clientId', 'The fixed client cannot be overridden.');

  if (query.pharmacyId && query.scope !== 'owner' && !query.ownerId)
    invalid('pharmacyId', 'Select an owner before filtering by pharmacy.');

  if (query.orderId && query.orderNumber)
    invalid('orderNumber', 'Select an order by ID or number, not both.');

  if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo)
    invalid('dateTo', 'Start date must be earlier than or equal to end date.');

  if (query.scope === 'product') {
    for (const field of [
      'deliveryMethod',
      'paymentMethod',
      'createdByType',
    ] as const) {
      if (query[field] !== undefined)
        invalid(field, 'This filter is not available in product scope.');
    }
  }
}

//===================================================================

export function parseAdminOrderListQuery(
  input: unknown
): QueryResult<NormalizedListQuery> {
  const record = readQueryRecord(input, COMMON_FIELDS);

  if (!record.success) return record;

  const issues: QueryIssue[] = [];
  const query = parseCommon(record.data, issues);

  const page = decimalValue(
    record.data,
    'page',
    1,
    ADMIN_ORDER_MAX_PAGE,
    issues
  );

  const requestedPerPage = decimalValue(
    record.data,
    'perPage',
    20,
    100,
    issues
  );

  const perPage = ADMIN_ORDER_LIST_PER_PAGE_VALUES.find(
    (value) => value === requestedPerPage
  );

  if (perPage === undefined)
    issues.push({
      field: 'perPage',
      message: 'Rows per page must be 20, 50 or 100.',
    });

  if (!query || perPage === undefined || issues.length)
    return { success: false, issues };

  return { success: true, data: { ...query, page, perPage } };
}

//===================================================================

export function parseAdminOrderOptionsQuery(
  input: unknown
): QueryResult<NormalizedOptionsQuery> {
  const record = readQueryRecord(input, OPTIONS_FIELDS);

  if (!record.success) return record;

  const issues: QueryIssue[] = [];
  const query = parseCommon(record.data, issues);

  const kind = enumValue(
    record.data,
    'kind',
    ADMIN_ORDER_OPTION_KINDS,
    issues,
    true
  );

  const search = optionalText(
    record.data,
    'search',
    (value) => value.length <= MAX_SEARCH_LENGTH,
    issues,
    true
  );

  const selectedId = optionalId(record.data, 'selectedId', issues);

  const page = decimalValue(
    record.data,
    'page',
    1,
    ADMIN_ORDER_MAX_PAGE,
    issues
  );

  const perPage = decimalValue(record.data, 'perPage', 50, 50, issues);

  if (query && kind) {
    const unavailable =
      (kind === 'owner' &&
        (query.scope === 'owner' || query.scope === 'pharmacy')) ||
      (kind === 'pharmacy' &&
        (query.scope === 'pharmacy' ||
          (query.scope !== 'owner' && !query.ownerId))) ||
      (kind === 'client' && query.scope === 'client');

    if (unavailable)
      issues.push({
        field: 'kind',
        message: 'This selector is not available in the selected scope.',
      });
  }

  if (!query || !kind || issues.length) return { success: false, issues };

  return {
    success: true,
    data: {
      ...query,

      kind,

      ...(search !== undefined ? { search } : {}),
      ...(selectedId !== undefined ? { selectedId } : {}),

      page,
      perPage,
    },
  };
}

//===================================================================

export function parseAdminOrderParams(
  input: unknown
): QueryResult<Readonly<{ orderId: string }>> {
  const record = readQueryRecord(input, ['orderId']);

  if (!record.success) return record;

  const issues: QueryIssue[] = [];
  const orderId = optionalId(record.data, 'orderId', issues);

  if (!orderId) {
    return issues.length
      ? { success: false, issues }
      : failure('orderId', 'Order ID is required.');
  }

  return { success: true, data: { orderId } };
}
