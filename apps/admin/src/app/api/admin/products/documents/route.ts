import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

export const POST = createPrivateProxyRoute({
  backendPath: API_ROUTES.admin.products.uploadDocument,
  method: 'POST',
  bodyPreset: 'documentUpload',
});
