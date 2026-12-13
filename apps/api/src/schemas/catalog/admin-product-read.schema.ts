import { z } from 'zod';

import {
  mongoIdSchema,
  createPerPageSchema,
  normalizePaginationQuery,
  dateQuerySchema,
  calendarDateSchema,
  isDateRangeOrdered,
} from '../shared/index';

import { productCategorySlugSchema } from './product-category.schema';

//===============================================================

const filters = z.strictObject({
  search: z.string().trim().min(1).max(160).optional(),
  productId: mongoIdSchema.optional(),
  categoryId: mongoIdSchema.optional(),
  categorySlug: productCategorySlugSchema.optional(),
  ownerId: mongoIdSchema.optional(),
  rating: z.enum(['0-0.9', '1-1.9', '2-2.9', '3-3.9', '4-5']).optional(),
  status: z.enum(['new', 'active', 'blocked']).optional(),
  pharmacyId: mongoIdSchema.optional(),
  addedToPharmacies: z.enum(['added', 'not-added']).optional(),
  withoutStock: z.enum(['true', 'false']).optional(),
  withoutUnfinishedOrders: z.enum(['true', 'false']).optional(),
  eligibleForDeactivation: z.enum(['true', 'false']).optional(),
  createdFrom: dateQuerySchema,
  createdTo: dateQuerySchema,
  updatedFrom: dateQuerySchema,
  updatedTo: dateQuerySchema,
  lastSaleFrom: dateQuerySchema,
  lastSaleTo: dateQuerySchema,
});

//===============================================================

const paginated = (defaultValue: number) =>
  z.preprocess(
    normalizePaginationQuery,

    filters
      .extend({
        page: z.coerce.number().int().min(1).max(1000000).default(1),
        perPage: createPerPageSchema({ defaultValue, max: 100 }),
      })

      .refine(
        (q) =>
          isDateRangeOrdered(q.createdFrom, q.createdTo) &&
          isDateRangeOrdered(q.updatedFrom, q.updatedTo) &&
          isDateRangeOrdered(q.lastSaleFrom, q.lastSaleTo),
        'Start date must be earlier than or equal to end date.'
      )
  );

//===============================================================

export const adminProductListQuerySchema = paginated(20);

//===============================================================

export const adminProductStatisticsQuerySchema = z.strictObject({
  ownerId: mongoIdSchema.optional(),
  pharmacyId: mongoIdSchema.optional(),
});

//===============================================================

export type AdminProductStatisticsQuery = z.infer<
  typeof adminProductStatisticsQuerySchema
>;

//===============================================================

export const adminProductOptionsQuerySchema = paginated(50);

//===============================================================

export const adminProductParamsSchema = z.strictObject({
  productId: mongoIdSchema,
});

//===============================================================

export type AdminProductReadQuery = z.infer<typeof adminProductListQuerySchema>;

//===============================================================

// Required bounded period; the product identity is fixed by the route.
export const adminProductSalesQuerySchema = z
  .strictObject({
    dateFrom: calendarDateSchema,
    dateTo: calendarDateSchema,
    groupBy: z.enum(['day', 'month']).default('month'),
    ownerId: mongoIdSchema.optional(),
    pharmacyId: mongoIdSchema.optional(),
  })

  .refine(({ dateFrom, dateTo }) => {
    const days = (Date.parse(dateTo) - Date.parse(dateFrom)) / 86400000;

    return (
      dateFrom >= '2000-01-01' &&
      dateTo <= '2100-12-31' &&
      days >= 0 &&
      days <= 365
    );
  }, 'Sales period must contain at most 366 calendar days.')

  .refine(
    ({ ownerId, pharmacyId }) => !pharmacyId || Boolean(ownerId),
    'Select an owner before filtering by pharmacy.'
  );

//===============================================================

export type AdminProductSalesQuery = z.infer<
  typeof adminProductSalesQuerySchema
>;

//===============================================================

export const adminProductPharmaciesQuerySchema = z.preprocess(
  normalizePaginationQuery,
  z
    .strictObject({
      ownerId: mongoIdSchema.optional(),
      pharmacyId: mongoIdSchema.optional(),

      status: z
        .enum([
          'new',
          'on_verification',
          'active',
          'on_moderation',
          'on_reactivation',
          'blocked',
        ])
        .optional(),

      stock: z
        .enum(['available', 'reserved', 'out-of-stock', 'unavailable'])
        .optional(),

      region: z.string().trim().min(1).max(120).optional(),
      settlement: z.string().trim().min(1).max(120).optional(),
      dateFrom: dateQuerySchema,
      dateTo: dateQuerySchema,
      page: z.coerce.number().int().min(1).max(1000000).default(1),
      perPage: createPerPageSchema({ defaultValue: 20, max: 100 }),
    })

    .refine(
      ({ ownerId, pharmacyId }) => !pharmacyId || Boolean(ownerId),
      'Select an owner before filtering by pharmacy.'
    )

    .refine(
      (q) =>
        (!q.settlement || Boolean(q.region)) &&
        isDateRangeOrdered(q.dateFrom, q.dateTo),
      'Invalid pharmacy filter range.'
    )
);

//===============================================================

export type AdminProductPharmaciesQuery = z.infer<
  typeof adminProductPharmaciesQuerySchema
>;
