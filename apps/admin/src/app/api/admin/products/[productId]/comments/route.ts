import { apiRoutes } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

type Params = { productId: string };

//===================================================================

const backendPath = ({ productId }: Params) =>
  apiRoutes.admin.products.comments(productId);

//===================================================================

export const GET = createPrivateProxyRoute<Params>({
  backendPath,
  method: 'GET',
});

//===================================================================

export const POST = createPrivateProxyRoute<Params>({
  backendPath,
  method: 'POST',
});
