import { z } from 'zod';

import { PHARMACY_STATUSES } from '../../constants/auth/auth';
import { USER_SEARCH_MAX_LENGTH } from '../../constants/shared/validation';

import {
  dateQuerySchema,
  isDateRangeOrdered,
  mongoIdSchema,
  normalizePaginationQuery,
  optionalSchema,
  optionalTrimmedTextSchema,
  DATE_RANGE_MESSAGE,
} from '../shared/index';

import { sharedSearchSchema } from '../shared/shared-validation.schema';

import { productCategorySlugSchema } from '../catalog/product-category.schema';

//===============================================================

const scopeFields = {
  ownerId: mongoIdSchema.optional(),
  pharmacyId: mongoIdSchema.optional(),
};

//===============================================================

const decimalQuery = z.union([
  z.number(),

  z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number),
]);

//===============================================================

const selectionFields = {
  ...scopeFields,

  clientId: mongoIdSchema.optional(),

  search: z
    .string()
    .trim()
    .min(1)
    .max(USER_SEARCH_MAX_LENGTH)

    .refine(
      (value) =>
        [...value].every(
          (char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127
        ),
      'Invalid search characters.'
    )

    .optional(),

  page: decimalQuery.pipe(z.number().int().min(1).max(1000000)).default(1),

  perPage: decimalQuery
    .pipe(z.number().int())

    .refine(
      (value) => [20, 50, 100].includes(value),
      'Rows per page must be 20, 50 or 100.'
    )

    .default(20),
};

//===============================================================

const validScope = (query: { ownerId?: string; pharmacyId?: string }) =>
  !query.pharmacyId || Boolean(query.ownerId);

//===============================================================

export const adminClientListQuerySchema = z.preprocess(
  normalizePaginationQuery,
  z
    .strictObject({
      ...selectionFields,

      createdFrom: dateQuerySchema,
      createdTo: dateQuerySchema,
      status: z.enum(['active', 'blocked']).optional(),
      successfulOrders: z.enum(['repeat', 'successful', 'other']).optional(),
    })

    .refine(validScope, 'Select an owner before filtering by pharmacy.')

    .refine(
      (query) => isDateRangeOrdered(query.createdFrom, query.createdTo),
      'Start date must be earlier than or equal to end date.'
    )
);

//===============================================================

export const adminProductClientsQuerySchema = z.preprocess(
  normalizePaginationQuery,
  z
    .strictObject({
      ...selectionFields,

      firstOrderFrom: dateQuerySchema,
      firstOrderTo: dateQuerySchema,
      status: z.enum(['active', 'blocked']).optional(),
    })

    .refine(validScope, 'Select an owner before filtering by pharmacy.')

    .refine(
      (query) => isDateRangeOrdered(query.firstOrderFrom, query.firstOrderTo),
      'Start date must be earlier than or equal to end date.'
    )
);

//===============================================================

export type AdminProductClientsQuery = z.infer<
  typeof adminProductClientsQuerySchema
>;

//===============================================================

export const adminClientOptionsQuerySchema = z.preprocess(
  normalizePaginationQuery,
  z
    .strictObject(selectionFields)
    .refine(validScope, 'Select an owner before filtering by pharmacy.')
);

//===============================================================

export const adminClientParamsSchema = z.strictObject({
  clientId: mongoIdSchema,
});

//===============================================================

export type AdminClientListQuery = z.infer<typeof adminClientListQuerySchema>;

//===============================================================

export type AdminClientOptionsQuery = z.infer<
  typeof adminClientOptionsQuerySchema
>;

//===============================================================

// Preset reasons suffice; Other reason requires a custom explanation.
export const adminClientStatusSchema = z
  .strictObject({
    status: z.enum(['active', 'blocked']),
    expectedRevision: z.iso.datetime(),

    reasonCode: z.enum([
      'policy_violation',
      'security_concern',
      'fraud_risk',
      'customer_request',
      'verification_required',
      'security_restored',
      'customer_request_resolved',
      'issue_resolved',
      'verification_completed',
      'restriction_reviewed',
      'other',
    ]),

    explanation: z.string().trim().max(500).default(''),
  })

  .refine(
    ({ status, reasonCode }) =>
      reasonCode === 'other' ||
      (status === 'blocked'
        ? [
            'policy_violation',
            'security_concern',
            'fraud_risk',
            'customer_request',
            'verification_required',
          ].includes(reasonCode)
        : [
            'issue_resolved',
            'verification_completed',
            'restriction_reviewed',
            'security_restored',
            'customer_request_resolved',
          ].includes(reasonCode)),
    'Invalid reason for the requested status.'
  )

  .refine(
    ({ reasonCode, explanation }) =>
      reasonCode !== 'other' || Boolean(explanation),
    {
      path: ['explanation'],
      message: 'Explain the other reason.',
    }
  );

//===============================================================

export type AdminClientStatusInput = z.infer<typeof adminClientStatusSchema>;

//===================================================================

export const adminClientSalesQuerySchema = z
  .strictObject({
    ...scopeFields,
    dateFrom: dateQuerySchema,
    dateTo: dateQuerySchema,
    groupBy: z.enum(['day', 'month']).default('month'),
  })

  .refine(validScope, 'Select an owner before filtering by pharmacy.')

  .refine(
    (query) => isDateRangeOrdered(query.dateFrom, query.dateTo),
    'Start date must be earlier than or equal to end date.'
  );

//===================================================================

export type AdminClientSalesQuery = z.infer<typeof adminClientSalesQuerySchema>;

//===================================================================

const pharmacySearch = optionalTrimmedTextSchema({
  maxLength: 120,
  maxMessage: 'Search must be at most 120 characters.',
});

//===================================================================

export const adminClientPharmaciesQuerySchema = z.preprocess(
  normalizePaginationQuery,

  z
    .strictObject({
      ownerId: optionalSchema(mongoIdSchema),
      pharmacyId: optionalSchema(mongoIdSchema),
      ownerSearch: pharmacySearch,
      pharmacySearch,
      region: pharmacySearch,
      settlement: pharmacySearch,

      status: optionalSchema(
        z.enum([
          PHARMACY_STATUSES.NEW,
          PHARMACY_STATUSES.ON_VERIFICATION,
          PHARMACY_STATUSES.ACTIVE,
          PHARMACY_STATUSES.ON_MODERATION,
          PHARMACY_STATUSES.ON_REACTIVATION,
          PHARMACY_STATUSES.BLOCKED,
        ])
      ),

      createdFrom: dateQuerySchema,
      createdTo: dateQuerySchema,
      sort: z.enum(['created_desc', 'created_asc']).default('created_desc'),
      page: selectionFields.page,
      perPage: selectionFields.perPage,
    })

    .refine(validScope, 'Select an owner before filtering by pharmacy.')

    .refine(
      ({ createdFrom, createdTo }) =>
        isDateRangeOrdered(createdFrom, createdTo),
      { path: ['createdTo'], message: DATE_RANGE_MESSAGE }
    )
);

//===================================================================

export type AdminClientPharmaciesQuery = z.infer<
  typeof adminClientPharmaciesQuerySchema
>;

//===================================================================

export const adminClientProductsQuerySchema = z.preprocess(
  normalizePaginationQuery,
  z
    .strictObject({
      ownerId: mongoIdSchema.optional(),
      productId: mongoIdSchema.optional(),
      keyword: sharedSearchSchema,
      category: productCategorySlugSchema.optional(),
      status: z.enum(['active', 'blocked']).optional(),
      dateFrom: dateQuerySchema,
      dateTo: dateQuerySchema,
      page: selectionFields.page,
      perPage: selectionFields.perPage,
    })

    .refine(({ dateFrom, dateTo }) => isDateRangeOrdered(dateFrom, dateTo), {
      path: ['dateTo'],
      message: DATE_RANGE_MESSAGE,
    })
);

//===================================================================

export type AdminClientProductsQuery = z.infer<
  typeof adminClientProductsQuerySchema
>;
