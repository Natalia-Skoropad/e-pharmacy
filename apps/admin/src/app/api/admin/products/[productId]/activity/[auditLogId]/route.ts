import { apiRoutes } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

type Params = { productId: string; auditLogId: string };

//===================================================================

const backendPath = ({ productId, auditLogId }: Params) =>
  apiRoutes.admin.products.activityDetail(productId, auditLogId);

//===================================================================

export const GET = createPrivateProxyRoute<Params>({
  backendPath,
  method: 'GET',
});
