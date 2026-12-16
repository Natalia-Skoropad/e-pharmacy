import { apiRoutes as API_ROUTES } from '@e-pharmacy/api-client/contracts';
import { createPrivateProxyRoute } from '@e-pharmacy/next-api/proxy';

//===================================================================

type ClientCommentRouteParams = {
  clientId: string;
  commentId: string;
};

//===================================================================

export const DELETE = createPrivateProxyRoute<ClientCommentRouteParams>({
  backendPath: ({ clientId, commentId }) =>
    API_ROUTES.admin.clients.comment(clientId, commentId),

  method: 'DELETE',
});
