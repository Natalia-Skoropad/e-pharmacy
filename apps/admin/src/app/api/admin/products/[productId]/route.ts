import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

export const GET = createPrivateProxyRoute<{ productId: string }>({
  backendPath: ({ productId }) => API_ROUTES.admin.products.details(productId),
  method: 'GET',
});
