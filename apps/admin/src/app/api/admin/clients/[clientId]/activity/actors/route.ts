import { apiRoutes } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

type Params = { clientId: string };

//===================================================================

const backendPath = ({ clientId }: Params) =>
  apiRoutes.admin.clients.activityActors(clientId);

//===================================================================

export const GET = createPrivateProxyRoute<Params>({
  backendPath,
  method: 'GET',
});
