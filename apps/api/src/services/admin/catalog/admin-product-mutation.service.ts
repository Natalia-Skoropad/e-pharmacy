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

import {
  adminProductDraftSchema,
  type AdminProductDraftInput,
} from '../../../schemas/catalog/admin-product.schema';

import type {
  AdminProductCreateInput,
  AdminProductUpdateInput,
} from '../../../schemas/catalog/admin-product-mutation.schema';

import type {
  ProductEntity,
  ProductStoredImage,
} from '../../../types/catalog/product';

import {
  assertArticleAvailable,
  assertNoSourceDraft,
} from '../../catalog/product-request-articles';

import { lockProductArticles } from '../../catalog/product-article-lock';

import {
  storeManagedPhoto,
  copyPublicRequestPhoto,
  readManagedPhoto,
  removePrivateProductPhoto,
  isManagedPhotoUrl,
  type ManagedPhotoSize,
} from '../../media/managed-photo.service';

import { publishProductPhoto } from '../../media/product-photo-lifecycle';

import {
  loadProductSource,
  lockProductSource,
  copySourceDocuments,
} from './admin-product-source.service';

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

async function editableProduct(
  id: string,
  revision: string,
  session: ClientSession,
  draftOnly = false,
  canManageSource = false
) {
  const product = await Product.findById(id)
    .select(internalFields)
    .session(session);

  if (!product)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product was not found.');

  if (draftOnly && product.status !== 'new')
    conflict('Only New products can be deleted by this operation.');

  if (product.status === 'new' && product.sourceRequestId) {
    if (!canManageSource)
      throw httpError(
        HTTP_STATUS.FORBIDDEN,
        'Source request moderation permission is required.'
      );

    await lockProductSource(String(product.sourceRequestId), session);
  }

  if (!['new', 'active', 'blocked'].includes(product.status))
    conflict('Unknown product status.');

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
  session: ClientSession,
  previous?: ProductEntity
) {
  return {
    name: form.name,
    article: form.article,

    categoryId:
      previous?.status !== 'new' &&
      previous?.categoryId &&
      String(previous.categoryId) === form.categoryId
        ? previous.categoryId
        : await categoryReference(form.categoryId, session),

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

function validatedUpdateForm(
  form: AdminProductUpdateInput['form'],
  product: ProductEntity
): AdminProductDraftInput {
  if (product.status === 'new') {
    const result = adminProductDraftSchema.safeParse(form);

    if (!result.success)
      throw httpError(HTTP_STATUS.BAD_REQUEST, 'Invalid product draft fields.');

    return result.data;
  }

  // Preserve unchanged legacy values, but validate every changed value with
  // the same field schemas used by New products and Product requests.
  const validate = <T>(
    value: unknown,
    previous: T,

    schema: {
      safeParse: (
        input: unknown
      ) => { success: true; data: T } | { success: false };
    }
  ): T => {
    if (value === previous) return previous;

    const result = schema.safeParse(value);

    if (!result.success)
      throw httpError(
        HTTP_STATUS.BAD_REQUEST,
        'Invalid changed product field.'
      );

    return result.data;
  };

  const shape = adminProductDraftSchema.shape;

  const result = {
    ...form,

    name: validate(form.name, product.name, shape.name),
    brand: validate(form.brand, product.brand, shape.brand),
    series: validate(form.series, product.series, shape.series),

    manufacturer: validate(
      form.manufacturer,
      product.manufacturer,
      shape.manufacturer
    ),

    releaseForm: validate(
      form.releaseForm,
      product.releaseForm,
      shape.releaseForm
    ),

    activeIngredients: validate(
      form.activeIngredients,
      product.activeIngredients,
      shape.activeIngredients
    ),

    activeIngredientCount: validate(
      form.activeIngredientCount,
      product.activeIngredientCount,
      shape.activeIngredientCount
    ),

    description: validate(
      form.description,
      product.description,
      shape.description
    ),

    noteForAdmin: validate(
      form.noteForAdmin,
      product.noteForAdmin,
      shape.noteForAdmin
    ),
  };

  if (!result.article || !result.categoryId || result.customCategory)
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Published products require an article and catalog category.'
    );

  for (const field of [
    'brand',
    'series',
    'manufacturer',
    'description',
  ] as const) {
    if (product[field]?.trim() && !result[field]?.trim())
      throw httpError(
        HTTP_STATUS.BAD_REQUEST,
        'Cannot remove saved required product data.'
      );
  }

  return result;
}

//===================================================================

async function preparePhoto(
  image: AdminProductDraftInput['productImage']
): Promise<ProductStoredImage | undefined> {
  if (!image) return undefined;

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
  requestId?: string,

  sourceOptions?: Pick<
    AdminProductCreateInput,
    'expectedSourceRevision' | 'copySourcePhoto' | 'sourceDocumentIndexes'
  >,

  canCreateFromRequest = false
) {
  const id = new Types.ObjectId();

  if (form.sourceRequestId && !canCreateFromRequest)
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Source request creation permission is required.'
    );

  if (form.sourceRequestId && !sourceOptions?.expectedSourceRevision)
    conflict('Source revision is required.');

  const source = form.sourceRequestId
    ? await loadProductSource(
        form.sourceRequestId,
        sourceOptions?.expectedSourceRevision
      )
    : undefined;

  const sourceImage =
    !form.productImage && sourceOptions?.copySourcePhoto !== false
      ? source?.productImage
      : undefined;

  const parsedSourceImage =
    adminProductDraftSchema.shape.productImage.safeParse(
      sourceImage
        ? {
            name: sourceImage.name,
            type: sourceImage.type,
            size: sourceImage.size,
            dataUrl: sourceImage.dataUrl,
          }
        : undefined
    );

  if (!parsedSourceImage.success)
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Invalid saved source photo. Replace it before saving.'
    );

  const image = parsedSourceImage.data;

  const photo =
    image?.dataUrl && isManagedPhotoUrl(image.dataUrl)
      ? {
          name: image.name,
          type: image.type,
          size: image.size,

          mediaId: await copyPublicRequestPhoto(
            image.dataUrl.split('/')[3],
            image.type,
            image.size
          ),
        }
      : await preparePhoto(form.productImage ?? image);

  try {
    await transaction(async (session) => {
      const lockedSource = form.sourceRequestId
        ? await lockProductSource(
            form.sourceRequestId,
            session,
            sourceOptions?.expectedSourceRevision
          )
        : undefined;

      if (lockedSource) {
        await assertNoSourceDraft(String(lockedSource._id), session);
      }

      await lockProductArticles(session, [form.article, lockedSource?.article]);

      if (
        lockedSource &&
        (await Product.exists({ article: lockedSource.article }).session(
          session
        ))
      )
        conflict(
          'A catalog product already uses the source article. Open the existing product instead.'
        );

      if (form.article)
        await assertArticleAvailable(
          form.article,
          form.sourceRequestId,
          session
        );

      const fields = await formFields(form, session);

      const sourceFiles = lockedSource
        ? await copySourceDocuments(
            lockedSource,
            sourceOptions?.sourceDocumentIndexes,
            session
          )
        : [];

      const selections =
        adminProductDraftSchema.shape.additionalFiles.safeParse([
          ...sourceFiles,
          ...(form.additionalFiles ?? []),
        ]);

      if (!selections.success)
        throw httpError(
          HTTP_STATUS.BAD_REQUEST,
          'Invalid product document selection or quota exceeded.'
        );

      const files = await resolveAdminProductDocuments(
        id,
        actor,
        selections.data ?? [],
        session
      );

      const [product] = await Product.create(
        [
          {
            _id: id,
            ...fields,
            status: 'new',

            ...(lockedSource ? { sourceRequestId: lockedSource._id } : {}),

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
  requestId?: string,
  canManageSource = false
) {
  const photo = await preparePhoto(input.form.productImage);

  let oldMediaId: string | undefined;

  try {
    await transaction(async (session) => {
      const product = await editableProduct(
        id,
        input.expectedRevision,
        session,
        false,
        canManageSource
      );

      const published = product.status !== 'new';
      const form = validatedUpdateForm(input.form, product);
      const before = productAuditSnapshot(product);

      oldMediaId = product.productImage?.mediaId;

      await lockProductArticles(session, [product.article, form.article]);

      // Approved legacy requests may share the current article. Only a changed
      // article is a new reservation; all other request conflicts remain checked.
      if (form.article && (form.article !== product.article || !published))
        await assertArticleAvailable(
          form.article,

          !published && product.sourceRequestId
            ? String(product.sourceRequestId)
            : undefined,

          session,
          id,
          published
        );

      const fields = await formFields(form, session, product);

      const files =
        form.additionalFiles === undefined
          ? (product.additionalFiles ?? [])
          : await resolveAdminProductDocuments(
              new Types.ObjectId(id),
              actor,
              form.additionalFiles,
              session
            );

      if (
        published &&
        input.removePhoto &&
        (product.productImage || product.imageUrl)
      )
        throw httpError(
          HTTP_STATUS.BAD_REQUEST,
          'Replace the published photo instead of removing it.'
        );

      if (published && product.additionalFiles?.length && !files.length)
        throw httpError(
          HTTP_STATUS.BAD_REQUEST,
          'Keep at least one saved product document.'
        );

      if (published && photo)
        await publishProductPhoto(photo.mediaId, id, session);

      product.set({
        ...fields,

        ...(published && photo
          ? { imageUrl: `/api/media/${photo.mediaId}/large` }
          : {}),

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

      await product.save({
        session,
        timestamps: false,
        validateModifiedOnly: published,
      });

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
  requestId?: string,
  canDeleteFromRequest = false
) {
  let mediaId: string | undefined;

  await transaction(async (session) => {
    const product = await editableProduct(
      id,
      revision,
      session,
      true,
      canDeleteFromRequest
    );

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
    : product &&
        product.status !== 'new' &&
        product.imageUrl &&
        isManagedPhotoUrl(product.imageUrl)
      ? await readManagedPhoto(product.imageUrl.split('/')[3], size)
      : null;

  if (!bytes)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product photo was not found.');

  return bytes;
}
