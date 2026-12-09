import type { AdminProductOption } from '@e-pharmacy/types/products';
import { isValidObjectId } from '@e-pharmacy/validation/url';

import { adminApiRoutes } from '@/lib/api/routes/admin-api-routes';
import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';

//===============================================================

export function getAdminProductThumbnail(
  product: Pick<
    AdminProductOption,
    'id' | 'status' | 'imageUrl' | 'privatePhotoAvailable'
  >
): string | undefined {
  if (product.status === 'new' || product.privatePhotoAvailable) {
    return product.privatePhotoAvailable && isValidObjectId(product.id)
      ? adminApiRoutes.products.photo(product.id, 'thumb')
      : undefined;
  }

  return getProductRequestImageSrc(product.imageUrl ?? undefined);
}

//===================================================================

export function getAdminProductDetailImage(
  product: Pick<
    import('@e-pharmacy/types/products').AdminProductDetail,
    'id' | 'productImage' | 'imageUrl' | 'status'
  >
): string | null {
  if (product.productImage && isValidObjectId(product.id))
    return adminApiRoutes.products.photo(product.id, 'medium');

  if (product.status === 'new') return null;

  return getProductRequestImageSrc(product.imageUrl ?? undefined) ?? null;
}

//===================================================================

// The private photo endpoint returns the working image; ordinary product views
// must use the published URL, even when an unpublished replacement exists.
export function getAdminProductDisplayImage(
  product: import('@e-pharmacy/types/products').AdminProductDetail
): string | null {
  if (product.status === 'new') return getAdminProductDetailImage(product);

  const display = product.publishedValues ?? product;

  return getProductRequestImageSrc(display.imageUrl ?? undefined) ?? null;
}
