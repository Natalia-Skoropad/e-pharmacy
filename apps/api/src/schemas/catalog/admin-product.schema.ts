import { z } from 'zod';

import { PRODUCT_REQUEST_VALIDATION_MESSAGES } from '../../constants/catalog/product-request-validation';
import { MANAGED_PHOTO_MASTER_MAX_BYTES } from '../../constants/shared/validation';

import { getMissingProductActivationFields } from '../../utils/catalog/product-required-fields';

import { mongoIdSchema } from '../shared/index';

import { productRequestFormSchema } from './product-request.schema';

//===================================================================

const requestFields = productRequestFormSchema.shape;

//===================================================================

/** Only editable fields; the service assigns status, actor and media ownership. */
export const adminProductDraftSchema = z
  .strictObject({
    name: requestFields.name,

    article: requestFields.article.refine(
      (value) => value.length > 0,
      PRODUCT_REQUEST_VALIDATION_MESSAGES.required.article
    ),

    categoryId: requestFields.categoryId,
    customCategory: requestFields.customCategory,
    brand: requestFields.brand,
    series: requestFields.series,
    manufacturer: requestFields.manufacturer,
    releaseForm: requestFields.releaseForm,
    activeIngredients: requestFields.activeIngredients,
    activeIngredientCount: requestFields.activeIngredientCount,
    description: requestFields.fullDescription,
    noteForAdmin: requestFields.pharmacyComment,
    productImage: requestFields.productImage,
    additionalFiles: requestFields.additionalFiles,
    sourceRequestId: mongoIdSchema.optional(),
  })
  .superRefine((value, context) => {
    if (value.categoryId && value.customCategory) {
      context.addIssue({
        code: 'custom',
        path: ['categoryId'],
        message: 'Select either a catalog or a custom category.',
      });
    }

    // Only new uploads are accepted here. An unchanged private photo or a
    // source-request copy must be resolved from trusted persistence by the service.
    if (
      value.productImage &&
      !value.productImage.dataUrl?.startsWith('data:')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['productImage'],
        message: 'Upload a product image or retain the saved image.',
      });
    }
  });

//===================================================================

export type AdminProductDraftInput = z.infer<typeof adminProductDraftSchema>;

//===================================================================

const imageFields = requestFields.productImage.unwrap().shape;

//===================================================================

const storedImageSchema = z.strictObject({
  name: imageFields.name,
  type: imageFields.type,

  // Saved metadata describes the original GridFS master, not an upload body.
  size: z.number().int().min(1).max(MANAGED_PHOTO_MASTER_MAX_BYTES),
  mediaId: mongoIdSchema,
});

//===================================================================

/** Validate a projection of trusted, saved Product data before activation.
 * Ownership, actual media/file existence, active category and article conflicts
 * still require transactional service checks; this is not an activation body. */
export const adminProductActivationSchema = z
  .strictObject({
    ...adminProductDraftSchema.shape,
    productImage: storedImageSchema.optional(),

    additionalFiles: requestFields.additionalFiles.refine(
      (files) =>
        !files || files.every((file) => file.documentId && !file.dataUrl),
      'Activation requires attached documents, not new uploads.'
    ),
  })
  .superRefine((value, context) => {
    for (const field of getMissingProductActivationFields(value)) {
      context.addIssue({
        code: 'custom',
        path: [field],
        message: 'Complete this field before activating the product.',
      });
    }

    if (value.customCategory) {
      context.addIssue({
        code: 'custom',
        path: ['customCategory'],
        message: 'Resolve the proposed category before activation.',
      });
    }
  });
