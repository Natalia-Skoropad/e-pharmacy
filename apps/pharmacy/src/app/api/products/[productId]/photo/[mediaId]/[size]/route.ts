import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateDownloadProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

export const GET = createPrivateDownloadProxyRoute<{
  productId: string;
  mediaId: string;
  size: 'thumb' | 'medium' | 'large';
}>({
  backendPath: ({ productId, mediaId, size }) =>
    API_ROUTES.products.managementPhoto(productId, mediaId, size),

  enumParams: { size: ['thumb', 'medium', 'large'] },
});
