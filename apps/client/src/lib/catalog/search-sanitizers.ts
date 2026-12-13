import {
  sanitizeSearchText,
  sanitizeTextParam,
} from '@e-pharmacy/validation/url';

//===================================================================

export function sanitizeCatalogTextSearch(value: string): string {
  return sanitizeTextParam(sanitizeSearchText(value));
}
