import type { Request, Response } from 'express';

import { ADMIN_PERMISSIONS } from '../../constants/admin/access/admin-permissions';
import { HTTP_STATUS } from '../../constants/http/httpStatus';

import type {
  AdminAuditListQuery,
  AdminAuditActorsQuery,
  AdminAuditLogParams,
  AdminAuditDetailsQuery,
  AdminAuditPhotoParams,
  AdminPharmacyAuditPhotoParams,
} from '../../schemas/admin/audit/admin-audit.schema';

import {
  getAdminAuditLogService,
  listAdminAuditLogsService,
} from '../../services/admin/audit/admin-audit-read.service';

import {
  listAdminAuditActorsService,
  listAdminAuditOwnerOptionsService,
} from '../../services/admin/audit/admin-audit-actors.service';

import { getAdminAuditPhotoService } from '../../services/admin/audit/admin-audit-photo.service';
import { hasAdminPermission } from '../../services/admin/access/admin-permission-evaluator';

import type { ValidatedResponse } from '../../types/http/validated-request';
import { sendSuccessResponse } from '../../utils/http/apiResponse';

//===============================================================

export async function getAdminAuditLogs(
  _req: Request,
  res: ValidatedResponse<unknown, unknown, AdminAuditListQuery>
): Promise<void> {
  const data = await listAdminAuditLogsService(
    res.locals.validated.query,
    undefined,

    hasAdminPermission(_req.adminAuthorization, ADMIN_PERMISSIONS.orders.view),
    hasAdminPermission(_req.adminAuthorization, ADMIN_PERMISSIONS.clients.view)
  );

  res.setHeader('Cache-Control', 'no-store');

  sendSuccessResponse({
    res,
    statusCode: HTTP_STATUS.OK,
    data,
  });
}

//===============================================================

export async function getAdminAuditActors(
  _req: Request,
  res: ValidatedResponse<unknown, unknown, AdminAuditActorsQuery>
): Promise<void> {
  const query = res.locals.validated.query;

  const includeOrders = hasAdminPermission(
    _req.adminAuthorization,
    ADMIN_PERMISSIONS.orders.view
  );

  const data = query.ownerOptions
    ? await listAdminAuditOwnerOptionsService(query, includeOrders)
    : await listAdminAuditActorsService(
        query.orderId
          ? { orderId: query.orderId }
          : query.ownerUserId
            ? { ownerUserId: query.ownerUserId }
            : query.scopeOwnerId
              ? { ownerId: query.scopeOwnerId }
              : undefined,

        includeOrders,

        hasAdminPermission(
          _req.adminAuthorization,
          ADMIN_PERMISSIONS.clients.view
        )
      );

  res.setHeader('Cache-Control', 'no-store');

  sendSuccessResponse({
    res,
    statusCode: HTTP_STATUS.OK,
    data,
  });
}

//===============================================================

export async function getAdminAuditLogDetails(
  _req: Request,
  res: ValidatedResponse<unknown, AdminAuditLogParams, AdminAuditDetailsQuery>
): Promise<void> {
  const auditLog = await getAdminAuditLogService(
    res.locals.validated.params.auditLogId,

    res.locals.validated.query.orderId
      ? { orderId: res.locals.validated.query.orderId }
      : res.locals.validated.query.scopeOwnerId
        ? { ownerId: res.locals.validated.query.scopeOwnerId }
        : undefined,

    hasAdminPermission(_req.adminAuthorization, ADMIN_PERMISSIONS.orders.view),
    hasAdminPermission(_req.adminAuthorization, ADMIN_PERMISSIONS.clients.view)
  );

  res.setHeader('Cache-Control', 'no-store');

  sendSuccessResponse({
    res,
    statusCode: HTTP_STATUS.OK,
    data: { auditLog },
  });
}

//===============================================================

async function sendAuditPhoto(
  res: Response,
  auditLogId: string,
  side: 'before' | 'after',
  pharmacyId?: string
): Promise<void> {
  const photo = await getAdminAuditPhotoService(auditLogId, side, pharmacyId);

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  res.setHeader(
    'Content-Disposition',
    `inline; filename="audit-pharmacy-photo-${side}.${photo.mimeType.split('/')[1]}"`
  );

  res.contentType(photo.mimeType);
  res.status(HTTP_STATUS.OK).send(photo.content);
}

//===================================================================

export async function getAdminAuditPhoto(
  _req: Request,
  res: ValidatedResponse<unknown, AdminAuditPhotoParams>
): Promise<void> {
  const { auditLogId, side } = res.locals.validated.params;

  await sendAuditPhoto(res, auditLogId, side);
}

//===================================================================

export async function getAdminScopedPharmacyAuditPhoto(
  _req: Request,
  res: ValidatedResponse<unknown, AdminPharmacyAuditPhotoParams>
): Promise<void> {
  const { auditLogId, side, pharmacyId } = res.locals.validated.params;

  await sendAuditPhoto(res, auditLogId, side, pharmacyId);
}
