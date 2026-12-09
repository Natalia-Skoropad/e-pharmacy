import type { AdminProductDraftPayload } from '@e-pharmacy/types/products';
import type { EntityId } from '@e-pharmacy/types/primitives';

import {
  PRODUCT_REQUEST_INITIAL_VALUES,
  PRODUCT_REQUEST_VALIDATION_MESSAGES,
  normalizeProductRequestForm,
  validateProductRequestForm,
  validateProductRequestImageFile,
  type ProductRequestFormValues,
  type ProductRequestFormErrors,
  type ProductRequestFormValidationContext,
  type ProductRequestPayloadFiles,
} from '../product-requests';

import { isValidationResultValid } from '../shared';

//===================================================================

export type AdminProductFormValues = Omit<
  ProductRequestFormValues,
  'pharmacyComment'
> & {
  noteForAdmin: string;
};

export type AdminProductFormErrors = Omit<
  ProductRequestFormErrors,
  'pharmacyComment'
> & {
  noteForAdmin?: string;
};

//===================================================================

export type AdminProductValidationMode = 'draft' | 'activation';

//===================================================================

export type AdminProductFormValidationContext =
  ProductRequestFormValidationContext &
    Readonly<{ storedProductImage?: boolean }>;

//===================================================================

const { pharmacyComment: initialNote, ...initialValues } =
  PRODUCT_REQUEST_INITIAL_VALUES;

export const ADMIN_PRODUCT_INITIAL_VALUES: AdminProductFormValues = {
  ...initialValues,
  noteForAdmin: initialNote,
};

//===================================================================

/** Product drafts require both name and article; activation requires the remaining catalog fields. */
export function validateAdminProductForm(
  values: AdminProductFormValues,
  mode: AdminProductValidationMode,
  context: AdminProductFormValidationContext = {}
): AdminProductFormErrors {
  const { noteForAdmin, ...fields } = values;

  const storedImage = context.storedProductImage ? context.productImage : null;

  const { pharmacyComment, ...errors } = validateProductRequestForm(
    { ...fields, pharmacyComment: noteForAdmin },
    mode === 'activation' ? 'moderation' : 'draft',

    storedImage
      ? {
          ...context,
          productImage: null,
          hasProductImage: context.hasProductImage ?? true,
        }
      : context
  );

  if (storedImage) {
    const imageError = validateProductRequestImageFile(storedImage, {
      storedProductMaster: true,
    });

    if (imageError) errors.productImage = imageError;
  }

  return {
    ...errors,

    ...(!values.article.trim()
      ? { article: PRODUCT_REQUEST_VALIDATION_MESSAGES.required.article }
      : {}),

    ...(pharmacyComment || noteForAdmin.trim()
      ? { noteForAdmin: 'Notes belong to product requests, not products.' }
      : {}),

    ...(values.categoryMode !== 'catalog'
      ? { categoryMode: PRODUCT_REQUEST_VALIDATION_MESSAGES.required.category }
      : {}),

    ...(values.categoryId && !/^[a-f\d]{24}$/i.test(values.categoryId)
      ? { categoryId: PRODUCT_REQUEST_VALIDATION_MESSAGES.required.category }
      : {}),

    ...(values.customCategory.trim()
      ? { customCategory: 'Resolve the proposed category before activation.' }
      : {}),

    ...(values.categoryMode === 'custom' && values.categoryId
      ? { categoryId: 'Custom category must not select a catalog category.' }
      : {}),
  };
}

//===================================================================

export function isAdminProductDraftValid(
  values: AdminProductFormValues,
  context: AdminProductFormValidationContext = {}
): boolean {
  return isValidationResultValid(
    validateAdminProductForm(values, 'draft', context)
  );
}

//===================================================================

export function isAdminProductActivationValid(
  values: AdminProductFormValues,
  context: AdminProductFormValidationContext = {}
): boolean {
  return isValidationResultValid(
    validateAdminProductForm(values, 'activation', context)
  );
}

//===================================================================

/** Call only after draft validation. In particular, do not normalize away invalid article spaces. */
export function normalizeAdminProductDraft(
  values: AdminProductFormValues,
  files: ProductRequestPayloadFiles = {},
  sourceRequestId?: EntityId
): AdminProductDraftPayload {
  const { noteForAdmin, ...fields } = values;

  const request = normalizeProductRequestForm(
    { ...fields, pharmacyComment: noteForAdmin },
    'new',
    files
  );

  return {
    name: request.name,
    article: request.article,
    categoryId: request.categoryId,
    customCategory: undefined,
    brand: request.brand,
    series: request.series,
    manufacturer: request.manufacturer,
    releaseForm: request.releaseForm,
    activeIngredients: request.activeIngredients,
    activeIngredientCount: request.activeIngredientCount,
    description: request.fullDescription,
    noteForAdmin: undefined,
    productImage: request.productImage,
    additionalFiles: request.additionalFiles,

    ...(sourceRequestId ? { sourceRequestId } : {}),
  };
}
