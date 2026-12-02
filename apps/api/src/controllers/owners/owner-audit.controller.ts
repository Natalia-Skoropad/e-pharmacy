import type { Request } from 'express';

import { HTTP_STATUS } from '../../constants/http/httpStatus';

import type {
  OwnerAuditListQuery,
  OwnerAuditScopeQuery,
} from '../../schemas/owners/owner-audit.schema';

import {
  getOwnerAuditLogService,
  getOwnerAuditPhotoService,
  listOwnerAuditActorsService,
  listOwnerAuditLogsService,
} from '../../services/owners/owner-audit-read.service';

import type { ValidatedResponse } from '../../types/http/validated-request';

import { sendSuccessResponse } from '../../utils/http/apiResponse';
import { httpError } from '../../utils/http/httpError';

//===============================================================

function userId(req: Request): string {
  if (!req.user?.id)
    throw httpError(HTTP_STATUS.UNAUTHORIZED, 'Authentication is required.');

  return req.user.id;
}

//===============================================================

export async function listMyOwnerAuditLogs(
  req: Request,
  res: ValidatedResponse<unknown, unknown, OwnerAuditListQuery>
) {
  res.setHeader('Cache-Control', 'private, no-store');

  const data = await listOwnerAuditLogsService(
    userId(req),
    res.locals.validated.query
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function listMyOwnerAuditActors(
  req: Request,
  res: ValidatedResponse<unknown, unknown, OwnerAuditScopeQuery>
) {
  res.setHeader('Cache-Control', 'private, no-store');

  const data = await listOwnerAuditActorsService(
    userId(req),
    res.locals.validated.query
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getMyOwnerAuditLog(
  req: Request,
  res: ValidatedResponse<unknown, { auditLogId: string }, OwnerAuditScopeQuery>
) {
  res.setHeader('Cache-Control', 'private, no-store');

  const data = await getOwnerAuditLogService(
    userId(req),
    res.locals.validated.params.auditLogId,
    res.locals.validated.query
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getMyOwnerAuditPhoto(
  req: Request,

  res: ValidatedResponse<
    unknown,
    { auditLogId: string; side: 'before' | 'after' },
    OwnerAuditScopeQuery
  >
) {
  const { auditLogId, side } = res.locals.validated.params;

  const photo = await getOwnerAuditPhotoService(
    userId(req),
    auditLogId,
    side,
    res.locals.validated.query
  );

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  res.setHeader(
    'Content-Disposition',
    `inline; filename="audit-pharmacy-photo-${side}.${photo.mimeType.split('/')[1]}"`
  );

  res.contentType(photo.mimeType);
  res.status(HTTP_STATUS.OK).send(photo.content);
}
