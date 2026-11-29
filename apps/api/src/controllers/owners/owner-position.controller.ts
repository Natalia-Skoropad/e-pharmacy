import type { Request } from 'express';

import { HTTP_STATUS } from '../../constants/http/httpStatus';

import type {
  AdminPositionParams,
  AdminSettingsDictionaryListQuery,
  CreateAdminSettingsDictionaryItemInput,
} from '../../schemas/admin/settings/admin-settings.schema';

import {
  createOwnerPositionService,
  deleteOwnerPositionService,
  listOwnerPositionsService,
  updateOwnerPositionService,
} from '../../services/owners/owner-position.service';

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

export async function listMyPositions(
  req: Request,
  res: ValidatedResponse<unknown, unknown, AdminSettingsDictionaryListQuery>
) {
  res.setHeader('Cache-Control', 'private, no-store');

  const data = await listOwnerPositionsService(
    userId(req),
    res.locals.validated.query
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function createMyPosition(
  req: Request,
  res: ValidatedResponse<CreateAdminSettingsDictionaryItemInput>
) {
  res.setHeader('Cache-Control', 'private, no-store');

  const position = await createOwnerPositionService(
    userId(req),
    res.locals.validated.body,
    res.locals.requestId
  );

  sendSuccessResponse({
    res,
    statusCode: HTTP_STATUS.CREATED,
    message: 'Position was created successfully.',
    data: { position },
  });
}

//===============================================================

export async function updateMyPosition(
  req: Request,

  res: ValidatedResponse<
    CreateAdminSettingsDictionaryItemInput,
    AdminPositionParams
  >
) {
  res.setHeader('Cache-Control', 'private, no-store');

  const position = await updateOwnerPositionService(
    userId(req),
    res.locals.validated.params.positionId,
    res.locals.validated.body,
    res.locals.requestId
  );

  sendSuccessResponse({
    res,
    statusCode: HTTP_STATUS.OK,
    message: 'Position was updated successfully.',
    data: { position },
  });
}

//===============================================================

export async function deleteMyPosition(
  req: Request,
  res: ValidatedResponse<unknown, AdminPositionParams>
) {
  res.setHeader('Cache-Control', 'private, no-store');

  await deleteOwnerPositionService(
    userId(req),
    res.locals.validated.params.positionId,
    res.locals.requestId
  );

  res.status(HTTP_STATUS.NO_CONTENT).end();
}
