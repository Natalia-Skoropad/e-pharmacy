import type { Request } from 'express';

import { HTTP_STATUS } from '../../constants/http/httpStatus';

import { Product } from '../../models/catalog/product.model';

import { httpError } from '../../utils/http/httpError';
import { sendSuccessResponse } from '../../utils/http/apiResponse';
import type { ValidatedResponse } from '../../types/http/validated-request';

import type { AdminAuditListQuery } from '../../schemas/admin/audit/admin-audit.schema';
import type { CreatePharmacyAdminCommentInput } from '../../schemas/admin/pharmacies/pharmacy-admin-comment.schema';

import {
  listProductAdminCommentsService,
  createProductAdminCommentService,
  deleteProductAdminCommentService,
} from '../../services/admin/catalog/product-admin-comment.service';

import {
  listAdminAuditLogsService,
  getAdminAuditLogService,
} from '../../services/admin/audit/admin-audit-read.service';

import { listAdminAuditActorsService } from '../../services/admin/audit/admin-audit-actors.service';

//===============================================================

type Params = { productId: string };

//===============================================================

async function assertProduct(productId: string) {
  if (!(await Product.exists({ _id: productId })))
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product was not found.');
}

//===============================================================

export async function listProductAdminComments(
  _req: Request,
  res: ValidatedResponse<unknown, Params>
) {
  const comments = await listProductAdminCommentsService(
    res.locals.validated.params.productId
  );

  res.setHeader('Cache-Control', 'private, no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data: { comments } });
}

//===============================================================

export async function createProductAdminComment(
  req: Request,
  res: ValidatedResponse<CreatePharmacyAdminCommentInput, Params>
) {
  if (!req.user?.id)
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Admin account is required.');

  if (!res.locals.requestId)
    throw new Error('Request id is required for audit.');

  const comment = await createProductAdminCommentService(
    res.locals.validated.params.productId,
    req.user.id,
    res.locals.validated.body,
    res.locals.requestId
  );

  res.setHeader('Cache-Control', 'private, no-store');

  sendSuccessResponse({
    res,
    statusCode: HTTP_STATUS.CREATED,
    data: { comment },
  });
}

//===============================================================

export async function deleteProductAdminComment(
  req: Request,
  res: ValidatedResponse<unknown, Params & { commentId: string }>
) {
  if (!req.user?.id)
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Admin account is required.');

  if (!res.locals.requestId)
    throw new Error('Request id is required for audit.');

  const { productId, commentId } = res.locals.validated.params;

  await deleteProductAdminCommentService(
    productId,
    commentId,
    req.user.id,
    res.locals.requestId
  );

  res.setHeader('Cache-Control', 'private, no-store');
  res.status(HTTP_STATUS.NO_CONTENT).end();
}

//===============================================================

export async function listProductActivity(
  _req: Request,
  res: ValidatedResponse<unknown, Params, AdminAuditListQuery>
) {
  const { productId } = res.locals.validated.params;

  await assertProduct(productId);

  const data = await listAdminAuditLogsService(res.locals.validated.query, {
    productId,
  });

  res.setHeader('Cache-Control', 'private, no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function listProductActivityActors(
  _req: Request,
  res: ValidatedResponse<unknown, Params>
) {
  const { productId } = res.locals.validated.params;

  await assertProduct(productId);

  const data = await listAdminAuditActorsService({
    productId,
  });

  res.setHeader('Cache-Control', 'private, no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getProductActivityDetails(
  _req: Request,
  res: ValidatedResponse<unknown, Params & { auditLogId: string }>
) {
  const { productId, auditLogId } = res.locals.validated.params;

  await assertProduct(productId);

  const auditLog = await getAdminAuditLogService(auditLogId, {
    productId,
  });

  res.setHeader('Cache-Control', 'private, no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data: { auditLog } });
}
