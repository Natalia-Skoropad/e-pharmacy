export type ManagedPhotoSize = 'thumb' | 'medium' | 'large';

//===================================================================

const MEDIA_URL = /^(\/api\/media\/[a-f0-9]{24}\/)(?:thumb|medium|large)$/;

const PRIVATE_PRODUCT_MEDIA_URL =
  /^(\/api\/products\/[a-f0-9]{24}\/photo\/[a-f0-9]{24}\/)(?:thumb|medium|large)$/;

//===================================================================

export function isPublicManagedPhotoUrl(source: string): boolean {
  return MEDIA_URL.test(source);
}

//===================================================================

export function isPrivateProductPhotoUrl(source: string): boolean {
  return PRIVATE_PRODUCT_MEDIA_URL.test(source);
}

//===================================================================

/** Non-managed seed, external and historical data URLs remain untouched. */
export function chooseManagedPhotoSize(
  source: string,
  size: ManagedPhotoSize
): string {
  return source.replace(
    isPrivateProductPhotoUrl(source) ? PRIVATE_PRODUCT_MEDIA_URL : MEDIA_URL,
    (_whole, prefix: string) => `${prefix}${size}`
  );
}
