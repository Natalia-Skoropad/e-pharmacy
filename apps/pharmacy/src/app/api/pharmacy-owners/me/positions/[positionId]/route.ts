import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

type OwnerPositionRouteParams = {
  positionId: string;
};

//===================================================================

export const PATCH = createPrivateProxyRoute<OwnerPositionRouteParams>({
  backendPath: ({ positionId }) =>
    API_ROUTES.pharmacyOwners.myPosition(positionId),

  method: 'PATCH',
});

//===================================================================

export const DELETE = createPrivateProxyRoute<OwnerPositionRouteParams>({
  backendPath: ({ positionId }) =>
    API_ROUTES.pharmacyOwners.myPosition(positionId),

  method: 'DELETE',
});
