import mongoose, { Types, type ClientSession } from 'mongoose';

import { Product } from '../../../models/catalog/product.model';
import { ProductCategory } from '../../../models/catalog/productCategory.model';
import { OwnerProductSelection } from '../../../models/catalog/ownerProductSelection.model';
import { ProductRequest } from '../../../models/catalog/productRequest.model';

import { ProductOffer } from '../../../models/inventory/productOffer.model';
import { StockMovement } from '../../../models/inventory/stockMovement.model';

import { Order } from '../../../models/orders/order.model';
import { ProductReview } from '../../../models/reviews/productReview.model';
import { Client } from '../../../models/clients/client.model';
import { PharmacyNote } from '../../../models/pharmacies/pharmacyNote.model';

import { HTTP_STATUS } from '../../../constants/http/httpStatus';
import { PRODUCT_REQUEST_IMAGE_RULES } from '../../../constants/catalog/product-request-validation';

import { httpError } from '../../../utils/http/httpError';
import { hasMongoDuplicateKeyCode } from '../../../utils/database/mongoError';
import { decodeAndVerifyDocumentUpload } from '../../../utils/documents/documentUpload';

import type { AdminProductDraftInput } from '../../../schemas/catalog/admin-product.schema';
import type { AdminProductUpdateInput } from '../../../schemas/catalog/admin-product-mutation.schema';

import type { ProductStoredImage } from '../../../types/catalog/product';

import { assertArticleAvailable } from '../../catalog/product-request-articles';
import { lockProductArticles } from '../../catalog/product-article-lock';

import {
  storeManagedPhoto,
  readManagedPhoto,
  removePrivateProductPhoto,
  type ManagedPhotoSize,
} from '../../media/managed-photo.service';

import {
  resolveAdminProductDocuments,
  reconcileAdminProductDocuments,
} from './admin-product-documents';

import {
  ADMIN_AUDIT_ACTIONS,
  auditProductMutation,
  productAuditSnapshot,
  productChangedFields,
} from './admin-product-audit';

//===================================================================

const internalFields =
  '+sourceRequestId +customCategory +noteForAdmin +productImage +additionalFiles';

//===================================================================

function unknownCommit(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'hasErrorLabel' in error &&
    typeof error.hasErrorLabel === 'function' &&
    error.hasErrorLabel('UnknownTransactionCommitResult')
  );
}

//===================================================================

function conflict(message: string): never {
  throw httpError(HTTP_STATUS.CONFLICT, message);
}

//===================================================================

async function transaction(
  work: (session: ClientSession) => Promise<void>
): Promise<void> {
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(() => work(session));
  } catch (error) {
    if (hasMongoDuplicateKeyCode(error))
      conflict('The product or article has changed. Refresh and try again.');

    throw error;
  } finally {
    await session.endSession();
  }
}

//===================================================================

async function editableDraft(
  id: string,
  revision: string,
  session: ClientSession
) {
  const product = await Product.findById(id)
    .select(internalFields)
    .session(session);

  if (!product)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product was not found.');

  if (product.status !== 'new' || product.sourceRequestId)
    conflict('Only standalone New products can be modified by this operation.');

  if (product.updatedAt.toISOString() !== revision)
    conflict('The product has changed. Refresh and try again.');

  return product;
}

//===================================================================

async function categoryReference(
  id: string | undefined,
  session: ClientSession
) {
  if (!id) return undefined;

  const categoryId = new Types.ObjectId(id);

  // Write to the same category document as Settings mutations: a mere snapshot
  // read does not prevent a concurrent category deletion. Do not touch its UI timestamp.
  const result = await ProductCategory.updateOne(
    { _id: categoryId, status: 'active' },
    { $inc: { usageRevision: 1 } },
    { session, timestamps: false }
  );

  if (result.matchedCount !== 1)
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Product category was not found or is unavailable.'
    );

  return categoryId;
}

//===================================================================

async function formFields(
  form: AdminProductDraftInput,
  session: ClientSession
) {
  if (form.sourceRequestId)
    conflict('Creation from a request is not available yet.');

  return {
    name: form.name,
    article: form.article,
    categoryId: await categoryReference(form.categoryId, session),
    customCategory: form.customCategory,
    brand: form.brand,
    series: form.series,
    manufacturer: form.manufacturer,
    releaseForm: form.releaseForm,
    activeIngredients: form.activeIngredients,
    activeIngredientCount: form.activeIngredientCount,
    description: form.description,
    noteForAdmin: form.noteForAdmin,
  };
}

//===================================================================

async function preparePhoto(
  form: AdminProductDraftInput
): Promise<ProductStoredImage | undefined> {
  if (!form.productImage) return undefined;

  const image = form.productImage;

  if (!image.dataUrl)
    throw httpError(HTTP_STATUS.BAD_REQUEST, 'Image content is missing.');

  decodeAndVerifyDocumentUpload(
    { ...image, dataUrl: image.dataUrl },
    PRODUCT_REQUEST_IMAGE_RULES
  );

  const stored = await storeManagedPhoto(image.dataUrl, true);
  const mediaId = stored.url.split('/')[3];

  return { name: image.name, type: image.type, size: image.size, mediaId };
}

//===================================================================

// GridFS writes are outside the document transaction. Never delete a photo if
// commit outcome is unknown; check persistent references first. Cleanup is best-effort.
async function cleanupPhoto(mediaId?: string) {
  if (!mediaId) return;

  try {
    if (!(await Product.exists({ 'productImage.mediaId': mediaId })))
      await removePrivateProductPhoto(mediaId);
  } catch {
    /* keep private orphan rather than risk deleting a committed photo */
  }
}

//===================================================================

export async function createAdminProduct(
  form: AdminProductDraftInput,
  actor: string,
  requestId?: string
) {
  const id = new Types.ObjectId();
  const photo = await preparePhoto(form);

  try {
    await transaction(async (session) => {
      await lockProductArticles(session, [form.article]);

      if (form.article)
        await assertArticleAvailable(form.article, undefined, session);

      const fields = await formFields(form, session);

      const files = await resolveAdminProductDocuments(
        id,
        actor,
        form.additionalFiles ?? [],
        session
      );

      const [product] = await Product.create(
        [
          {
            _id: id,
            ...fields,
            status: 'new',
            inStock: false,
            productImage: photo,
            additionalFiles: files,
            createdBy: actor,
            updatedBy: actor,
          },
        ],
        { session }
      );

      await auditProductMutation({
        actorUserId: actor,
        entityId: String(id),
        entityLabel: product.name,
        action: ADMIN_AUDIT_ACTIONS.PRODUCT_CREATED,
        before: { exists: false },
        after: productAuditSnapshot(product),
        session,
        requestId,
      });
    });

    return { id: String(id) };
  } catch (error) {
    if (!unknownCommit(error)) await cleanupPhoto(photo?.mediaId);

    throw error;
  }
}

//===================================================================

export async function updateAdminProduct(
  id: string,
  input: AdminProductUpdateInput,
  actor: string,
  requestId?: string
) {
  const photo = await preparePhoto(input.form);

  let oldMediaId: string | undefined;

  try {
    await transaction(async (session) => {
      const product = await editableDraft(id, input.expectedRevision, session);
      const before = productAuditSnapshot(product);

      oldMediaId = product.productImage?.mediaId;

      await lockProductArticles(session, [product.article, input.form.article]);

      if (input.form.article)
        await assertArticleAvailable(
          input.form.article,
          undefined,
          session,
          id
        );

      const fields = await formFields(input.form, session);

      const files =
        input.form.additionalFiles === undefined
          ? (product.additionalFiles ?? [])
          : await resolveAdminProductDocuments(
              new Types.ObjectId(id),
              actor,
              input.form.additionalFiles,
              session
            );

      product.set({
        ...fields,

        productImage: input.removePhoto
          ? undefined
          : (photo ?? product.productImage),

        additionalFiles: files,
      });

      const after = productAuditSnapshot(product);

      if (!productChangedFields(before, after).length) return;

      product.updatedBy = new Types.ObjectId(actor);

      product.updatedAt = new Date(
        Math.max(Date.now(), product.updatedAt.getTime() + 1)
      );

      await product.save({ session, timestamps: false });

      await reconcileAdminProductDocuments(
        new Types.ObjectId(id),
        files,
        session
      );

      await auditProductMutation({
        actorUserId: actor,
        entityId: id,
        entityLabel: product.name,
        action: ADMIN_AUDIT_ACTIONS.PRODUCT_UPDATED,
        before,
        after,
        session,
        requestId,
      });
    });

    await cleanupPhoto(oldMediaId);

    return { id };
  } catch (error) {
    if (!unknownCommit(error)) await cleanupPhoto(photo?.mediaId);

    throw error;
  }
}

//===================================================================

export async function deleteAdminProduct(
  id: string,
  revision: string,
  actor: string,
  requestId?: string
) {
  let mediaId: string | undefined;

  await transaction(async (session) => {
    const product = await editableDraft(id, revision, session);

    await lockProductArticles(session, [product.article]);

    // Do not delete even a New product if legacy or unexpected references exist.
    if (
      (await ProductOffer.exists({ productId: id }).session(session)) ||
      (await StockMovement.exists({ productId: id }).session(session)) ||
      (await OwnerProductSelection.exists({ productId: id }).session(
        session
      )) ||
      (await ProductRequest.exists({ productId: id }).session(session)) ||
      (await Order.exists({ 'items.productId': id }).session(session)) ||
      (await ProductReview.exists({ productId: id }).session(session)) ||
      (await Client.exists({ favoriteProductIds: id }).session(session)) ||
      (await PharmacyNote.exists({
        entityType: 'product',
        entityId: id,
      }).session(session))
    )
      conflict('This product has dependent business records.');

    mediaId = product.productImage?.mediaId;

    await auditProductMutation({
      actorUserId: actor,
      entityId: id,
      entityLabel: product.name,
      action: ADMIN_AUDIT_ACTIONS.PRODUCT_DELETED,
      before: productAuditSnapshot(product),
      after: { exists: false },
      session,
      requestId,
    });

    await reconcileAdminProductDocuments(new Types.ObjectId(id), [], session);
    await Product.deleteOne({ _id: id, status: 'new' }).session(session);
  });

  await cleanupPhoto(mediaId);
}

//===================================================================

export async function downloadAdminProductPhoto(
  id: string,
  size: ManagedPhotoSize
) {
  const product = await Product.findById(id).select('+productImage');

  const bytes = product?.productImage?.mediaId
    ? await readManagedPhoto(product.productImage.mediaId, size, true)
    : null;

  if (!bytes)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product photo was not found.');

  return bytes;
}
