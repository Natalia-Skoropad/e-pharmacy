import mongoose, { Types, type ClientSession } from 'mongoose';

import { Product } from '../../../models/catalog/product.model';
import { ProductCategory } from '../../../models/catalog/productCategory.model';

import { ProductAdminComment } from '../../../models/admin/comments/productAdminComment.model';

import { HTTP_STATUS } from '../../../constants/http/httpStatus';
import { PRODUCT_REQUEST_IMAGE_RULES } from '../../../constants/catalog/product-request-validation';

import {
  hasMongoDuplicateKeyCode,
  isMongoDuplicateKeyError,
  isMissingProductArticleDuplicateKeyError,
} from '../../../utils/database/mongoError';

import { logger } from '../../../utils/logging/logger';
import { decodeAndVerifyDocumentUpload } from '../../../utils/documents/documentUpload';
import { httpError } from '../../../utils/http/httpError';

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
import { reportProductDraftIndexState } from '../../catalog/product-draft-index-diagnostics';

import {
  publicationDraft,
  workingProduct,
  samePublication,
} from '../../catalog/product-publication';

import {
  storeManagedPhoto,
  copyPublicRequestPhoto,
  readManagedPhoto,
  removePrivateProductPhoto,
  isManagedPhotoUrl,
  type ManagedPhotoSize,
} from '../../media/managed-photo.service';

import { hasAdminProductDeleteDependencies } from './admin-product-delete-eligibility';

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
  '+sourceRequestId +customCategory +noteForAdmin +productImage +additionalFiles +pendingPublication';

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
    noteForAdmin: previous?.noteForAdmin,
  };
}

//===================================================================

function validatedUpdateForm(
  form: AdminProductUpdateInput['form'],
  product: ProductEntity
): AdminProductDraftInput {
  if (
    form.customCategory ||
    (form.noteForAdmin !== undefined &&
      form.noteForAdmin !== product.noteForAdmin)
  )
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Select a catalog category; notes belong to product requests.'
    );

  if (product.status === 'new') {
    const result = adminProductDraftSchema.safeParse({
      ...form,
      noteForAdmin: undefined,
    });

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

    noteForAdmin: undefined,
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
    if (
      !(await Product.exists({
        $or: [
          { 'productImage.mediaId': mediaId },
          { 'pendingPublication.productImage.mediaId': mediaId },
        ],
      }))
    )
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
  const validated = adminProductDraftSchema.safeParse(form);

  if (!validated.success)
    throw httpError(HTTP_STATUS.BAD_REQUEST, 'Invalid product draft fields.');

  form = validated.data;

  if (form.customCategory || form.noteForAdmin)
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Select a catalog category; notes belong to product requests.'
    );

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

  let photo: ProductStoredImage | undefined;

  if (image?.dataUrl && isManagedPhotoUrl(image.dataUrl)) {
    const copied = await copyPublicRequestPhoto(
      image.dataUrl.split('/')[3],
      image.type,
      image.size
    );

    // The request can describe an optimized WebP, but Product must describe
    // its own original master so subsequent activation validates correctly.
    const extension =
      copied.type === 'image/jpeg'
        ? 'jpg'
        : copied.type === 'image/png'
          ? 'png'
          : 'webp';

    photo = {
      name:
        copied.type === image.type
          ? image.name
          : `${image.name.replace(/\.[^.]+$/, '')}.${extension}`,

      ...copied,
    };
  } else {
    photo = await preparePhoto(form.productImage ?? image);
  }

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
        (await Product.exists({
          $or: [
            { article: lockedSource.article },
            { 'pendingPublication.article': lockedSource.article },
          ],
        }).session(session))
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
      ).catch((error: unknown) => {
        if (hasMongoDuplicateKeyCode(error)) {
          // Do not log key values, Mongo's raw error message, or the draft body.
          logger.error('Product draft insert encountered a duplicate key', {
            requestId,

            keyFields: isMongoDuplicateKeyError(error)
              ? Object.keys(error.keyPattern ?? {})
              : [],

            missingArticle: !form.article,
          });

          if (!form.article && isMissingProductArticleDuplicateKeyError(error))
            throw httpError(
              HTTP_STATUS.CONFLICT,
              'The database article index does not support multiple drafts without articles. Ask the administrator to run the Product draft index migration on this database.',
              undefined,
              'PRODUCT_DRAFT_INDEX_MIGRATION_REQUIRED'
            );
        }

        throw error;
      });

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

    // The failed transaction has already been aborted. Inspect the live
    // collection outside it, since a different deployment may recreate an index.
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 'PRODUCT_DRAFT_INDEX_MIGRATION_REQUIRED'
    )
      await reportProductDraftIndexState('draft-conflict', requestId);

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
      const persisted = product.toObject() as ProductEntity;
      const working = workingProduct(persisted);

      if (input.discardPublicationField) {
        if (!published || !persisted.pendingPublication)
          conflict('There is no saved unpublished change to remove.');

        const field = input.discardPublicationField;
        const original = publicationDraft(persisted);
        const draft = publicationDraft(working);
        const restored = { ...draft, [field]: original[field] };

        if (samePublication(draft, restored))
          conflict('This saved change no longer exists.');

        await lockProductArticles(session, [
          persisted.article,
          working.article,
        ]);

        const before = productAuditSnapshot(working);

        oldMediaId =
          field === 'productImage' ? working.productImage?.mediaId : undefined;

        product.set({
          pendingPublication: samePublication(restored, original)
            ? undefined
            : restored,

          publicUpdatedAt: product.publicUpdatedAt ?? product.updatedAt,
          updatedBy: new Types.ObjectId(actor),

          updatedAt: new Date(
            Math.max(Date.now(), product.updatedAt.getTime() + 1)
          ),
        });

        await product.save({
          session,
          timestamps: false,
          validateModifiedOnly: true,
        });

        await auditProductMutation({
          actorUserId: actor,
          entityId: id,
          entityLabel: restored.name,
          action: ADMIN_AUDIT_ACTIONS.PRODUCT_UPDATED,
          before,

          after: productAuditSnapshot(
            workingProduct(product.toObject() as ProductEntity)
          ),

          session,
          requestId,
        });

        return;
      }

      const form = validatedUpdateForm(input.form, working);
      const before = productAuditSnapshot(working);

      oldMediaId = working.productImage?.mediaId;

      await lockProductArticles(session, [
        product.article,
        working.article,
        form.article,
      ]);

      // Approved legacy requests may share the current article. Only a changed
      // article is a new reservation; all other request conflicts remain checked.
      if (form.article && (form.article !== working.article || !published))
        await assertArticleAvailable(
          form.article,

          !published && product.sourceRequestId
            ? String(product.sourceRequestId)
            : undefined,

          session,
          id,
          published
        );

      const fields = await formFields(form, session, working);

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
        (working.productImage || product.imageUrl)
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

      const next = {
        ...working,
        ...fields,

        ...(published ? { customCategory: working.customCategory } : {}),

        productImage: input.removePhoto
          ? undefined
          : (photo ?? working.productImage),

        additionalFiles: files,
      };

      const after = productAuditSnapshot(next);

      if (!productChangedFields(before, after).length) return;

      if (published) {
        const draft = publicationDraft(next);
        const original = publicationDraft(persisted);

        product.set({
          pendingPublication: samePublication(draft, original)
            ? undefined
            : draft,

          publicUpdatedAt: product.publicUpdatedAt ?? product.updatedAt,
          additionalFiles: files,
        });
      } else {
        product.set({
          ...fields,
          productImage: next.productImage,
          additionalFiles: files,
        });
      }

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
        entityLabel: next.name,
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
    if (await hasAdminProductDeleteDependencies(id, session))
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

    // As with product requests, private comments belong to the draft.
    // Keep their existing audit events; remove only the live comment records.
    await ProductAdminComment.deleteMany({ productId: id }).session(session);

    const deleted = await Product.deleteOne({ _id: id, status: 'new' }).session(
      session
    );

    if (deleted.deletedCount !== 1)
      conflict('The product changed before it could be deleted.');
  });

  await cleanupPhoto(mediaId);
}

//===================================================================

export async function downloadAdminProductPhoto(
  id: string,
  size: ManagedPhotoSize
) {
  const stored = await Product.findById(id)
    .select('+productImage +pendingPublication')
    .lean<ProductEntity>();

  const product = stored ? workingProduct(stored) : null;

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
