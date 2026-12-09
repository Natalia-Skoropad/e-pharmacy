import type {
  AdminProductDetail,
  AdminProductCreatePayload,
  AdminProductDraftPayload,
} from '@e-pharmacy/types/products';

import type { ISODateTimeString } from '@e-pharmacy/types/primitives';

import {
  validateAdminProductForm,
  normalizeAdminProductDraft,
} from '@e-pharmacy/validation/products';

import type { ProductRequestPayloadFiles } from '@e-pharmacy/validation/product-requests';

import type {
  AdminProductFormValues,
  AdminProductFormValidationContext,
} from '@e-pharmacy/validation/products';

//===================================================================

// Keep the DTO-to-form mapping and the legacy save policy in one place.
export function productEditorValues(
  detail: AdminProductDetail
): AdminProductFormValues {
  return {
    name: detail.name,
    article: detail.article ?? '',
    categoryMode: 'catalog',
    categoryId: detail.categoryId ?? '',
    customCategory: '',
    brand: detail.brand ?? '',
    series: detail.series ?? '',
    manufacturer: detail.manufacturer ?? '',
    releaseForm: detail.releaseForm ?? '',
    activeIngredients: detail.activeIngredients ?? '',
    activeIngredientCount: detail.activeIngredientCount ?? '',
    fullDescription: detail.description ?? '',
    noteForAdmin: '',
  };
}

//===================================================================

export function publishedEditorValues(
  detail: AdminProductDetail
): AdminProductFormValues {
  return productEditorValues(
    detail.publishedValues ? { ...detail, ...detail.publishedValues } : detail
  );
}

//===================================================================

export function mergeProductEditorChanges(
  values: AdminProductFormValues,
  baseline: AdminProductFormValues,
  detail: AdminProductDetail
): AdminProductFormValues {
  const working = productEditorValues(detail);

  for (const key of Object.keys(values) as (keyof AdminProductFormValues)[]) {
    if (values[key] !== baseline[key])
      Object.assign(working, { [key]: values[key] });
  }

  return working;
}

//===================================================================

export const publicationFieldGroups = [
  {
    section: 'Product data',
    tab: 'product-data',

    fields: [
      ['name', 'Product name'],
      ['article', 'Product article'],
      ['categoryId', 'Category'],
      ['productImage', 'Product photo'],
    ],
  },
  {
    section: 'Characteristics',
    tab: 'characteristics',

    fields: [
      ['brand', 'Brand'],
      ['series', 'Series / Line'],
      ['manufacturer', 'Manufacturer'],
      ['releaseForm', 'Release form'],
      ['activeIngredients', 'Active ingredients'],
      ['activeIngredientCount', 'Active ingredient count'],
    ],
  },
  {
    section: 'About product',
    tab: 'full-description',
    fields: [['description', 'Description']],
  },
] as const;

//===================================================================

export function productPublicationChanges(detail: AdminProductDetail) {
  const published = detail.publishedValues;

  if (!published) return [];

  return publicationFieldGroups.flatMap((group) => {
    const fields: readonly (readonly [
      import('@e-pharmacy/types/products').ProductPublicationField,
      string,
    ])[] = group.fields;

    return fields
      .filter(([field]) =>
        field === 'productImage'
          ? (published.productImage?.mediaId ?? null) !==
            (detail.productImage?.mediaId ?? null)
          : (published[field] ?? null) !== (detail[field] ?? null)
      )
      .map(([field, label]) => ({
        field,
        label,
        tab: group.tab,
        section: group.section,
      }));
  });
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
  context: AdminProductFormValidationContext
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
    noteForAdmin: undefined,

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

    noteForAdmin: undefined,
  };
}

//===================================================================

// Source files are selections, not Product document IDs. The server copies bytes.
export function productSourceValues(
  values: import('@e-pharmacy/validation/product-requests').ProductRequestFormValues
): AdminProductFormValues {
  return {
    name: values.name,
    article: values.article,
    categoryMode: 'catalog',
    categoryId: values.categoryMode === 'catalog' ? values.categoryId : '',
    customCategory: '',
    brand: values.brand,
    series: values.series,
    manufacturer: values.manufacturer,
    releaseForm: values.releaseForm,
    activeIngredients: values.activeIngredients,
    activeIngredientCount: values.activeIngredientCount,
    fullDescription: values.fullDescription,
    noteForAdmin: '',
  };
}

//===================================================================

export function sourceDocumentIndex(
  id: string,
  count: number
): number | undefined {
  const match = /^source-document-(0|[1-9]\d*)$/.exec(id);

  if (!match) return undefined;

  const index = Number(match[1]);

  return Number.isSafeInteger(index) && index < count ? index : undefined;
}

//===================================================================

export function productSourceCreatePayload(
  form: AdminProductDraftPayload,

  source: {
    id: string;
    updatedAt: ISODateTimeString;
    files: readonly unknown[];
  },

  documentIds: readonly string[],
  copySourcePhoto: boolean
): AdminProductCreatePayload {
  const indexes = documentIds.flatMap((id) => {
    const index = sourceDocumentIndex(id, source.files.length);

    return index === undefined ? [] : [index];
  });

  return {
    form: { ...form, sourceRequestId: source.id },
    expectedSourceRevision: source.updatedAt,
    copySourcePhoto,
    sourceDocumentIndexes: indexes,
  };
}
