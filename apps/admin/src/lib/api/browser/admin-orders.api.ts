import 'client-only';

import { localApiRequest } from '@e-pharmacy/next-api/browser';

import { createAdminOrderReadClient } from '@/lib/api/admin-orders-read';
import { adminApiRoutes } from '@/lib/api/routes/admin-api-routes';

//===================================================================

export const {
  getAdminOrders,
  getAdminOrderOptions,
  getAdminOrderDetail,
  getAdminOrderDelivery,
  getAdminOrderPayment,
} = createAdminOrderReadClient(localApiRequest, adminApiRoutes.orders);
