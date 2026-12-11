import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

// All underlying resource view permissions are enforced by the backend.
type Params = { productId: string };

//===================================================================

export const GET = createPrivateProxyRoute<Params>({
  backendPath: ({ productId }) =>
    API_ROUTES.admin.products.salesStatistics(productId),

  method: 'GET',
});
