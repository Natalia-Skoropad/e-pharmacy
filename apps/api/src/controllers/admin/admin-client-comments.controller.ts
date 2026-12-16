import type { Request } from 'express';

import { HTTP_STATUS } from '../../constants/http/httpStatus';

import type { AdminClientCommentTargetParams } from '../../schemas/clients/client-admin-comment.schema';

import type {
  CreateClientAdminCommentInput,
  ClientAdminCommentParams,
} from '../../schemas/clients/client-admin-comment.schema';

import {
  createClientAdminCommentService,
  deleteClientAdminCommentService,
  listClientAdminCommentsService,
} from '../../services/admin/clients/client-admin-comment.service';

import type { ValidatedResponse } from '../../types/http/validated-request';
import { sendSuccessResponse } from '../../utils/http/apiResponse';

//===============================================================

// Domain controller handlers; imported directly by routes.

export async function listClientAdminCommentsByAdmin(
  _req: Request,
  res: ValidatedResponse<unknown, AdminClientCommentTargetParams>
): Promise<void> {
  const comments = await listClientAdminCommentsService(
    res.locals.validated.params.clientId
  );

  res.setHeader('Cache-Control', 'private, no-store');

  sendSuccessResponse({
    res,
    statusCode: HTTP_STATUS.OK,
    data: { comments },
  });
}

//===============================================================

export async function createClientAdminCommentByAdmin(
  req: Request,
  res: ValidatedResponse<
    CreateClientAdminCommentInput,
    AdminClientCommentTargetParams
  >
): Promise<void> {
  const adminUserId = req.user?.id;

  if (!adminUserId) return;

  const requestId = res.locals.requestId;

  if (!requestId) {
    throw new Error('Request id is required for client comment audit.');
  }

  const comment = await createClientAdminCommentService(
    res.locals.validated.params.clientId,
    adminUserId,
    res.locals.validated.body,
    requestId
  );

  res.setHeader('Cache-Control', 'private, no-store');

  sendSuccessResponse({
    res,
    statusCode: HTTP_STATUS.CREATED,
    message: 'Client comment was created successfully.',
    data: { comment },
  });
}

//===============================================================

export async function deleteClientAdminCommentByAdmin(
  req: Request,
  res: ValidatedResponse<unknown, ClientAdminCommentParams>
): Promise<void> {
  const adminUserId = req.user?.id;

  if (!adminUserId) return;

  const requestId = res.locals.requestId;

  if (!requestId) {
    throw new Error('Request id is required for client comment audit.');
  }

  const { clientId, commentId } = res.locals.validated.params;

  await deleteClientAdminCommentService(
    clientId,
    commentId,
    adminUserId,
    requestId
  );

  res.setHeader('Cache-Control', 'private, no-store');
  res.status(HTTP_STATUS.NO_CONTENT).end();
}
