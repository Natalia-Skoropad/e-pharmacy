import type {
  AdminProductDetail,
  AdminProductDraftPayload,
} from '@e-pharmacy/types/products';

import type { AdminProductFormValues } from '@e-pharmacy/validation/products';

import {
  validateAdminProductForm,
  normalizeAdminProductDraft,
} from '@e-pharmacy/validation/products';

import type {
  ProductRequestFormValidationContext,
  ProductRequestPayloadFiles,
} from '@e-pharmacy/validation/product-requests';

//===================================================================

// Keep the DTO-to-form mapping and the legacy save policy in one place.
export function productEditorValues(
  detail: AdminProductDetail
): AdminProductFormValues {
  return {
    name: detail.name,
    article: detail.article ?? '',

    categoryMode: detail.categoryId
      ? 'catalog'
      : detail.customCategory
        ? 'custom'
        : 'catalog',

    categoryId: detail.categoryId ?? '',
    customCategory: detail.customCategory ?? '',
    brand: detail.brand ?? '',
    series: detail.series ?? '',
    manufacturer: detail.manufacturer ?? '',
    releaseForm: detail.releaseForm ?? '',
    activeIngredients: detail.activeIngredients ?? '',
    activeIngredientCount: detail.activeIngredientCount ?? '',
    fullDescription: detail.description ?? '',
    noteForAdmin: detail.noteForAdmin ?? '',
  };
}

//===================================================================

const legacyTextFields = [
  'name',
  'brand',
  'series',
  'manufacturer',
  'releaseForm',
  'activeIngredients',
  'activeIngredientCount',
  'fullDescription',
  'noteForAdmin',
] as const;

//===================================================================

export function validateProductEdit(
  values: AdminProductFormValues,
  detail: AdminProductDetail,
  context: ProductRequestFormValidationContext
) {
  const errors = validateAdminProductForm(values, 'draft', context);

  if (detail.status === 'new') return errors;

  if (
    JSON.stringify(context.additionalFiles?.map((file) => file.documentId)) ===
    JSON.stringify(detail.additionalFiles.map((file) => file.documentId))
  )
    delete errors.additionalFiles;

  const original = productEditorValues(detail);

  for (const field of legacyTextFields) {
    if (values[field] === original[field]) delete errors[field];
  }

  for (const field of [
    'brand',
    'series',
    'manufacturer',
    'fullDescription',
  ] as const) {
    if (original[field].trim() && !values[field].trim())
      errors[field] = 'Keep the saved required value or replace it.';
  }

  if (!values.article.trim()) errors.article = 'Product article is required.';

  if (
    values.categoryMode !== 'catalog' ||
    !values.categoryId ||
    values.customCategory.trim()
  )
    errors.categoryId = 'Select a catalog category.';

  if (detail.additionalFiles.length && !context.additionalFiles?.length)
    errors.additionalFiles = 'Keep at least one document.';

  return errors;
}

//===================================================================

export function productUpdateForm(
  values: AdminProductFormValues,
  detail: AdminProductDetail,
  files: ProductRequestPayloadFiles
): AdminProductDraftPayload {
  const normalized = normalizeAdminProductDraft(values, files);

  const form = {
    ...normalized,

    additionalFiles:
      files.additionalFiles === undefined
        ? undefined
        : [...files.additionalFiles],
  };

  if (detail.status === 'new') return form;

  const original = productEditorValues(detail);

  // PATCH is a complete form. Preserve every unchanged legacy text byte-for-byte.
  return {
    ...form,
    name: values.name === original.name ? detail.name : form.name,

    brand:
      values.brand === original.brand
        ? (detail.brand ?? undefined)
        : form.brand,

    series:
      values.series === original.series
        ? (detail.series ?? undefined)
        : form.series,

    manufacturer:
      values.manufacturer === original.manufacturer
        ? (detail.manufacturer ?? undefined)
        : form.manufacturer,

    releaseForm:
      values.releaseForm === original.releaseForm
        ? (detail.releaseForm ?? undefined)
        : form.releaseForm,

    activeIngredients:
      values.activeIngredients === original.activeIngredients
        ? (detail.activeIngredients ?? undefined)
        : form.activeIngredients,

    activeIngredientCount:
      values.activeIngredientCount === original.activeIngredientCount
        ? (detail.activeIngredientCount ?? undefined)
        : form.activeIngredientCount,

    description:
      values.fullDescription === original.fullDescription
        ? (detail.description ?? undefined)
        : form.description,

    noteForAdmin:
      values.noteForAdmin === original.noteForAdmin
        ? (detail.noteForAdmin ?? undefined)
        : form.noteForAdmin,
  };
}
