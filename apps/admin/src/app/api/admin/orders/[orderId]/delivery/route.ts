import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

export const GET = createPrivateProxyRoute<{ orderId: string }>({
  backendPath: ({ orderId }) =>
    API_ROUTES.admin.orders.delivery(orderId.toLowerCase()),

  method: 'GET',
});
