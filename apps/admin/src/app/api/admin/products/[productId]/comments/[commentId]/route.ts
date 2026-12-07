import { apiRoutes } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

type Params = { productId: string; commentId: string };

//===================================================================

const backendPath = ({ productId, commentId }: Params) =>
  apiRoutes.admin.products.comment(productId, commentId);

//===================================================================

export const DELETE = createPrivateProxyRoute<Params>({
  backendPath,
  method: 'DELETE',
});
