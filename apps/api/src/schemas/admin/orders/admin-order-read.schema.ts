import { z } from 'zod';

import {
  calendarDateSchema,
  isDateRangeOrdered,
} from '../../shared/date.schema';

import { mongoIdSchema } from '../../shared/id.schema';

import type {
  DeliveryMethod,
  OrderCreatedByType,
  OrderStatus,
  PaymentMethod,
} from '../../../types/orders/order';

//===============================================================

// Keep the backend domain boundary: these values agree with the existing
// Order domain types and legacy order schema, without importing UI packages.
const statusValues = [
  'new',
  'in_progress',
  'successful',
  'rejected',
] as const satisfies readonly OrderStatus[];

const deliveryValues = [
  'pickup',
  'postal_delivery',
] as const satisfies readonly DeliveryMethod[];

const paymentValues = [
  'cash',
  'bank_transfer',
] as const satisfies readonly PaymentMethod[];

const createdByValues = [
  'client',
  'manager',
] as const satisfies readonly OrderCreatedByType[];

//===============================================================

const orderId = mongoIdSchema.transform((value) => value.toLowerCase());

//===============================================================

// Do not coerce arrays, empty strings, booleans, scientific notation, or
// duplicate query keys (Express represents repeated keys as arrays).
const decimalQuery = z.union([
  z.number(),
  z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number),
]);

//===============================================================

const page = decimalQuery.pipe(z.number().int().min(1).max(10000)).default(1);

//===============================================================

const scopeFields = {
  scope: z.enum(['global', 'owner', 'pharmacy', 'product', 'client']),
  scopeId: orderId.optional(),
  ownerId: orderId.optional(),
  pharmacyId: orderId.optional(),
  clientId: orderId.optional(),
  orderId: orderId.optional(),

  // Exact discrete number, not a substring or a regular expression. Accept
  // legacy alphanumeric/hyphen numbers as well as current EP-* numbers.
  orderNumber: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,79}$/)
    .optional(),

  dateFrom: calendarDateSchema.optional(),
  dateTo: calendarDateSchema.optional(),
  status: z.enum(statusValues).optional(),
  deliveryMethod: z.enum(deliveryValues).optional(),
  paymentMethod: z.enum(paymentValues).optional(),
  createdByType: z.enum(createdByValues).optional(),
};

//===============================================================

type ScopeFields = z.output<z.ZodObject<typeof scopeFields>>;

//===============================================================

function validateScope(query: ScopeFields, ctx: z.RefinementCtx) {
  const invalid = (field: keyof ScopeFields, message: string) =>
    ctx.addIssue({ code: 'custom', path: [field], message });

  if (query.scope === 'global' ? query.scopeId !== undefined : !query.scopeId) {
    invalid(
      'scopeId',
      'Global scope has no parent; other scopes require a parent ID.'
    );
  }

  if (
    (query.scope === 'owner' || query.scope === 'pharmacy') &&
    query.ownerId
  ) {
    invalid('ownerId', 'The fixed parent cannot be overridden.');
  }

  if (query.scope === 'pharmacy' && query.pharmacyId) {
    invalid('pharmacyId', 'The fixed pharmacy cannot be overridden.');
  }

  if (query.scope === 'client' && query.clientId) {
    invalid('clientId', 'The fixed client cannot be overridden.');
  }

  if (query.pharmacyId && query.scope !== 'owner' && !query.ownerId) {
    invalid('pharmacyId', 'Select an owner before filtering by pharmacy.');
  }

  if (query.orderId && query.orderNumber) {
    invalid('orderNumber', 'Select an order by ID or number, not both.');
  }

  if (!isDateRangeOrdered(query.dateFrom, query.dateTo)) {
    invalid('dateTo', 'Start date must be earlier than or equal to end date.');
  }

  if (query.scope === 'product') {
    for (const field of [
      'deliveryMethod',
      'paymentMethod',
      'createdByType',
    ] as const) {
      if (query[field] !== undefined) {
        invalid(field, 'This filter is not available in product scope.');
      }
    }
  }
}

//===============================================================

export const adminOrderListQuerySchema = z
  .strictObject({
    ...scopeFields,
    page,

    perPage: decimalQuery
      .pipe(z.number().int())
      .refine(
        (value) => [20, 50, 100].includes(value),
        'Rows per page must be 20, 50 or 100.'
      )
      .default(20),
  })
  .superRefine(validateScope);

//===============================================================

export const adminOrderOptionsQuerySchema = z
  .strictObject({
    ...scopeFields,
    kind: z.enum(['owner', 'pharmacy', 'client', 'order']),

    search: z
      .string()
      .refine(
        (value) => !/[\u0000-\u001f\u007f]/u.test(value),
        'Invalid search characters.'
      )
      .trim()
      .max(80)
      .optional(),

    selectedId: orderId.optional(),
    page,
    perPage: decimalQuery.pipe(z.number().int().min(1).max(50)).default(50),
  })
  .superRefine((query, ctx) => {
    validateScope(query, ctx);

    const unavailable =
      (query.kind === 'owner' &&
        (query.scope === 'owner' || query.scope === 'pharmacy')) ||
      (query.kind === 'pharmacy' &&
        (query.scope === 'pharmacy' ||
          (query.scope !== 'owner' && !query.ownerId))) ||
      (query.kind === 'client' && query.scope === 'client');

    if (unavailable) {
      ctx.addIssue({
        code: 'custom',
        path: ['kind'],
        message: 'This selector is not available in the selected scope.',
      });
    }
  });

//===============================================================

export const adminOrderParamsSchema = z.strictObject({ orderId });

//===============================================================

export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;

//===============================================================

export type AdminOrderOptionsQuery = z.infer<
  typeof adminOrderOptionsQuerySchema
>;

//===============================================================

export type AdminOrderScope = AdminOrderListQuery['scope'];
