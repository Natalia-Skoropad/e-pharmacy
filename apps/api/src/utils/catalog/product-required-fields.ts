import { PRODUCT_REQUEST_LIMITS } from '../../constants/catalog/product-request-validation';

import type { ProductEntity } from '../../types/catalog/product';
import type { ProductRequestEntity } from '../../types/catalog/product-request';

//===================================================================

type RequiredProductData = Pick<
  ProductRequestEntity,
  'name' | 'article' | 'brand' | 'series' | 'manufacturer' | 'fullDescription'
> & {
  hasImage: boolean;
  hasDocuments: boolean;
  hasCatalogCategory: boolean;
  customCategory?: string;
  categoryMode: ProductRequestEntity['categoryMode'];
};

//===================================================================

function missingRequiredProductFields(data: RequiredProductData): string[] {
  return [
    !data.name?.trim() && 'name',
    !data.article?.trim() && 'article',
    !data.hasImage && 'productImage',
    !data.hasDocuments && 'additionalFiles',
    !data.brand?.trim() && 'brand',
    !data.series?.trim() && 'series',
    !data.manufacturer?.trim() && 'manufacturer',

    (!data.fullDescription?.trim() ||
      data.fullDescription.trim().length <
        PRODUCT_REQUEST_LIMITS.fullDescriptionMin) &&
      'fullDescription',

    data.categoryMode === 'catalog' && !data.hasCatalogCategory && 'categoryId',

    data.categoryMode === 'custom' &&
      !data.customCategory?.trim() &&
      'customCategory',
  ].filter((field): field is string => typeof field === 'string');
}

//===================================================================

export function getMissingProductRequestModerationFields(
  request: ProductRequestEntity
): string[] {
  return missingRequiredProductFields({
    name: request.name,
    article: request.article,
    brand: request.brand,
    series: request.series,
    manufacturer: request.manufacturer,
    fullDescription: request.fullDescription,
    hasImage: Boolean(request.productImage?.dataUrl),
    hasDocuments: Boolean(request.additionalFiles?.length),
    hasCatalogCategory: Boolean(request.categoryId),
    categoryMode: request.categoryMode,
    customCategory: request.customCategory,
  });
}

//===================================================================

/** Completeness only: the activation service also validates formats, live category,
 * article uniqueness, attached-file ownership and actual private media existence. */
type ProductActivationFields = Pick<
  ProductEntity,
  'name' | 'article' | 'brand' | 'series' | 'manufacturer' | 'description'
> & {
  categoryId?: unknown;
  productImage?: { mediaId: string };
  additionalFiles?: readonly unknown[];
};

//===================================================================

export function getMissingProductActivationFields(
  product: ProductActivationFields
): string[] {
  return missingRequiredProductFields({
    name: product.name,
    article: product.article ?? '',
    brand: product.brand,
    series: product.series,
    manufacturer: product.manufacturer,
    fullDescription: product.description,
    hasImage: Boolean(product.productImage?.mediaId),
    hasDocuments: Boolean(product.additionalFiles?.length),
    hasCatalogCategory: Boolean(product.categoryId),
    categoryMode: 'catalog',
  }).map((field) => (field === 'fullDescription' ? 'description' : field));
}
