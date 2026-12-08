import type { PharmacyProfile } from '@e-pharmacy/types/pharmacies';

import {
  buildPublicEntitySlugId,
  isValidObjectId,
  parsePublicEntitySlugId,
} from '@e-pharmacy/validation/url';

import {
  getClientAppConfiguration,
  requireClientAppConfiguration,
} from '@/lib/auth/client-app-config';

//===================================================================

export function getClientAppUrl(): string {
  return requireClientAppConfiguration().baseUrl;
}

//===================================================================

export function canOpenClientPharmacyPage(
  status?: PharmacyProfile['status']
): boolean {
  return status === 'active' || status === 'on_moderation';
}

//===================================================================

export function getClientPharmacyUrl(
  pharmacy?: Pick<PharmacyProfile, 'id' | 'name'> | null
): string | undefined {
  if (!pharmacy?.id) return undefined;

  const result = getClientAppConfiguration();

  if (!result.ok) return undefined;

  const clientApp = result.config;

  const pharmacyPath = `${clientApp.basePath}/${buildPublicEntitySlugId(
    'pharmacy',
    pharmacy.name,
    pharmacy.id
  )}`;

  return new URL(pharmacyPath, clientApp.origin).toString();
}

//===================================================================

export function getClientProductUrl(
  product?: Readonly<{
    id: string;
    name: string;
    status: string;
    publicSlugId?: string;
  }> | null
): string | undefined {
  if (product?.status !== 'active' || !isValidObjectId(product.id))
    return undefined;

  const result = getClientAppConfiguration();

  if (!result.ok) return undefined;

  const publicSlug = product.publicSlugId;
  const parsed = publicSlug ? parsePublicEntitySlugId(publicSlug) : null;

  const slug =
    publicSlug &&
    /^[a-z0-9а-яіїєґ-]+$/iu.test(publicSlug) &&
    parsed?.entityType === 'product' &&
    parsed.id === product.id
      ? publicSlug
      : buildPublicEntitySlugId('product', product.name, product.id);

  return new URL(
    `${result.config.basePath}/${slug}`,
    result.config.origin
  ).toString();
}
