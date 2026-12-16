import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

type ClientRouteParams = { clientId: string };

//===================================================================

const backendPath = ({ clientId }: ClientRouteParams) =>
  API_ROUTES.admin.clients.comments(clientId);

//===================================================================

export const GET = createPrivateProxyRoute<ClientRouteParams>({
  backendPath,
  method: 'GET',
});

//===================================================================

export const POST = createPrivateProxyRoute<ClientRouteParams>({
  backendPath,
  method: 'POST',
});
