import type { PipelineStage } from 'mongoose';

import type {
  ProductEntity,
  ProductPublicationDraft,
} from '../../types/catalog/product';

//===============================================================

// All catalog readers use the existing top-level published fields. Only the
// Admin editor and mutation workflow overlay the private working copy.
export const PRODUCT_PUBLICATION_FIELDS = [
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
] as const;

//===============================================================

export function publicationDraft(
  product: ProductEntity
): ProductPublicationDraft {
  if (!product.article || !product.categoryId)
    throw new Error('Published product requires an article and category.');

  const image = product.productImage;

  return {
    name: product.name,
    article: product.article,
    categoryId: product.categoryId,
    brand: product.brand ?? null,
    series: product.series ?? null,
    manufacturer: product.manufacturer ?? null,
    releaseForm: product.releaseForm ?? null,
    activeIngredients: product.activeIngredients ?? null,
    activeIngredientCount: product.activeIngredientCount ?? null,
    description: product.description ?? null,

    productImage: image
      ? {
          name: image.name,
          type: image.type,
          size: image.size,
          mediaId: image.mediaId,
        }
      : null,
  };
}

//===============================================================

export function workingProduct<T extends ProductEntity>(product: T): T {
  const draft = product.pendingPublication;

  if (!draft) return product;

  return {
    ...product,
    ...Object.fromEntries(
      PRODUCT_PUBLICATION_FIELDS.map((key) => [key, draft[key] ?? undefined])
    ),
  };
}

//===============================================================

export function samePublication(
  a: ProductPublicationDraft,
  b: ProductPublicationDraft
): boolean {
  return PRODUCT_PUBLICATION_FIELDS.every(
    (key) => JSON.stringify(a[key]) === JSON.stringify(b[key])
  );
}

//===============================================================

/** A read-only cabinet signal; never project the private draft itself. */
export const activeProductHasUnpublishedChanges = {
  $and: [
    { $eq: ['$status', 'active'] },
    { $eq: [{ $type: '$pendingPublication' }, 'object'] },
  ],
};

//===============================================================

export function workingProductStages(): PipelineStage.AddFields[] {
  const pending = { $eq: [{ $type: '$pendingPublication' }, 'object'] };

  const changed = (fields: readonly string[]) => ({
    $or: fields.map((field) => ({
      $ne: [
        { $ifNull: [`$${field}`, null] },
        { $ifNull: [`$pendingPublication.${field}`, null] },
      ],
    })),
  });

  const sections = [
    {
      label: 'Product data',
      fields: ['name', 'article', 'categoryId', 'productImage.mediaId'],
    },
    {
      label: 'Characteristics',

      fields: [
        'brand',
        'series',
        'manufacturer',
        'releaseForm',
        'activeIngredients',
        'activeIngredientCount',
      ],
    },
    { label: 'About product', fields: ['description'] },
  ];

  return [
    {
      $addFields: {
        publishedName: { $ifNull: ['$slug', '$name'] },

        unpublishedSections: {
          $cond: [
            pending,
            {
              $concatArrays: sections.map(({ label, fields }) => ({
                $cond: [changed(fields), [label], []],
              })),
            },
            [],
          ],
        },

        hasUnpublishedChanges: pending,

        workingPhotoPrivate: {
          $and: [
            pending,
            {
              $ne: [
                { $ifNull: ['$pendingPublication.productImage.mediaId', null] },
                { $ifNull: ['$productImage.mediaId', null] },
              ],
            },
          ],
        },
      },
    },
    {
      $addFields: Object.fromEntries(
        PRODUCT_PUBLICATION_FIELDS.map((key) => [
          key,
          {
            $cond: [
              pending,
              { $ifNull: [`$pendingPublication.${key}`, null] },
              `$${key}`,
            ],
          },
        ])
      ),
    },
  ];
}
