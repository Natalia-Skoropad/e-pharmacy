import type { Request } from 'express';

import { HTTP_STATUS } from '../../constants/http/httpStatus';
import { CLIENT_ORDER_CANCEL_REASONS } from '../../constants/orders/order-cancellation-reasons';

import type {
  CheckoutOrderInput,
  CreateManagerOrderInput,
  CreateOrderManagerCommentInput,
  OrderCommentParams,
  OrderCommentsQuery,
  OrderParams,
  OrdersQuery,
  OwnerOrderOptionsQuery,
  OrderSalesStatisticsQuery,
  UpdateOrderDetailsInput,
  UpdateOrderStatusInput,
  CancelClientOrderInput,
} from '../../schemas/orders/order.schema';

import { checkoutOrderService } from '../../services/orders/order-checkout.service';
import { createManagerOrderService } from '../../services/orders/order-manager-orders.service';

import {
  createOrderManagerCommentService,
  deleteOrderManagerCommentService,
  getOrderManagerCommentsService,
} from '../../services/orders/order-comments.service';

import {
  getOrderByIdService,
  getOrdersService,
  getOwnerOrderOptionsService,
} from '../../services/orders/order-query.service';

import { getOrderSalesStatisticsService } from '../../services/orders/order-sales-statistics.service';

import {
  updateOrderDetailsService,
  updateOrderStatusService,
} from '../../services/orders/order-mutations.service';

import type { ValidatedResponse } from '../../types/http/validated-request';
import { sendSuccessResponse } from '../../utils/http/apiResponse';

//===============================================================

export async function checkoutOrder(
  req: Request,
  res: ValidatedResponse<CheckoutOrderInput>
): Promise<void> {
  const { body } = res.locals.validated;
  const user = req.user;

  if (!user) return;

  const data = await checkoutOrderService(
    { id: user.id, role: user.role },
    body,
    res.locals.requestId
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.CREATED, data });
}

//===============================================================

export async function createManagerOrder(
  req: Request,
  res: ValidatedResponse<CreateManagerOrderInput>
): Promise<void> {
  const { body } = res.locals.validated;
  const user = req.user;

  if (!user) return;

  const data = await createManagerOrderService(
    { id: user.id, role: user.role },
    body,
    res.locals.requestId
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.CREATED, data });
}

//===============================================================

export async function getOrders(
  req: Request,
  res: ValidatedResponse<unknown, unknown, OrdersQuery>
): Promise<void> {
  const { query } = res.locals.validated;

  const data = await getOrdersService(
    req.user?.id ?? '',
    query,
    req.user?.role
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

/** Owner-wide order/client suggestions respect pharmacy membership. */
export async function getOwnerOrderOptions(
  req: Request,
  res: ValidatedResponse<unknown, unknown, OwnerOrderOptionsQuery>
): Promise<void> {
  const data = await getOwnerOrderOptionsService(
    req.user?.id ?? '',
    res.locals.validated.query
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getOrderSalesStatistics(
  req: Request,
  res: ValidatedResponse<unknown, unknown, OrderSalesStatisticsQuery>
): Promise<void> {
  const { query } = res.locals.validated;

  const data = await getOrderSalesStatisticsService(
    req.user?.id ?? '',
    query,
    req.user?.role
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getOrderById(
  req: Request,
  res: ValidatedResponse<unknown, OrderParams>
): Promise<void> {
  const { orderId } = res.locals.validated.params;

  const data = await getOrderByIdService(
    req.user?.id ?? '',
    orderId,
    req.user?.role
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getOrderManagerComments(
  req: Request,
  res: ValidatedResponse<unknown, OrderParams, OrderCommentsQuery>
): Promise<void> {
  const { params, query } = res.locals.validated;
  const user = req.user;

  if (!user) return;

  const data = await getOrderManagerCommentsService(
    { id: user.id, role: user.role },

    params.orderId,
    query
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function createOrderManagerComment(
  req: Request,
  res: ValidatedResponse<CreateOrderManagerCommentInput, OrderParams>
): Promise<void> {
  const { body, params } = res.locals.validated;
  const user = req.user;

  if (!user) return;

  const data = await createOrderManagerCommentService(
    { id: user.id, role: user.role },

    params.orderId,
    body,
    res.locals.requestId
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.CREATED, data });
}

//===============================================================

export async function deleteOrderManagerComment(
  req: Request,
  res: ValidatedResponse<unknown, OrderCommentParams>
): Promise<void> {
  const { orderId, commentId } = res.locals.validated.params;
  const user = req.user;

  if (!user) return;

  const data = await deleteOrderManagerCommentService(
    { id: user.id, role: user.role },

    orderId,
    commentId,
    res.locals.requestId
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function updateOrderDetails(
  req: Request,
  res: ValidatedResponse<UpdateOrderDetailsInput, OrderParams>
): Promise<void> {
  const { body, params } = res.locals.validated;
  const user = req.user;

  if (!user) return;

  const data = await updateOrderDetailsService(
    { id: user.id, role: user.role },

    params.orderId,
    body,
    res.locals.requestId
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function updateOrderStatus(
  req: Request,
  res: ValidatedResponse<UpdateOrderStatusInput, OrderParams>
): Promise<void> {
  const { body, params } = res.locals.validated;
  const user = req.user;

  if (!user) return;

  const data = await updateOrderStatusService(
    { id: user.id, role: user.role },

    params.orderId,
    body,
    res.locals.requestId
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function cancelClientOrder(
  req: Request,
  res: ValidatedResponse<CancelClientOrderInput, OrderParams>
): Promise<void> {
  const user = req.user;

  if (!user) return;

  const { body, params } = res.locals.validated;

  const reason = CLIENT_ORDER_CANCEL_REASONS.find(
    (option) => option.code === body.reasonCode
  );

  if (!reason) return;

  const data = await updateOrderStatusService(
    { id: user.id, role: user.role },
    params.orderId,

    {
      status: 'rejected',

      rejectionReason:
        body.reasonCode === 'other' ? (body.otherReason ?? '') : reason.label,

      rejectionReasonCode: body.reasonCode,
    },
    res.locals.requestId
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}
