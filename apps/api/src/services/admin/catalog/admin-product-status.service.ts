import mongoose, { Types, type ClientSession } from 'mongoose';

import { Product } from '../../../models/catalog/product.model';
import { ProductRequest } from '../../../models/catalog/productRequest.model';
import { ProductCategory } from '../../../models/catalog/productCategory.model';
import { ProductDocumentFile } from '../../../models/catalog/productDocumentFile.model';
import { OwnerProductSelection } from '../../../models/catalog/ownerProductSelection.model';

import { ProductOffer } from '../../../models/inventory/productOffer.model';
import { Order } from '../../../models/orders/order.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import { httpError } from '../../../utils/http/httpError';
import { initialDemoOfferPrice } from '../../../utils/catalog/demo-offer-price';

import { adminProductActivationSchema } from '../../../schemas/catalog/admin-product.schema';
import type { AdminProductStatusInput } from '../../../schemas/catalog/admin-product-mutation.schema';

import {
  PRODUCT_PUBLICATION_FIELDS,
  workingProduct,
} from '../../catalog/product-publication';

import { lockProductArticles } from '../../catalog/product-article-lock';
import { assertArticleAvailable } from '../../catalog/product-request-articles';

import {
  copyPrivateProductPhoto,
  readManagedPhoto,
  removePrivateProductPhoto,
} from '../../media/managed-photo.service';

import { publishProductPhoto } from '../../media/product-photo-lifecycle';

import { HTTP_STATUS } from '../../../constants/http/httpStatus';
import type { ProductEntity } from '../../../types/catalog/product';

import {
  lockProductSource,
  approveProductSource,
} from './admin-product-source.service';

import {
  auditProductMutation,
  ADMIN_AUDIT_ACTIONS,
  productAuditSnapshot,
} from './admin-product-audit';

//===================================================================

const fields =
  '+sourceRequestId +customCategory +noteForAdmin +productImage +additionalFiles +pendingPublication';

//===================================================================

const transitions = {
  activate: { from: 'new', to: 'active' },
  deactivate: { from: 'active', to: 'blocked' },
  reactivate: { from: 'blocked', to: 'active' },
  publish: { from: 'active', to: 'active' },
} as const;

//===================================================================

function conflict(message: string): never {
  throw httpError(HTTP_STATUS.CONFLICT, message);
}

//===================================================================

function assertTransition(
  product: ProductEntity,
  input: AdminProductStatusInput
) {
  if (
    product.updatedAt.toISOString() !== input.expectedRevision ||
    product.status !== transitions[input.action].from
  )
    conflict('Product status or revision has changed. Refresh and try again.');
}

//===================================================================

function validateActivation(product: ProductEntity) {
  const result = adminProductActivationSchema.safeParse({
    name: product.name,
    article: product.article,
    categoryId: product.categoryId ? String(product.categoryId) : undefined,
    customCategory: product.customCategory,
    brand: product.brand,
    series: product.series,
    manufacturer: product.manufacturer,
    releaseForm: product.releaseForm,
    activeIngredients: product.activeIngredients,
    activeIngredientCount: product.activeIngredientCount,
    description: product.description,

    productImage: product.productImage
      ? {
          name: product.productImage.name,
          type: product.productImage.type,
          size: product.productImage.size,
          mediaId: product.productImage.mediaId,
        }
      : undefined,

    additionalFiles: product.additionalFiles?.map((file) => ({
      name: file.name,
      type: file.type,
      size: file.size,
      documentId: file.documentId,
    })),
  });

  if (!result.success)
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Complete the required product fields before activation.',

      result.error.issues.reduce<Record<string, string[]>>((errors, issue) => {
        const key = issue.path.join('.') || 'form';

        (errors[key] ??= []).push(issue.message);

        return errors;
      }, {})
    );

  return result.data;
}

//===================================================================

async function assertActivationResources(
  id: string,
  product: ProductEntity,
  session: ClientSession
) {
  const form = validateActivation(product);

  const category = await ProductCategory.updateOne(
    { _id: form.categoryId, status: 'active' },
    { $inc: { usageRevision: 1 } },
    { session, timestamps: false }
  );

  if (category.matchedCount !== 1)
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Select an active product category.'
    );

  await lockProductArticles(session, [form.article]);

  if (!form.article)
    throw httpError(HTTP_STATUS.BAD_REQUEST, 'Product article is required.');

  await assertArticleAvailable(
    form.article,

    product.status === 'new' && product.sourceRequestId
      ? String(product.sourceRequestId)
      : undefined,

    session,
    id,
    product.status === 'blocked'
  );

  const seen = new Set<string>();

  for (const file of form.additionalFiles ?? []) {
    if (!file.documentId || seen.has(file.documentId))
      throw httpError(
        HTTP_STATUS.BAD_REQUEST,
        'Invalid attached product document.'
      );

    seen.add(file.documentId);

    const stored = await ProductDocumentFile.findOne({
      _id: file.documentId,
      productId: id,
      name: file.name,
      type: file.type,
      size: file.size,
      attachedAt: { $type: 'date' },
      expiresAt: { $exists: false },
    })
      .select('+content')
      .session(session);

    if (!stored?.content || Buffer.from(stored.content).length !== file.size)
      throw httpError(
        HTTP_STATUS.BAD_REQUEST,
        'Attached product document is missing or incomplete.'
      );
  }
}

//===================================================================

async function applyPendingPublication(
  id: string,
  product: import('mongoose').HydratedDocument<ProductEntity>,
  session: ClientSession
) {
  const draft = product.pendingPublication;

  if (!draft) conflict('There are no saved unpublished changes.');

  await lockProductArticles(session, [product.article, draft.article]);
  await assertArticleAvailable(draft.article, undefined, session, id, true);

  const category = await ProductCategory.updateOne(
    { _id: draft.categoryId, status: 'active' },
    { $inc: { usageRevision: 1 } },
    { session, timestamps: false }
  );

  if (category.matchedCount !== 1)
    conflict('Select an active product category before publication.');

  const photo = draft.productImage;

  if (photo && photo.mediaId !== product.productImage?.mediaId) {
    // Commit the immutable public-media marker in the SAME transaction.
    await publishProductPhoto(photo.mediaId, id, session);

    product.imageUrl = `/api/media/${photo.mediaId}/large`;
  }

  for (const field of PRODUCT_PUBLICATION_FIELDS)
    product.set(field, draft[field] ?? undefined);

  product.set('pendingPublication', undefined);
}

//===================================================================

// Compare all offers, not merely operational pharmacies or Product.inStock.
// Exact scalar numeric zero rejects null/missing/negative/corrupt balances.
async function assertNoStockOrOpenOrders(id: string, session: ClientSession) {
  const balances = await ProductOffer.exists({
    productId: id,

    $expr: {
      $not: [
        {
          $and: ['totalQuantity', 'reservedQuantity', 'availableQuantity'].map(
            (key) => ({
              $and: [{ $isNumber: `$${key}` }, { $eq: [`$${key}`, 0] }],
            })
          ),
        },
      ],
    },
  }).session(session);

  if (balances)
    conflict(
      'All pharmacy stock and reservations must be zero with valid balances.'
    );

  const openOrders = await Order.exists({
    'items.productId': id,
    status: { $in: ['new', 'in_progress'] },
  }).session(session);

  if (openOrders)
    conflict('Complete or cancel all unfinished orders before deactivation.');
}

//===================================================================

// Only fill absent eligible owner offers on reactivation. Never reset an existing
// offer or invent stock; the owner's existing selection and sales history remain.
async function restoreMissingOffers(
  id: string,
  price: number,
  session: ClientSession
) {
  const explicitOwners = await OwnerProductSelection.distinct('ownerId', {
    productId: id,
  }).session(session);

  const previousPharmacies = await ProductOffer.distinct('pharmacyId', {
    productId: id,
  }).session(session);

  const legacyOwners = await Pharmacy.distinct('ownerId', {
    _id: { $in: previousPharmacies },
  }).session(session);

  const ownerIds = [
    ...new Set([...explicitOwners, ...legacyOwners].map(String)),
  ];

  if (!ownerIds.length) return;

  const pharmacies = await Pharmacy.find({
    ownerId: { $in: ownerIds },
    status: { $in: ['active', 'on_moderation'] },
  })
    .select('_id')
    .session(session)
    .lean();

  const now = new Date();

  for (const pharmacy of pharmacies) {
    await ProductOffer.updateOne(
      { productId: id, pharmacyId: pharmacy._id },
      {
        $setOnInsert: {
          price: initialDemoOfferPrice(id, String(pharmacy._id), price),
          totalQuantity: 0,
          availableQuantity: 0,
          reservedQuantity: 0,
          createdAt: now,
          updatedAt: now,
        },
      },
      { session, upsert: true, timestamps: false, setDefaultsOnInsert: true }
    );
  }
}

//===================================================================

async function cleanup(mediaId?: string) {
  if (!mediaId) return;

  try {
    await removePrivateProductPhoto(mediaId);
  } catch {
    /* offline reconcile can retry */
  }
}

//===================================================================

export async function changeAdminProductStatus(
  id: string,
  input: AdminProductStatusInput,
  actor: string,
  requestId?: string,
  canActivateFromRequest = false
) {
  const auditRequestId = requestId ?? String(new Types.ObjectId());
  const initial = await Product.findById(id).select(fields);

  if (!initial)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product was not found.');

  assertTransition(initial, input);

  if (
    initial.status === 'new' &&
    initial.sourceRequestId &&
    !canActivateFromRequest
  )
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Source request moderation permission is required.'
    );

  let newMediaId: string | undefined;
  let oldMediaId: string | undefined;

  if (input.action === 'activate') {
    const form = validateActivation(initial);

    if (!form.productImage)
      throw httpError(HTTP_STATUS.BAD_REQUEST, 'Product photo is required.');

    oldMediaId = form.productImage.mediaId;

    newMediaId = await copyPrivateProductPhoto(
      oldMediaId,
      form.productImage.type,
      form.productImage.size
    );
  }

  const session = await mongoose.startSession();

  try {
    const result = await session.withTransaction(async () => {
      // Write before reading dependencies to serialize against inventory writers.
      const locked = await Product.updateOne(
        {
          _id: id,
          status: transitions[input.action].from,
          updatedAt: new Date(input.expectedRevision),
        },
        { $inc: { inventoryRevision: 1 } },
        { session, timestamps: false }
      );

      if (locked.matchedCount !== 1)
        conflict(
          'Product status or revision has changed. Refresh and try again.'
        );

      const product = await Product.findById(id)
        .select(fields)
        .session(session);

      if (!product)
        throw httpError(HTTP_STATUS.NOT_FOUND, 'Product was not found.');

      assertTransition(product, input);

      const before = productAuditSnapshot(product);

      if (
        product.status === 'new' &&
        product.sourceRequestId &&
        !canActivateFromRequest
      )
        throw httpError(
          HTTP_STATUS.FORBIDDEN,
          'Source request moderation permission is required.'
        );

      const source =
        product.status === 'new' && product.sourceRequestId
          ? await lockProductSource(String(product.sourceRequestId), session)
          : undefined;

      if (input.action === 'deactivate') {
        await assertNoStockOrOpenOrders(id, session);
      } else if (input.action === 'publish') {
        await applyPendingPublication(id, product, session);
      } else {
        const working = workingProduct(product.toObject() as ProductEntity);

        if (product.pendingPublication)
          await lockProductArticles(session, [
            product.article,
            working.article,
          ]);

        await assertActivationResources(id, working, session);

        if (input.action === 'activate') {
          if (
            (await ProductRequest.exists({ productId: id }).session(session)) ||
            (await ProductOffer.exists({ productId: id }).session(session)) ||
            (await OwnerProductSelection.exists({ productId: id }).session(
              session
            )) ||
            (await Order.exists({ 'items.productId': id }).session(session))
          )
            conflict('New product has unexpected business relations.');

          if (
            !newMediaId ||
            !product.productImage ||
            product.productImage.mediaId !== oldMediaId
          )
            conflict('Product photo has changed. Refresh and try again.');

          await publishProductPhoto(newMediaId, id, session);

          product.set({
            productImage: {
              name: product.productImage.name,
              type: product.productImage.type,
              size: product.productImage.size,
              mediaId: newMediaId,
            },

            imageUrl: `/api/media/${newMediaId}/large`,
          });
        } else {
          // Reactivation is a publication of the saved working version. Validate
          // private variants before promoting them; public markers are not visible
          // to out-of-transaction photo reads until commit.
          const mediaId = working.productImage?.mediaId;

          const privateReplacement = Boolean(
            product.pendingPublication &&
            mediaId !== product.productImage?.mediaId
          );

          if (
            !mediaId ||
            (!privateReplacement &&
              product.imageUrl !== `/api/media/${mediaId}/large`) ||
            !(await readManagedPhoto(mediaId, 'thumb', privateReplacement)) ||
            !(await readManagedPhoto(mediaId, 'medium', privateReplacement)) ||
            !(await readManagedPhoto(mediaId, 'large', privateReplacement))
          )
            throw httpError(
              HTTP_STATUS.BAD_REQUEST,
              'Replace the missing product photo before reactivation.'
            );

          if (product.pendingPublication) {
            await applyPendingPublication(id, product, session);

            await auditProductMutation({
              actorUserId: actor,
              entityId: id,
              entityLabel: product.name,
              action: ADMIN_AUDIT_ACTIONS.PRODUCT_PUBLISHED,
              before,
              after: productAuditSnapshot(product),
              session,
              requestId: auditRequestId,
            });
          }

          await restoreMissingOffers(id, product.price ?? 0, session);

          product.reactivatedAt = new Date();
        }
      }

      product.status = transitions[input.action].to;

      if (input.action === 'activate' || input.action === 'deactivate')
        product.inStock = false;

      product.updatedBy = new Types.ObjectId(actor);

      product.updatedAt = new Date(
        Math.max(Date.now(), product.updatedAt.getTime() + 1)
      );

      product.publicUpdatedAt = product.updatedAt;

      await product.save({
        session,
        timestamps: false,
        validateModifiedOnly:
          input.action === 'deactivate' || input.action === 'publish',
      });

      if (source)
        await approveProductSource(
          source,
          product,
          id,
          actor,
          session,
          auditRequestId
        );

      await auditProductMutation({
        actorUserId: actor,
        entityId: id,
        entityLabel: product.name,

        action:
          input.action === 'publish'
            ? ADMIN_AUDIT_ACTIONS.PRODUCT_PUBLISHED
            : ADMIN_AUDIT_ACTIONS.PRODUCT_STATUS_CHANGED,

        before,
        after: productAuditSnapshot(product),
        reason: input.reason,
        session,
        requestId: auditRequestId,
      });

      return {
        id,
        status: product.status,
        updatedAt: product.updatedAt.toISOString(),
      };
    });

    await cleanup(oldMediaId);

    return result;
  } catch (error) {
    // Compensation must never delete a committed/public photo or a photo still referenced.
    if (
      !(
        typeof error === 'object' &&
        error !== null &&
        'hasErrorLabel' in error &&
        typeof error.hasErrorLabel === 'function' &&
        error.hasErrorLabel('UnknownTransactionCommitResult')
      )
    )
      await cleanup(newMediaId);

    throw error;
  } finally {
    await session.endSession();
  }
}
