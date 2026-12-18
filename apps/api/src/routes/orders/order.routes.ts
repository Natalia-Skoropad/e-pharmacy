import { Router } from 'express';

import {
  checkoutOrder,
  cancelClientOrder,
  createManagerOrder,
  createOrderManagerComment,
  deleteOrderManagerComment,
  getOrderById,
  getOrderManagerComments,
  getOrderSalesStatistics,
  getOrders,
  getOwnerOrderOptions,
  updateOrderDetails,
  updateOrderStatus,
} from '../../controllers/orders/order.controller';

import { USER_ROLES } from '../../constants/auth/auth';

import { authenticate } from '../../middlewares/auth/auth.middleware';
import { authorizeRoles } from '../../middlewares/auth/role.middleware';
import { validate } from '../../middlewares/http/validate.middleware';

import {
  checkoutOrderSchema,
  cancelClientOrderSchema,
  createManagerOrderSchema,
  createOrderManagerCommentSchema,
  orderCommentParamsSchema,
  orderCommentsQuerySchema,
  orderParamsSchema,
  orderSalesStatisticsQuerySchema,
  ordersQuerySchema,
  ownerOrderOptionsQuerySchema,
  updateOrderDetailsSchema,
  updateOrderStatusSchema,
} from '../../schemas/orders/order.schema';

import { ctrlWrapper } from '../../utils/http/ctrlWrapper';

//===============================================================

export const orderRoutes = Router();

//===============================================================

// Admin reads belong exclusively to the permission-gated Admin Orders API.
orderRoutes.use(
  authenticate,
  authorizeRoles(USER_ROLES.CLIENT, USER_ROLES.PHARMACY)
);

//===============================================================

orderRoutes.post(
  '/checkout',
  authorizeRoles(USER_ROLES.CLIENT),
  validate({ body: checkoutOrderSchema }),
  ctrlWrapper(checkoutOrder)
);

//===============================================================

orderRoutes.post(
  '/',
  authorizeRoles(USER_ROLES.PHARMACY),
  validate({ body: createManagerOrderSchema }),
  ctrlWrapper(createManagerOrder)
);

//===============================================================

orderRoutes.get(
  '/',
  validate({ query: ordersQuerySchema }),
  ctrlWrapper(getOrders)
);

//===============================================================

orderRoutes.get(
  '/options',
  authorizeRoles(USER_ROLES.PHARMACY),
  validate({ query: ownerOrderOptionsQuerySchema }),
  ctrlWrapper(getOwnerOrderOptions)
);

//===============================================================

orderRoutes.get(
  '/sales-statistics',
  authorizeRoles(USER_ROLES.PHARMACY),
  validate({ query: orderSalesStatisticsQuerySchema }),
  ctrlWrapper(getOrderSalesStatistics)
);

//===============================================================

orderRoutes.get(
  '/:orderId/comments',
  authorizeRoles(USER_ROLES.PHARMACY),
  validate({ params: orderParamsSchema, query: orderCommentsQuerySchema }),
  ctrlWrapper(getOrderManagerComments)
);

//===============================================================

orderRoutes.post(
  '/:orderId/comments',
  authorizeRoles(USER_ROLES.PHARMACY),

  validate({
    params: orderParamsSchema,
    body: createOrderManagerCommentSchema,
  }),

  ctrlWrapper(createOrderManagerComment)
);

//===============================================================

orderRoutes.delete(
  '/:orderId/comments/:commentId',
  authorizeRoles(USER_ROLES.PHARMACY),
  validate({ params: orderCommentParamsSchema }),
  ctrlWrapper(deleteOrderManagerComment)
);

//===============================================================

orderRoutes.post(
  '/:orderId/cancel',
  authorizeRoles(USER_ROLES.CLIENT),
  validate({ params: orderParamsSchema, body: cancelClientOrderSchema }),
  ctrlWrapper(cancelClientOrder)
);

//===============================================================

orderRoutes.get(
  '/:orderId',
  validate({ params: orderParamsSchema }),
  ctrlWrapper(getOrderById)
);

//===============================================================

orderRoutes.patch(
  '/:orderId',
  authorizeRoles(USER_ROLES.PHARMACY),
  validate({ params: orderParamsSchema, body: updateOrderDetailsSchema }),
  ctrlWrapper(updateOrderDetails)
);

//===============================================================

orderRoutes.patch(
  '/:orderId/status',
  authorizeRoles(USER_ROLES.PHARMACY),
  validate({ params: orderParamsSchema, body: updateOrderStatusSchema }),
  ctrlWrapper(updateOrderStatus)
);
