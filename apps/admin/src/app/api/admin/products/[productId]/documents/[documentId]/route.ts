import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateDownloadProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

export const GET = createPrivateDownloadProxyRoute<{
  productId: string;
  documentId: string;
}>({
  backendPath: ({ productId, documentId }) =>
    API_ROUTES.admin.products.document(productId, documentId),
});
