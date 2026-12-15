import { z } from 'zod';

import { USER_SEARCH_MAX_LENGTH } from '../../constants/shared/validation';

import {
  dateQuerySchema,
  isDateRangeOrdered,
  mongoIdSchema,
  normalizePaginationQuery,
} from '../shared/index';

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

// Stage 16.6: reason selection and explanation are independent required fields.
export const adminClientStatusSchema = z
  .strictObject({
    status: z.enum(['active', 'blocked']),
    expectedRevision: z.iso.datetime(),

    reasonCode: z.enum([
      'policy_violation',
      'security_concern',
      'fraud_risk',
      'customer_request',
      'issue_resolved',
      'verification_completed',
      'restriction_reviewed',
      'other',
    ]),

    explanation: z.string().trim().min(1).max(500),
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
          ].includes(reasonCode)
        : [
            'issue_resolved',
            'verification_completed',
            'restriction_reviewed',
          ].includes(reasonCode)),
    'Invalid reason for the requested status.'
  );

//===============================================================

export type AdminClientStatusInput = z.infer<typeof adminClientStatusSchema>;
