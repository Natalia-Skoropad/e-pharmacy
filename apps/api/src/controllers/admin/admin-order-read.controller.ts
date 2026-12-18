import type { Request } from 'express';

import { HTTP_STATUS } from '../../constants/http/httpStatus';

import type {
  AdminOrderListQuery,
  AdminOrderOptionsQuery,
} from '../../schemas/admin/orders/admin-order-read.schema';

import type { ValidatedResponse } from '../../types/http/validated-request';

import { listAdminOrderOptionsService } from '../../services/admin/orders/admin-order-options.service';
import { listAdminOrdersService } from '../../services/admin/orders/admin-order-list.service';

import { sendSuccessResponse } from '../../utils/http/apiResponse';

//===============================================================

export async function listAdminOrders(
  req: Request,
  res: ValidatedResponse<unknown, unknown, AdminOrderListQuery>
) {
  res.setHeader('Cache-Control', 'no-store');

  const data = await listAdminOrdersService(
    req.adminAuthorization,
    res.locals.validated.query
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function listAdminOrderOptions(
  req: Request,
  res: ValidatedResponse<unknown, unknown, AdminOrderOptionsQuery>
) {
  res.setHeader('Cache-Control', 'no-store');

  const data = await listAdminOrderOptionsService(
    req.adminAuthorization,
    res.locals.validated.query
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}
