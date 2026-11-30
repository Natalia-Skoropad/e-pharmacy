import {
  buildActivityUrl,
  parseActivityUrl,
  type ActivityUrlState,
} from '@e-pharmacy/validation/audit';

export {
  DEFAULT_ACTIVITY_URL_STATE,
  type ActivityUrlState,
} from '@e-pharmacy/validation/audit';

import { ADMIN_ROUTES } from '@/lib/routes';

//===================================================================

export function buildAdminActivityUrl(
  state: ActivityUrlState,
  unifiedActorSearch = true,
  productRequestScoped = false,
  pharmacyScoped = false
): string {
  return buildActivityUrl(
    state,
    ADMIN_ROUTES.SETTINGS_ACTIVITY,
    unifiedActorSearch,
    { cabinet: 'Admin', productRequestScoped, pharmacyScoped }
  );
}

//===================================================================

export function parseAdminActivityUrl(
  segments: readonly string[] = [],
  productRequestScoped = false,
  pharmacyScoped = false
): ActivityUrlState {
  return parseActivityUrl(segments, {
    cabinet: 'Admin',
    productRequestScoped,
    pharmacyScoped,
  });
}
