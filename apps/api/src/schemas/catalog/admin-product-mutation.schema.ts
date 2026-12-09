import { z } from 'zod';

import { PRODUCT_REQUEST_ATTACHMENT_RULES } from '../../constants/catalog/product-request-validation';

import { sharedExpectedRevisionSchema } from '../shared/shared-validation.schema';
import { mongoIdSchema } from '../shared/index';

import { adminProductDraftSchema } from './admin-product.schema';
import { adminProductParamsSchema } from './admin-product-read.schema';

//===============================================================

export const adminProductCreateSchema = z
  .strictObject({
    form: adminProductDraftSchema,
    expectedSourceRevision: sharedExpectedRevisionSchema.optional(),
    copySourcePhoto: z.boolean().optional(),

    sourceDocumentIndexes: z
      .array(z.number().int().min(0).max(99))
      .max(PRODUCT_REQUEST_ATTACHMENT_RULES.maxFiles)
      .refine(
        (indexes) => new Set(indexes).size === indexes.length,
        'Duplicate source document.'
      )
      .optional(),
  })

  .superRefine((input, context) => {
    if (input.form.customCategory || input.form.noteForAdmin)
      context.addIssue({
        code: 'custom',

        message:
          'Product requests contain notes and proposed categories; products use catalog categories.',
      });

    if (
      Boolean(input.form.sourceRequestId) !==
        Boolean(input.expectedSourceRevision) ||
      (!input.form.sourceRequestId &&
        (input.copySourcePhoto !== undefined ||
          input.sourceDocumentIndexes !== undefined))
    )
      context.addIssue({
        code: 'custom',
        message: 'Source options require a request and its revision.',
      });
  });

//===============================================================

// The service compares these raw legacy text values against the persisted row.
// Only an exact unchanged published value may bypass today's field validation.
const updateForm = z
  .strictObject({
    ...adminProductDraftSchema.shape,
    name: z.string(),
    brand: z.string().optional(),
    series: z.string().optional(),
    manufacturer: z.string().optional(),
    releaseForm: z.string().optional(),
    activeIngredients: z.string().optional(),
    activeIngredientCount: z.string().optional(),
    description: z.string().optional(),
    noteForAdmin: z.string().optional(),
  })

  .superRefine((form, context) => {
    if (form.sourceRequestId || (form.categoryId && form.customCategory))
      context.addIssue({
        code: 'custom',
        message: 'Invalid product provenance or category.',
      });

    if (form.productImage && !form.productImage.dataUrl?.startsWith('data:'))
      context.addIssue({
        code: 'custom',
        path: ['productImage'],
        message: 'Upload a product image or retain the saved image.',
      });
  });

//===============================================================

export const adminProductUpdateSchema = z
  .strictObject({
    form: updateForm,
    expectedRevision: sharedExpectedRevisionSchema,
    removePhoto: z.boolean().default(false),

    discardPublicationField: z
      .enum([
        'name',
        'article',
        'categoryId',
        'brand',
        'series',
        'manufacturer',
        'releaseForm',
        'activeIngredients',
        'activeIngredientCount',
        'description',
        'productImage',
      ])
      .optional(),
  })

  .refine(
    (input) => !input.removePhoto || !input.form.productImage,
    'Choose either remove or replace photo.'
  )
  .refine(
    (input) =>
      !input.discardPublicationField ||
      (!input.removePhoto &&
        !input.form.productImage &&
        input.form.additionalFiles === undefined),
    'Discard a saved change separately from file mutations.'
  );

//===============================================================

export const adminProductDeleteQuerySchema = z.strictObject({
  expectedRevision: sharedExpectedRevisionSchema,
});

//===============================================================

export const adminProductDocumentParamsSchema = adminProductParamsSchema.extend(
  { documentId: mongoIdSchema }
);

//===============================================================

export const adminProductPhotoParamsSchema = adminProductParamsSchema.extend({
  size: z.enum(['thumb', 'medium', 'large']),
});

//===============================================================

export type AdminProductCreateInput = z.infer<typeof adminProductCreateSchema>;
export type AdminProductUpdateInput = z.infer<typeof adminProductUpdateSchema>;

//===============================================================

// Status changes are deliberately separate from saving editable form values.
export const adminProductStatusSchema = z
  .strictObject({
    action: z.enum(['activate', 'deactivate', 'reactivate', 'publish']),
    expectedRevision: sharedExpectedRevisionSchema,
    reason: z.string().trim().min(1).max(1000).optional(),
  })

  .refine((input) => input.action !== 'deactivate' || Boolean(input.reason), {
    path: ['reason'],
    message: 'A deactivation reason is required.',
  });

//===============================================================

export type AdminProductStatusInput = z.infer<typeof adminProductStatusSchema>;
