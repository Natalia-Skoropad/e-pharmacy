import {
  buildActivityUrl,
  type ActivityUrlState,
} from '@e-pharmacy/validation/audit';

import { ADMIN_ROUTES } from '@/lib/routes';

export {
  DEFAULT_ACTIVITY_URL_STATE,
  parseActivityUrl as parseAdminActivityUrl,
  type ActivityUrlState,
} from '@e-pharmacy/validation/audit';

//===================================================================

export function buildAdminActivityUrl(
  state: ActivityUrlState,
  unifiedActorSearch = false
): string {
  return buildActivityUrl(
    state,
    ADMIN_ROUTES.SETTINGS_ACTIVITY,
    unifiedActorSearch
  );
}
