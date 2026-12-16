import type { Request } from 'express';

import { HTTP_STATUS } from '../../constants/http/httpStatus';

import type {
  AdminClientSalesQuery,
  AdminClientPharmaciesQuery,
  AdminClientProductsQuery,
  AdminClientStatusInput,
  AdminClientListQuery,
  AdminClientOptionsQuery,
} from '../../schemas/clients/admin-client-read.schema';

import type { ValidatedResponse } from '../../types/http/validated-request';

import { sendSuccessResponse } from '../../utils/http/apiResponse';
import { httpError } from '../../utils/http/httpError';

import {
  listAdminClientsService,
  listAdminClientOptionsService,
  getAdminClientDetailService,
  getAdminClientOrderStatisticsService,
  getAdminClientSalesStatisticsService,
} from '../../services/admin/clients/admin-client-read.service';

import { getAdminClientProductsService } from '../../services/admin/clients/admin-client-products.service';
import { getAdminClientPharmaciesService } from '../../services/admin/clients/admin-client-pharmacies.service';
import { updateAdminClientStatusService } from '../../services/admin/clients/admin-client-status.service';

//===============================================================

export async function listAdminClients(
  _req: Request,
  res: ValidatedResponse<unknown, unknown, AdminClientListQuery>
) {
  const data = await listAdminClientsService(res.locals.validated.query);

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function listAdminClientOptions(
  _req: Request,
  res: ValidatedResponse<unknown, unknown, AdminClientOptionsQuery>
) {
  const data = await listAdminClientOptionsService(res.locals.validated.query);

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getAdminClientDetail(
  req: Request,
  res: ValidatedResponse<unknown, { clientId: string }>
) {
  const data = await getAdminClientDetailService(
    res.locals.validated.params.clientId,
    req.adminAuthorization
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getAdminClientOrderStatistics(
  _req: Request,
  res: ValidatedResponse<unknown, { clientId: string }>
) {
  const data = await getAdminClientOrderStatisticsService(
    res.locals.validated.params.clientId
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function updateAdminClientStatus(
  req: Request,
  res: ValidatedResponse<AdminClientStatusInput, { clientId: string }>
) {
  if (!req.user?.id)
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Admin access is required.');

  if (!res.locals.requestId)
    throw new Error('Request id is required for client lifecycle audit.');

  const { clientId } = res.locals.validated.params;

  await updateAdminClientStatusService(
    clientId,
    res.locals.validated.body,
    req.user.id,
    res.locals.requestId
  );

  const data = await getAdminClientDetailService(
    clientId,
    req.adminAuthorization
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getAdminClientSalesStatistics(
  _req: Request,
  res: ValidatedResponse<unknown, { clientId: string }, AdminClientSalesQuery>
) {
  const { params, query } = res.locals.validated;

  const data = await getAdminClientSalesStatisticsService(
    params.clientId,
    query
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===================================================================

export async function getAdminClientPharmacies(
  _req: Request,

  res: ValidatedResponse<
    unknown,
    { clientId: string },
    AdminClientPharmaciesQuery
  >
) {
  const { params, query } = res.locals.validated;
  const data = await getAdminClientPharmaciesService(params.clientId, query);

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===================================================================

export async function getAdminClientProducts(
  _req: Request,

  res: ValidatedResponse<
    unknown,
    { clientId: string },
    AdminClientProductsQuery
  >
) {
  const { params, query } = res.locals.validated;
  const data = await getAdminClientProductsService(params.clientId, query);

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}
