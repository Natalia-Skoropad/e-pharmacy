import { z } from 'zod';

import { sharedExpectedRevisionSchema } from '../shared/shared-validation.schema';
import { mongoIdSchema } from '../shared/index';

import { adminProductDraftSchema } from './admin-product.schema';
import { adminProductParamsSchema } from './admin-product-read.schema';

//===============================================================

const standaloneForm = adminProductDraftSchema.refine(
  (form) => !form.sourceRequestId,
  'Creation from a request is not available yet.'
);

//===============================================================

export const adminProductCreateSchema = z.strictObject({
  form: standaloneForm,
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
  })

  .refine(
    (input) => !input.removePhoto || !input.form.productImage,
    'Choose either remove or replace photo.'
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
    action: z.enum(['activate', 'deactivate', 'reactivate']),
    expectedRevision: sharedExpectedRevisionSchema,
    reason: z.string().trim().min(1).max(1000).optional(),
  })

  .refine((input) => input.action !== 'deactivate' || Boolean(input.reason), {
    path: ['reason'],
    message: 'A deactivation reason is required.',
  });

//===============================================================

export type AdminProductStatusInput = z.infer<typeof adminProductStatusSchema>;
