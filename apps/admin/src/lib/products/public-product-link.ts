import {
  buildPublicEntitySlugId,
  isValidObjectId,
} from '@e-pharmacy/validation/url';

import { getClientAppDestination } from '@/lib/auth/app-destinations';

//===============================================================

// Only a publicly visible product may expose a storefront link.
export function getAdminPublicProductUrl(
  product: Readonly<{
    id: string;
    name: string;
    status: string;
    publishedName?: string;
  }>
): string | null {
  if (product.status !== 'active' || !isValidObjectId(product.id)) return null;

  const destination = getClientAppDestination();

  if (!destination.ok) return null;

  const slug = buildPublicEntitySlugId(
    'product',
    product.publishedName ?? product.name,
    product.id
  );

  return new URL(
    `${destination.config.basePath}/${slug}`,
    destination.config.origin
  ).toString();
}
