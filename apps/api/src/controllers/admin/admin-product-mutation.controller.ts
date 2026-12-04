import type { Request } from 'express';

import type { ValidatedResponse } from '../../types/http/validated-request';
import { HTTP_STATUS } from '../../constants/http/httpStatus';
import { sendSuccessResponse } from '../../utils/http/apiResponse';

import type {
  AdminProductCreateInput,
  AdminProductUpdateInput,
  AdminProductStatusInput,
} from '../../schemas/catalog/admin-product-mutation.schema';

import type { ProductRequestDocumentUploadInput } from '../../schemas/catalog/product-request-document.schema';

import {
  createAdminProduct,
  updateAdminProduct,
  deleteAdminProduct,
  downloadAdminProductPhoto,
} from '../../services/admin/catalog/admin-product-mutation.service';

import {
  getAdminProductAccess,
  assertAdminProductOperation,
} from '../../services/admin/catalog/admin-product-access';

import {
  uploadAdminProductDocument,
  downloadAdminProductDocument,
} from '../../services/admin/catalog/admin-product-documents';

import { getAdminProductSource } from '../../services/admin/catalog/admin-product-source.service';
import { changeAdminProductStatus } from '../../services/admin/catalog/admin-product-status.service';
import type { ManagedPhotoSize } from '../../services/media/managed-photo.service';

import { documentAttachmentDisposition } from '../shared/document-attachment';

//===============================================================

function actor(req: Request): string {
  if (!req.user?.id) throw new Error('Authenticated Admin is missing.');

  return req.user.id;
}

//===============================================================

export async function createProduct(
  req: Request,
  res: ValidatedResponse<AdminProductCreateInput>
) {
  const input = res.locals.validated.body;
  const access = getAdminProductAccess(req.adminAuthorization);

  if (input.form.sourceRequestId)
    assertAdminProductOperation(req.adminAuthorization, 'canCreateFromRequest');

  const data = await createAdminProduct(
    input.form,
    actor(req),
    res.locals.requestId,
    input,
    access.canCreateFromRequest
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.CREATED, data });
}

//===============================================================

export async function updateProduct(
  req: Request,
  res: ValidatedResponse<AdminProductUpdateInput, { productId: string }>
) {
  const data = await updateAdminProduct(
    res.locals.validated.params.productId,
    res.locals.validated.body,
    actor(req),
    res.locals.requestId,
    getAdminProductAccess(req.adminAuthorization).canActivateFromRequest
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function deleteProduct(
  req: Request,

  res: ValidatedResponse<
    unknown,
    { productId: string },
    { expectedRevision: string }
  >
) {
  await deleteAdminProduct(
    res.locals.validated.params.productId,
    res.locals.validated.query.expectedRevision,
    actor(req),
    res.locals.requestId,
    getAdminProductAccess(req.adminAuthorization).canDeleteFromRequest
  );

  res.setHeader('Cache-Control', 'no-store');
  res.status(HTTP_STATUS.NO_CONTENT).end();
}

//===============================================================

export async function uploadProductDocument(
  req: Request,
  res: ValidatedResponse<ProductRequestDocumentUploadInput>
) {
  if (!getAdminProductAccess(req.adminAuthorization).canCreate)
    assertAdminProductOperation(req.adminAuthorization, 'canEdit');

  const data = await uploadAdminProductDocument(
    actor(req),
    res.locals.validated.body
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.CREATED, data });
}

//===============================================================

export async function downloadProductDocument(
  _req: Request,
  res: ValidatedResponse<unknown, { productId: string; documentId: string }>
) {
  const { productId, documentId } = res.locals.validated.params;
  const file = await downloadAdminProductDocument(productId, documentId);

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', file.type);
  res.setHeader('Content-Length', String(file.content.byteLength));

  res.setHeader(
    'Content-Disposition',
    documentAttachmentDisposition(file.name)
  );

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(HTTP_STATUS.OK).send(file.content);
}

//===============================================================

export async function downloadProductPhoto(
  _req: Request,
  res: ValidatedResponse<unknown, { productId: string; size: ManagedPhotoSize }>
) {
  const { productId, size } = res.locals.validated.params;
  const bytes = await downloadAdminProductPhoto(productId, size);

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'image/webp');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(HTTP_STATUS.OK).send(bytes);
}

//===============================================================

export async function changeProductStatus(
  req: Request,
  res: ValidatedResponse<AdminProductStatusInput, { productId: string }>
) {
  const data = await changeAdminProductStatus(
    res.locals.validated.params.productId,
    res.locals.validated.body,
    actor(req),
    res.locals.requestId,
    getAdminProductAccess(req.adminAuthorization).canActivateFromRequest
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getProductSource(
  _req: Request,
  res: ValidatedResponse<unknown, { requestId: string }>
) {
  const data = await getAdminProductSource(
    res.locals.validated.params.requestId
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}
