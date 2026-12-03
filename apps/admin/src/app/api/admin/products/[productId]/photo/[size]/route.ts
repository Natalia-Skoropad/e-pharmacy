import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateDownloadProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

export const GET = createPrivateDownloadProxyRoute<{
  productId: string;
  size: 'thumb' | 'medium' | 'large';
}>({
  backendPath: ({ productId, size }) =>
    API_ROUTES.admin.products.photo(productId, size),

  enumParams: { size: ['thumb', 'medium', 'large'] },
});
