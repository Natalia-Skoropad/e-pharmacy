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

export const adminProductUpdateSchema = z
  .strictObject({
    form: standaloneForm,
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
