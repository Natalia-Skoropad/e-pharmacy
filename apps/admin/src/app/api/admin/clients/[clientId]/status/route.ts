import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

export const PATCH = createPrivateProxyRoute<{ clientId: string }>({
  backendPath: ({ clientId }) => API_ROUTES.admin.clients.status(clientId),
  method: 'PATCH',
});
