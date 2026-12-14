import type { Request } from 'express';

import { HTTP_STATUS } from '../../constants/http/httpStatus';
import type {
  AdminClientListQuery,
  AdminClientOptionsQuery,
} from '../../schemas/clients/admin-client-read.schema';

import type { ValidatedResponse } from '../../types/http/validated-request';
import { sendSuccessResponse } from '../../utils/http/apiResponse';

import {
  listAdminClientsService,
  listAdminClientOptionsService,
  getAdminClientDetailService,
  getAdminClientOrderStatisticsService,
} from '../../services/admin/clients/admin-client-read.service';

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
