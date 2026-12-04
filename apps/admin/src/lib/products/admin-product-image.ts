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
  if (product.status === 'new') {
    return product.privatePhotoAvailable && isValidObjectId(product.id)
      ? adminApiRoutes.products.photo(product.id, 'thumb')
      : undefined;
  }

  return getProductRequestImageSrc(product.imageUrl ?? undefined);
}
