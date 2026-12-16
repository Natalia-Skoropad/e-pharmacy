import { apiRoutes } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

type Params = { clientId: string; auditLogId: string };

//===================================================================

const backendPath = ({ clientId, auditLogId }: Params) =>
  apiRoutes.admin.clients.activityDetail(clientId, auditLogId);

//===================================================================

export const GET = createPrivateProxyRoute<Params>({
  backendPath,
  method: 'GET',
});
