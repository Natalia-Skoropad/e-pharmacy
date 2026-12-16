import type { Request } from 'express';

import { USER_ROLES } from '../../constants/auth/auth';
import { HTTP_STATUS } from '../../constants/http/httpStatus';

import { User } from '../../models/accounts/user.model';
import type { AdminAuditListQuery } from '../../schemas/admin/audit/admin-audit.schema';

import { listAdminAuditActorsService } from '../../services/admin/audit/admin-audit-actors.service';

import {
  getAdminAuditLogService,
  listAdminAuditLogsService,
} from '../../services/admin/audit/admin-audit-read.service';

import type { ValidatedResponse } from '../../types/http/validated-request';

import { sendSuccessResponse } from '../../utils/http/apiResponse';
import { httpError } from '../../utils/http/httpError';

//===============================================================

type Params = { clientId: string };

//===============================================================

async function assertClient(clientId: string): Promise<void> {
  if (!(await User.exists({ _id: clientId, role: USER_ROLES.CLIENT }))) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Client was not found.');
  }
}

//===============================================================

export async function listClientActivity(
  _req: Request,
  res: ValidatedResponse<unknown, Params, AdminAuditListQuery>
) {
  const { clientId } = res.locals.validated.params;

  await assertClient(clientId);

  const data = await listAdminAuditLogsService(res.locals.validated.query, {
    clientId,
  });

  res.setHeader('Cache-Control', 'private, no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function listClientActivityActors(
  _req: Request,
  res: ValidatedResponse<unknown, Params>
) {
  const { clientId } = res.locals.validated.params;

  await assertClient(clientId);

  const data = await listAdminAuditActorsService({ clientId });

  res.setHeader('Cache-Control', 'private, no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getClientActivityDetails(
  _req: Request,
  res: ValidatedResponse<unknown, Params & { auditLogId: string }>
) {
  const { clientId, auditLogId } = res.locals.validated.params;

  await assertClient(clientId);

  const auditLog = await getAdminAuditLogService(auditLogId, { clientId });

  res.setHeader('Cache-Control', 'private, no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data: { auditLog } });
}
