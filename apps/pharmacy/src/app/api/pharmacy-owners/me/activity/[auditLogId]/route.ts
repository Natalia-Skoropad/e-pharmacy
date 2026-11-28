import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';
import type { EntityId } from '@e-pharmacy/types/primitives';

//===================================================================

export const GET = createPrivateProxyRoute<{ auditLogId: EntityId }>({
  backendPath: ({ auditLogId }) =>
    API_ROUTES.pharmacyOwners.myActivityDetails(auditLogId),

  method: 'GET',
});
