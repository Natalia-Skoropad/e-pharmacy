import { z } from 'zod';

import {
  mongoIdSchema,
  createPerPageSchema,
  normalizePaginationQuery,
  dateQuerySchema,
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
