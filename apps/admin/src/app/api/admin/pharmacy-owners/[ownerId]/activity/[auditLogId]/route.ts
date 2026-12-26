import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

type OwnerRouteParams = { ownerId: string; auditLogId: string };

//===================================================================

export const GET = createPrivateProxyRoute<OwnerRouteParams>({
  backendPath: ({ ownerId, auditLogId }) =>
    API_ROUTES.admin.pharmacyOwners.activityDetail(ownerId, auditLogId),

  method: 'GET',
});
