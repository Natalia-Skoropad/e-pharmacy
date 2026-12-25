import { z } from 'zod';

import {
  USER_SEARCH_MAX_LENGTH,
  VALIDATION_MESSAGES,
} from '../../constants/shared/validation';

import {
  createPerPageSchema,
  mongoIdSchema,
  normalizePaginationQuery,
  positivePageSchema,
} from '../shared/index';

import { sharedSearchSchema } from '../shared/shared-validation.schema';

import {
  DATE_RANGE_MESSAGE,
  isDateRangeOrdered,
  dateQuerySchema,
} from '../shared/date.schema';

import { productCategorySlugSchema } from '../catalog/product-category.schema';

//===============================================================

const clientContactSearchSchema = z
  .string()
  .trim()
  .max(USER_SEARCH_MAX_LENGTH, VALIDATION_MESSAGES.limits.searchMax)
  .optional();

//===============================================================

const clientsPerPageSchema = createPerPageSchema({
  defaultValue: 20,
  max: 200,
});

//===============================================================

export const clientsQuerySchema = z.preprocess(
  normalizePaginationQuery,
  z
    .object({
      page: positivePageSchema,
      perPage: clientsPerPageSchema,
      firstOrderFrom: dateQuerySchema,
      firstOrderTo: dateQuerySchema,
      name: sharedSearchSchema,
      clientId: sharedSearchSchema,
      productId: mongoIdSchema.optional(),

      // Email and international phone queries contain @ and +, which the
      // generic display-name search pattern intentionally rejects.
      search: clientContactSearchSchema,
      contact: clientContactSearchSchema,
      email: sharedSearchSchema,
      phone: sharedSearchSchema,
      address: sharedSearchSchema,
      status: z.enum(['active', 'blocked']).optional(),
      successfulOrders: z.enum(['repeat', 'successful', 'other']).optional(),
      scope: z.enum(['owner']).optional(),
      pharmacyId: mongoIdSchema.optional(),
      orderPharmacyId: mongoIdSchema.optional(),
    })

    .strict()

    .refine(
      ({ firstOrderFrom, firstOrderTo }) =>
        isDateRangeOrdered(firstOrderFrom, firstOrderTo),
      { message: DATE_RANGE_MESSAGE, path: ['firstOrderTo'] }
    )
);

//===============================================================

export const clientProductsQuerySchema = z.preprocess(
  normalizePaginationQuery,
  z
    .object({
      page: positivePageSchema,
      perPage: clientsPerPageSchema,
      dateFrom: dateQuerySchema,
      dateTo: dateQuerySchema,
      article: sharedSearchSchema,
      name: sharedSearchSchema,
      keyword: sharedSearchSchema,
      productId: mongoIdSchema.optional(),
      pharmacyId: mongoIdSchema.optional(),
      scope: z.enum(['owner']).optional(),
      category: productCategorySlugSchema.optional(),
      status: z.enum(['active', 'blocked']).optional(),
    })

    .strict()

    .refine(({ dateFrom, dateTo }) => isDateRangeOrdered(dateFrom, dateTo), {
      message: DATE_RANGE_MESSAGE,
      path: ['dateTo'],
    })
);

//===============================================================

export const clientOrderStatisticsQuerySchema = z
  .object({ pharmacyId: mongoIdSchema.optional() })
  .strict();

//===============================================================

export type ClientOrderStatisticsQuery = z.infer<
  typeof clientOrderStatisticsQuerySchema
>;

//===============================================================

export const clientDetailQuerySchema = z
  .object({ scope: z.enum(['owner']).optional() })
  .strict();

//===============================================================

export type ClientDetailQuery = z.infer<typeof clientDetailQuerySchema>;
export const clientParamsSchema = z.object({ clientId: mongoIdSchema });
export type ClientsQuery = z.infer<typeof clientsQuerySchema>;
export type ClientProductsQuery = z.infer<typeof clientProductsQuerySchema>;
export type ClientParams = z.infer<typeof clientParamsSchema>;
