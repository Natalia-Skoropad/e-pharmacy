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
  pharmacyScoped = false,
  orderScoped = false,
  pharmacyOwnerScoped = false
): string {
  return buildActivityUrl(
    state,
    ADMIN_ROUTES.SETTINGS_ACTIVITY,
    unifiedActorSearch,

    {
      cabinet: 'Admin',
      productRequestScoped,
      pharmacyScoped,
      orderScoped,
      pharmacyOwnerScoped,
    }
  );
}

//===================================================================

export function parseAdminActivityUrl(
  segments: readonly string[] = [],
  productRequestScoped = false,
  pharmacyScoped = false,
  orderScoped = false,
  pharmacyOwnerScoped = false
): ActivityUrlState {
  return parseActivityUrl(segments, {
    cabinet: 'Admin',
    productRequestScoped,
    pharmacyScoped,
    orderScoped,
    pharmacyOwnerScoped,
  });
}
