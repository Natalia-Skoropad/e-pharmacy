import { createHash } from 'node:crypto';
import { Types, type ClientSession } from 'mongoose';

import { Product } from '../../../models/catalog/product.model';
import { ProductRequest } from '../../../models/catalog/productRequest.model';
import { ProductRequestDocumentFile } from '../../../models/catalog/productRequestDocumentFile.model';

import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
} from '../../../constants/admin/audit/admin-audit';

import { PRODUCT_REQUEST_ERROR_CODES } from '../../../constants/catalog/product-request';
import { PRODUCT_REQUEST_ATTACHMENT_RULES } from '../../../constants/catalog/product-request-validation';

import { httpError } from '../../../utils/http/httpError';

import type { ProductRequestEntity } from '../../../types/catalog/product-request';
import type { ProductEntity } from '../../../types/catalog/product';

import {
  getProductRequestHistoryActorName,
  serializeProductRequestDetail,
} from '../../catalog/product-request-history-actor';

import {
  getStatusHistoryCopy,
  type ProductRequestDocument,
} from '../../catalog/product-request-projection';

import {
  getProductCategoryReferenceMap,
  getProductCategoryReferenceOrThrow,
} from '../../catalog/product-category.service';

import { appendAdminAuditLog } from '../audit/admin-audit-write.service';

//===================================================================

function conflict(message: string): never {
  throw httpError(
    HTTP_STATUS.CONFLICT,
    message,
    undefined,
    PRODUCT_REQUEST_ERROR_CODES.APPROVAL_PRODUCT_CONFLICT
  );
}

//===================================================================

export async function loadProductSource(
  id: string,
  revision?: string,
  session?: ClientSession
) {
  const query = ProductRequest.findById(id);
  const request = await (session ? query.session(session) : query);

  if (!request)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product request was not found.');

  if (
    request.status !== 'on_moderation' ||
    request.reviewState ||
    request.productId
  )
    conflict('Only a pending moderation request can be a product source.');

  if (revision && request.updatedAt.toISOString() !== revision)
    conflict('The source request has changed. Reload the form.');

  return request;
}

//===================================================================

// Serialize cross-collection operations with the request's existing status/edit
// writers. The internal write is not a user-visible revision or status event.
export async function lockProductSource(
  id: string,
  session: ClientSession,
  revision?: string
) {
  const request = await loadProductSource(id, revision, session);

  const locked = await ProductRequest.updateOne(
    {
      _id: id,
      status: 'on_moderation',
      updatedAt: request.updatedAt,
      reviewState: null,
      productId: null,
    },
    { $inc: { productSourceRevision: 1 } },
    { session, timestamps: false }
  );

  if (locked.matchedCount !== 1) conflict('The source request has changed.');

  return request;
}

//===================================================================

export async function getAdminProductSource(id: string) {
  const request = await loadProductSource(id);

  const linked = await Product.findOne({ sourceRequestId: id })
    .select('_id status')
    .lean();

  const matching =
    linked ??
    (await Product.findOne({
      $or: [
        { article: request.article },
        { 'pendingPublication.article': request.article },
      ],
    })
      .select('_id status')
      .lean());

  const categories = await getProductCategoryReferenceMap(
    request.categoryId ? [request.categoryId] : []
  );

  return {
    request: {
      ...(await serializeProductRequestDetail(
        request.toObject() as unknown as ProductRequestDocument,
        0,

        request.categoryId
          ? getProductCategoryReferenceOrThrow(categories, request.categoryId)
          : undefined
      )),

      // Keep the positional source-document selection contract; do not send legacy binary attachments.
      additionalFiles: (request.additionalFiles ?? []).map(
        ({
          name,
          type,
          size,
          documentId,
        }: NonNullable<ProductRequestEntity['additionalFiles']>[number]) => ({
          name,
          type,
          size,
          ...(documentId ? { documentId } : {}),
        })
      ),
    },

    existingProduct: matching
      ? {
          id: String(matching._id),
          status: matching.status,
          linked: Boolean(linked),
        }
      : null,
  };
}

//===================================================================

// Copy bytes into Product storage. Never attach or delete the source's IDs.
export async function copySourceDocuments(
  request: ProductRequestEntity & { _id: Types.ObjectId },
  indexes: readonly number[] | undefined,
  session: ClientSession
) {
  const files = request.additionalFiles ?? [];
  const selected = indexes ?? files.map((_, index) => index);

  if (
    selected.length > PRODUCT_REQUEST_ATTACHMENT_RULES.maxFiles ||
    selected.reduce((sum, index) => sum + (files[index]?.size ?? 0), 0) >
      PRODUCT_REQUEST_ATTACHMENT_RULES.maxTotalSizeBytes
  )
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Product document quota exceeded.'
    );

  const result: Array<{
    name: string;
    type: string;
    size: number;
    dataUrl: string;
  }> = [];

  const seen = new Set<number>();

  for (const index of selected) {
    const file = files[index];

    if (!file || seen.has(index))
      throw httpError(
        HTTP_STATUS.BAD_REQUEST,
        'Invalid source document selection.'
      );

    seen.add(index);

    let dataUrl = file.dataUrl;

    if (file.documentId) {
      const stored = await ProductRequestDocumentFile.findOne({
        _id: file.documentId,
        requestId: request._id,
        name: file.name,
        type: file.type,
        size: file.size,
        attachedAt: { $type: 'date' },
      })
        .select('+content')
        .session(session);

      if (!stored?.content) conflict('A source document is missing.');

      const bytes = Buffer.from(stored.content);

      if (
        bytes.length !== file.size ||
        createHash('sha256').update(bytes).digest('hex') !== stored.sha256
      )
        conflict('A source document is incomplete.');

      dataUrl = `data:${file.type};base64,${bytes.toString('base64')}`;
    }

    if (!dataUrl) conflict('A source document is missing.');

    result.push({ name: file.name, type: file.type, size: file.size, dataUrl });
  }

  return result;
}

//===================================================================

// Must be called only by activation, within the same session as Product/audit.
export async function approveProductSource(
  request: Awaited<ReturnType<typeof lockProductSource>>,
  product: ProductEntity,
  id: string,
  actor: string,
  session: ClientSession,
  requestId?: string
) {
  const before = {
    status: request.status,
    productId: null,
    categoryId: request.categoryId ? String(request.categoryId) : null,
    reviewState: request.reviewState ?? null,
    rejectionReason: request.rejectionReason ?? null,
    cancelledBy: request.cancelledBy ?? null,
  };

  request.status = 'approved';
  request.productId = new Types.ObjectId(id);

  if (request.categoryMode === 'custom')
    request.categoryId = product.categoryId;

  request.reviewState = undefined;
  request.rejectionReason = undefined;
  request.cancelledBy = undefined;

  request.history = [
    ...(request.history ?? []),
    {
      status: 'approved',
      ...getStatusHistoryCopy('approved'),
      createdAt: new Date(),

      actorNameSnapshot: await getProductRequestHistoryActorName(
        actor,
        session
      ),
    },
  ];

  await request.save({ session });

  const after = {
    status: request.status,
    productId: id,
    categoryId: request.categoryId ? String(request.categoryId) : null,
    reviewState: null,
    rejectionReason: null,
    cancelledBy: null,
  };

  const legacyPharmacy =
    !request.ownerId && request.pharmacyId
      ? await Pharmacy.findById(request.pharmacyId)
          .select('ownerId')
          .session(session)
          .lean<{ ownerId: Types.ObjectId } | null>()
      : null;

  const ownerId = request.ownerId ?? legacyPharmacy?.ownerId;

  await appendAdminAuditLog({
    actorUserId: actor,
    action: ADMIN_AUDIT_ACTIONS.PRODUCT_REQUEST_STATUS_CHANGED,
    section: ADMIN_AUDIT_SECTIONS.PRODUCT_REQUESTS,
    entityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST,
    entityId: String(request._id),
    entityLabel: request.name,

    ...(ownerId
      ? {
          scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
          scopeEntityId: String(ownerId),
        }
      : {}),

    before,
    after,

    changedFields: Object.keys(after).filter(
      (key) =>
        before[key as keyof typeof before] !== after[key as keyof typeof after]
    ),

    requestId: requestId ?? String(new Types.ObjectId()),
    session,
  });
}
