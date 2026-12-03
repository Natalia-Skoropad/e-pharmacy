import { Types, type ClientSession } from 'mongoose';

import { ProductDocumentFile } from '../../../models/catalog/productDocumentFile.model';
import { Product } from '../../../models/catalog/product.model';

import { PRODUCT_REQUEST_ATTACHMENT_RULES } from '../../../constants/catalog/product-request-validation';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { httpError } from '../../../utils/http/httpError';
import { decodeAndVerifyDocumentUpload } from '../../../utils/documents/documentUpload';

import type { ProductStoredDocument } from '../../../types/catalog/product';

import type { ProductRequestDocumentUploadInput } from '../../../schemas/catalog/product-request-document.schema';
import type { AdminProductDraftInput } from '../../../schemas/catalog/admin-product.schema';

//===================================================================

const PRIVATE_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

//===================================================================

export async function uploadAdminProductDocument(
  actor: string,
  input: ProductRequestDocumentUploadInput
) {
  const verified = decodeAndVerifyDocumentUpload(
    input,
    PRODUCT_REQUEST_ATTACHMENT_RULES
  );

  const file = await ProductDocumentFile.create({
    name: input.name,
    ...verified,
    uploadedByUserId: actor,
    expiresAt: new Date(Date.now() + PRIVATE_UPLOAD_TTL_MS),
  });

  return {
    document: {
      documentId: String(file._id),
      name: file.name,
      type: file.type,
      size: file.size,
    },
  };
}

//===================================================================

type Selection = NonNullable<AdminProductDraftInput['additionalFiles']>[number];

//===================================================================

export async function resolveAdminProductDocuments(
  productId: Types.ObjectId,
  actor: string,
  selections: readonly Selection[],
  session: ClientSession
): Promise<ProductStoredDocument[]> {
  const result: ProductStoredDocument[] = [];
  const seen = new Set<string>();

  if (
    selections.length > PRODUCT_REQUEST_ATTACHMENT_RULES.maxFiles ||
    selections.reduce((sum, file) => sum + file.size, 0) >
      PRODUCT_REQUEST_ATTACHMENT_RULES.maxTotalSizeBytes
  )
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Product document quota exceeded.'
    );

  for (const file of selections) {
    if (file.documentId) {
      if (seen.has(file.documentId.toLowerCase()))
        throw httpError(HTTP_STATUS.BAD_REQUEST, 'Duplicate product document.');

      seen.add(file.documentId.toLowerCase());

      const existing = await ProductDocumentFile.findOneAndUpdate(
        {
          _id: file.documentId,
          name: file.name,
          type: file.type,
          size: file.size,

          $or: [
            { productId, attachedAt: { $exists: true } },
            {
              uploadedByUserId: actor,
              productId: { $exists: false },
              attachedAt: { $exists: false },
              expiresAt: { $gt: new Date() },
            },
          ],
        },
        {
          $set: { productId, attachedAt: new Date() },
          $unset: { expiresAt: '' },
        },
        { session, returnDocument: 'after' }
      );

      if (!existing)
        throw httpError(
          HTTP_STATUS.BAD_REQUEST,
          'Product document is missing or belongs to another product.'
        );

      result.push({
        documentId: String(existing._id),
        name: existing.name,
        type: existing.type,
        size: existing.size,
      });
    } else {
      if (!file.dataUrl)
        throw httpError(
          HTTP_STATUS.BAD_REQUEST,
          'Document content is missing.'
        );

      const verified = decodeAndVerifyDocumentUpload(
        { ...file, dataUrl: file.dataUrl },
        PRODUCT_REQUEST_ATTACHMENT_RULES
      );

      const [created] = await ProductDocumentFile.create(
        [
          {
            name: file.name,
            ...verified,
            uploadedByUserId: actor,
            productId,
            attachedAt: new Date(),
          },
        ],
        { session }
      );

      result.push({
        documentId: String(created._id),
        name: created.name,
        type: created.type,
        size: created.size,
      });
    }
  }

  return result;
}

//===================================================================

export async function reconcileAdminProductDocuments(
  productId: Types.ObjectId,
  selected: readonly ProductStoredDocument[],
  session: ClientSession
) {
  await ProductDocumentFile.deleteMany({
    productId,
    _id: { $nin: selected.map((file) => new Types.ObjectId(file.documentId)) },
  }).session(session);
}

//===================================================================

export async function downloadAdminProductDocument(
  productId: string,
  documentId: string
) {
  const product = await Product.findById(productId).select('+additionalFiles');

  if (
    !product?.additionalFiles?.some(
      (file: ProductStoredDocument) => file.documentId === documentId
    )
  )
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product document was not found.');

  const file = await ProductDocumentFile.findOne({
    _id: documentId,
    productId,
    attachedAt: { $exists: true },
  }).select('+content');

  if (!file?.content)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product document was not found.');

  return {
    name: file.name,
    type: file.type,
    content: Buffer.from(file.content),
  };
}
