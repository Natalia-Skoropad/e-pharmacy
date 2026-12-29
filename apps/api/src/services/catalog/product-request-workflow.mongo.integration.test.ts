import sharp from 'sharp';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import mongoose, { Types } from 'mongoose';

import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { PharmacyNote } from '../../models/pharmacies/pharmacyNote.model';

import { Product } from '../../models/catalog/product.model';
import { ProductCategory } from '../../models/catalog/productCategory.model';
import { ProductRequest } from '../../models/catalog/productRequest.model';
import { ProductRequestDocumentFile } from '../../models/catalog/productRequestDocumentFile.model';
import { ProductDocumentFile } from '../../models/catalog/productDocumentFile.model';
import { OwnerProductSelection } from '../../models/catalog/ownerProductSelection.model';

import { ProductOffer } from '../../models/inventory/productOffer.model';
import { StockMovement } from '../../models/inventory/stockMovement.model';

import { AdminAuditLog } from '../../models/audit/adminAuditLog.model';
import { Order } from '../../models/orders/order.model';
import { User } from '../../models/accounts/user.model';

import { ProductAdminComment } from '../../models/admin/comments/productAdminComment.model';
import { ProductRequestAdminComment } from '../../models/admin/comments/productRequestAdminComment.model';

import {
  adminProductListQuerySchema,
  adminProductSalesQuerySchema,
  adminProductOptionsQuerySchema,
} from '../../schemas/catalog/admin-product-read.schema';

import {
  adminProductCreateSchema,
  adminProductUpdateSchema,
  adminProductStatusSchema,
} from '../../schemas/catalog/admin-product-mutation.schema';

import type { HttpError } from '../../types/http/errors';
import { inspectProductDraftIndexes } from '../../utils/catalog/product-draft-indexes';

import { resolveProductCategoryIcon } from '../../constants/catalog/product-category';
import { ADMIN_PERMISSIONS } from '../../constants/admin/access/admin-permissions';

import {
  createProductRequestAdminCommentService,
  listProductRequestAdminCommentsService,
  deleteProductRequestAdminCommentService,
} from '../admin/catalog/product-request-admin-comment.service';

import { getAdminProductPharmaciesService } from '../admin/catalog/admin-product-pharmacies.service';
import { getAdminProductSalesService } from '../admin/catalog/admin-product-sales.service';
import { getAdminProductSource } from '../admin/catalog/admin-product-source.service';
import { changeAdminProductStatus } from '../admin/catalog/admin-product-status.service';

import {
  listAdminProductsService,
  getAdminProductDetailService,
  listAdminProductCategoryOptions,
  getAdminProductStatisticsService,
  listAdminProductPharmacyOptions,
} from '../admin/catalog/admin-product-read.service';

import {
  createAdminProduct,
  updateAdminProduct,
  deleteAdminProduct,
  downloadAdminProductPhoto,
} from '../admin/catalog/admin-product-mutation.service';

import {
  uploadAdminProductDocument,
  downloadAdminProductDocument,
} from '../admin/catalog/admin-product-documents';

import {
  createProductAdminCommentService,
  deleteProductAdminCommentService,
  listProductAdminCommentsService,
} from '../admin/catalog/product-admin-comment.service';

import { resolveProductRequestAuditCategoryNames } from '../admin/audit/admin-audit-product-request-category';
import { getAdminPharmacyOwnerDetailService } from '../admin/owners/admin-pharmacy-owner-detail.service';

import {
  listAdminAuditLogsService,
  getAdminAuditLogService,
} from '../admin/audit/admin-audit-read.service';

import {
  listOwnerAuditLogsService,
  getOwnerAuditLogService,
} from '../owners/owner-audit-read.service';

import {
  readManagedPhoto,
  storeManagedPhoto,
  copyPublicRequestPhoto,
  removePrivateProductPhoto,
} from '../media/managed-photo.service';

import {
  publishProductPhoto,
  reserveProductPhoto,
  removeUnreferencedProductPhoto,
  reconcilePrivateProductPhotos,
} from '../media/product-photo-lifecycle';

import {
  setPharmacyOfferStock,
  reserveOfferStock,
} from '../inventory/stock.service';

import { seedIntegrationPharmacyActors } from '../__tests__/fixtures/pharmacy-integration-actors.helper';

import { getProductDetailsService } from './product-public.service';
import { getArticleConflict } from './product-request-articles';
import { moderateProductRequestByAdminService } from './product-request-moderation.service';

import {
  createOwnerProductRequestNoteService,
  deleteOwnerProductRequestNoteService,
  getOwnerProductRequestNotesService,
} from './product-request-note.service';

import {
  createProductRequestService,
  updateProductRequestService,
  submitProductRequestService,
  cancelProductRequestService,
} from './product-request-management.service';

import {
  getProductRequestArticleAvailabilityService,
  getAdminProductRequestsService,
  getAdminProductRequestByIdService,
  getProductRequestByIdService,
  getProductRequestsService,
  getAdminProductRequestOwnerOptionsService,
  getAdminProductRequestStatisticsService,
} from './product-request-read.service';

import {
  getManagedProductDetailsService,
  getManagedProductsService,
  getManagedProductFiltersService,
  getManagedProductPhotoService,
} from './product-management.service';

import { getTestProductCategoryId } from './__tests__/product-category-test.helper';

//===================================================================

const TEST_MONGODB_URI = process.env.E_PHARMACY_TEST_MONGODB_URI;
const shouldSkip = !TEST_MONGODB_URI;

//===================================================================

function getTestMongoUri(): string {
  if (!TEST_MONGODB_URI) {
    throw new Error(
      'E_PHARMACY_TEST_MONGODB_URI is required for Mongo integration tests.'
    );
  }

  return TEST_MONGODB_URI;
}

//===================================================================

function getRejectedHttpError(
  result: PromiseSettledResult<unknown>
): HttpError | null {
  return result.status === 'rejected' ? (result.reason as HttpError) : null;
}

//===================================================================

test(
  'product request uniqueness and moderation remain backend-authoritative under concurrency',
  { skip: shouldSkip },

  async (context) => {
    context.after(() => mongoose.disconnect());

    await mongoose.connect(getTestMongoUri());
    await Promise.all([Product.init(), ProductRequest.init()]);

    const medicineCategoryId = await getTestProductCategoryId();
    const suffix = new Types.ObjectId().toHexString().toUpperCase();
    const ownerA = new Types.ObjectId();
    const ownerB = new Types.ObjectId();
    const adminUserId = new Types.ObjectId();
    const pharmacyA = new Types.ObjectId();
    const pharmacyB = new Types.ObjectId();
    const requestIds: Types.ObjectId[] = [];
    const productIds: Types.ObjectId[] = [];

    try {
      await seedIntegrationPharmacyActors([ownerA, ownerB]);

      await Promise.all([
        Pharmacy.create({
          _id: pharmacyA,
          ownerId: ownerA,
          managerUserIds: [],
          documents: [],
          name: `Workflow Pharmacy A ${suffix.slice(-6)}`,
          status: 'active',
        }),

        Pharmacy.create({
          _id: pharmacyB,
          ownerId: ownerB,
          managerUserIds: [],
          documents: [],
          name: `Workflow Pharmacy B ${suffix.slice(-6)}`,
          status: 'active',
        }),
      ]);

      await context.test(
        'admin registry scopes and paginates requests and deduplicates legacy owners',
        async () => {
          const name = `Registry ${suffix}`;

          const [direct, legacy, other] = await ProductRequest.create([
            {
              ownerId: ownerA,
              name: `${name} direct`,
              status: 'new',
              categoryMode: 'catalog',
              categoryId: medicineCategoryId,
            },
            {
              pharmacyId: pharmacyA,
              name: `${name} legacy`,
              status: 'new',
              categoryMode: 'catalog',
            },
            {
              ownerId: ownerB,
              name: `${name} other`,
              status: 'new',
              categoryMode: 'catalog',
            },
          ]);

          requestIds.push(direct._id, legacy._id, other._id);

          const ownerPictureUrl = 'https://example.com/owner-a.png';

          await User.collection.updateOne(
            { _id: ownerA },
            { $set: { pictureUrl: ownerPictureUrl } }
          );

          const scope = {
            page: 1,
            perPage: 20 as const,
            ownerId: ownerA.toString(),
            keyword: name,
          };

          const list = await getAdminProductRequestsService(scope);

          assert.equal(list.total, 2);

          assert.deepEqual(
            new Set(list.items.map((item) => item.id)),
            new Set([String(direct._id), String(legacy._id)])
          );

          assert.ok(
            list.items.every((item) => item.owner?.id === ownerA.toString())
          );

          assert.ok(
            list.items.every(
              (item) => item.owner?.pictureUrl === ownerPictureUrl
            )
          );

          const otherList = await getAdminProductRequestsService({
            ...scope,
            ownerId: ownerB.toString(),
          });

          assert.equal(otherList.total, 1);
          assert.equal(otherList.items[0]?.owner?.id, ownerB.toString());
          assert.equal(otherList.items[0]?.owner?.pictureUrl, undefined);

          const clamped = await getAdminProductRequestsService({
            ...scope,
            page: 999,
          });

          assert.equal(clamped.page, 1);
          assert.equal(clamped.totalPages, 1);

          const mismatch = await getAdminProductRequestsService({
            ...scope,
            requestId: other._id.toString(),
          });

          assert.equal(mismatch.total, 0);

          const noCategory = await getAdminProductRequestsService({
            ...scope,
            category: `missing-${suffix.toLowerCase()}`,
          });

          assert.equal(noCategory.total, 0);

          const wrongStatus = await getAdminProductRequestsService({
            ...scope,
            status: 'approved',
          });

          assert.equal(wrongStatus.total, 0);

          const options = await getAdminProductRequestOwnerOptionsService({
            page: 1,
            perPage: 20,
            requestId: legacy._id.toString(),
          });

          assert.deepEqual(
            options.items.map((item) => item.id),
            [ownerA.toString()]
          );

          assert.equal(options.items[0]?.pictureUrl, ownerPictureUrl);

          await User.collection.updateOne(
            { _id: ownerA },
            {
              $set: { pictureUrl: `data:image/png;base64,${'A'.repeat(4096)}` },
            }
          );

          const legacyPictureList = await getAdminProductRequestsService(scope);

          assert.equal(legacyPictureList.total, 2);

          assert.ok(
            legacyPictureList.items.every(
              (item) =>
                item.owner?.id === ownerA.toString() &&
                item.owner.pictureUrl === undefined
            )
          );

          await User.collection.updateOne(
            { _id: ownerA },
            { $unset: { pictureUrl: '' } }
          );

          const secondPage = await getAdminProductRequestOwnerOptionsService({
            page: 2,
            perPage: 20,
            requestId: legacy._id.toString(),
          });

          assert.equal(secondPage.items.length, 0);

          const stats = await getAdminProductRequestStatisticsService();

          assert.ok(stats.new >= 3);

          const ownerStats = await getAdminProductRequestStatisticsService(
            ownerA.toString()
          );

          const otherStats = await getAdminProductRequestStatisticsService(
            ownerB.toString()
          );

          assert.equal(ownerStats.new, 2);
          assert.equal(otherStats.new, 1);

          const authorization = {
            userId: String(new Types.ObjectId()),
            status: 'active' as const,
            isPlatformOwner: false,

            permissions: [
              ADMIN_PERMISSIONS.pharmacyOwners.view,
              ADMIN_PERMISSIONS.productRequests.view,
            ],
          };

          const [ownerOverview, otherOverview] = await Promise.all([
            getAdminPharmacyOwnerDetailService(
              ownerA.toString(),
              authorization
            ),

            getAdminPharmacyOwnerDetailService(
              ownerB.toString(),
              authorization
            ),
          ]);

          assert.deepEqual(ownerOverview.overviewStatistics, {
            productRequests: 2,
          });

          assert.deepEqual(otherOverview.overviewStatistics, {
            productRequests: 1,
          });

          await ProductRequest.deleteMany({
            _id: { $in: [direct._id, legacy._id, other._id] },
          });
        }
      );

      await context.test(
        'multiple name-only drafts remain valid for one owner',
        async () => {
          const first = await createProductRequestService(ownerA.toString(), {
            status: 'new',
            name: 'Name only draft alpha',
            article: '',
            categoryMode: 'catalog',
          });

          requestIds.push(new Types.ObjectId(first.request.id));

          const second = await createProductRequestService(ownerA.toString(), {
            status: 'new',
            name: 'Name only draft beta',
            article: '',
            categoryMode: 'catalog',
          });

          requestIds.push(new Types.ObjectId(second.request.id));
          assert.equal(first.request.article, '');
          assert.equal(second.request.article, '');
          assert.notEqual(first.request.id, second.request.id);

          const actor = await User.findById(ownerA).select('name').lean();

          assert.ok(actor?.name);

          assert.equal(
            (await getAdminProductRequestByIdService(first.request.id)).request
              .history?.[0]?.actorName,
            actor.name
          );

          assert.equal(first.request.history?.[0]?.actorName, actor.name);

          assert.equal(
            (
              await getProductRequestByIdService(
                ownerA.toString(),
                first.request.id
              )
            ).request.history?.[0]?.actorName,

            actor.name
          );

          // Simulate a request from before actor snapshots were stored in history.
          await ProductRequest.updateOne(
            { _id: first.request.id },
            { $unset: { 'history.0.actorNameSnapshot': 1 } }
          );

          assert.equal(
            (await getAdminProductRequestByIdService(first.request.id)).request
              .history?.[0]?.actorName,

            actor.name
          );

          assert.equal(
            (
              await getProductRequestByIdService(
                ownerA.toString(),
                first.request.id
              )
            ).request.history?.[0]?.actorName,

            actor.name
          );

          // A direct owner-scoped draft from before detailed auditing can
          // display the current owner's name, explicitly labelled as current.
          await ProductRequest.updateOne(
            { _id: second.request.id },
            { $unset: { 'history.0.actorNameSnapshot': 1 } }
          );

          await AdminAuditLog.deleteMany({
            entityType: 'productRequest',
            entityId: second.request.id,
            action: 'productRequest.created',
          });

          const older = await getAdminProductRequestByIdService(
            second.request.id
          );

          assert.equal(older.request.history?.[0]?.actorName, actor.name);

          assert.equal(
            older.request.history?.[0]?.actorNameSource,
            'current_owner'
          );

          const ownerDetails = await getProductRequestByIdService(
            ownerA.toString(),
            second.request.id
          );

          assert.equal(
            ownerDetails.request.history?.[0]?.actorName,
            actor.name
          );

          assert.equal(
            ownerDetails.request.history?.[0]?.actorNameSource,
            'current_owner'
          );
        }
      );

      await context.test(
        'Admin private request comments and field audit never cross request scopes',
        async () => {
          await User.create({
            _id: adminUserId,
            name: 'Workflow Audit Admin',
            email: `request-audit-${suffix.toLowerCase()}@example.com`,
            phone: `+380${(BigInt(`0x${adminUserId.toHexString().slice(-12)}`) % 1000000000n).toString().padStart(9, '0')}`,
            password: 'test-password-hash',
            role: 'admin',
            status: 'active',
          });

          const input = {
            status: 'new' as const,
            name: 'Audit original name',
            article: '',
            categoryMode: 'catalog' as const,
            categoryId: medicineCategoryId.toString(),
          };

          const first = await createProductRequestService(
            ownerA.toString(),
            input,
            randomUUID()
          );

          const second = await createProductRequestService(
            ownerB.toString(),
            input,
            randomUUID()
          );

          const id = first.request.id;

          requestIds.push(
            new Types.ObjectId(id),
            new Types.ObjectId(second.request.id)
          );

          await updateProductRequestService(
            ownerA.toString(),
            id,
            { ...input, name: 'Audit edited name' },
            randomUUID()
          );

          const comment = await createProductRequestAdminCommentService(
            id,
            adminUserId.toString(),
            { text: 'Admin only note', clientRequestId: randomUUID() },
            randomUUID()
          );

          assert.equal(
            (await listProductRequestAdminCommentsService(id))[0]?.text,
            'Admin only note'
          );

          assert.deepEqual(
            await listProductRequestAdminCommentsService(second.request.id),
            []
          );

          const activity = await listAdminAuditLogsService(
            { page: 1, perPage: 20 },
            { productRequestId: id }
          );

          assert.equal(activity.total, 3);

          const actor = { id: String(ownerA), role: 'pharmacy' as const };

          const inputNote = {
            text: 'Private Pharmacy note',
            clientRequestId: randomUUID(),
          };

          const createdNote = await createOwnerProductRequestNoteService(
            actor,
            id,
            inputNote,
            randomUUID()
          );

          const replayedNote = await createOwnerProductRequestNoteService(
            actor,
            id,
            inputNote,
            randomUUID()
          );

          assert.equal(replayedNote.note.id, createdNote.note.id);

          assert.deepEqual(
            (
              await getOwnerProductRequestNotesService(actor, id, 1, 20)
            ).items.map((note) => note.text),
            ['Private Pharmacy note']
          );

          assert.deepEqual(
            (await listProductRequestAdminCommentsService(id)).map(
              (note) => note.text
            ),
            ['Admin only note']
          );

          await deleteOwnerProductRequestNoteService(
            actor,
            id,
            createdNote.note.id,
            randomUUID()
          );

          assert.equal(
            (await getOwnerProductRequestNotesService(actor, id, 1, 20)).total,
            0
          );

          const ownerScope = { productRequestId: id };

          const ownerLogs = await listOwnerAuditLogsService(String(ownerA), {
            ...ownerScope,
            page: 1,
            perPage: 20,
          });

          const ownerCommentActions = [
            'productRequest.pharmacyComment.created',
            'productRequest.pharmacyComment.deleted',
          ] as const;

          assert.equal(ownerLogs.total, 4);

          for (const [action, total] of [
            ['productRequest.created', 1],
            ['productRequest.updated', 1],
            ['productRequest.status.changed', 0],
          ] as const) {
            const query = {
              page: 1,
              perPage: 20 as const,
              section: 'productRequests' as const,
              action,
            };

            const adminFiltered = await listAdminAuditLogsService(
              query,
              ownerScope
            );

            const ownerFiltered = await listOwnerAuditLogsService(
              String(ownerA),
              { ...query, ...ownerScope }
            );

            for (const filtered of [adminFiltered, ownerFiltered]) {
              assert.equal(filtered.total, total);
              assert.equal(filtered.items.length, total);
              assert.ok(filtered.items.every((item) => item.action === action));
            }
          }

          for (const action of ownerCommentActions) {
            assert.ok(ownerLogs.availableActions.includes(action));

            const filtered = await listOwnerAuditLogsService(String(ownerA), {
              ...ownerScope,
              page: 1,
              perPage: 20,
              action,
            });

            assert.equal(filtered.total, 1);

            const row = filtered.items[0]!;

            const details = await getOwnerAuditLogService(
              String(ownerA),
              row.id,
              ownerScope
            );

            assert.equal(
              action.endsWith('.created')
                ? details.after.text
                : details.before.text,
              'Private Pharmacy note'
            );

            await assert.rejects(() => getAdminAuditLogService(row.id));

            await assert.rejects(() =>
              getAdminAuditLogService(row.id, ownerScope)
            );

            await assert.rejects(() =>
              getOwnerAuditLogService(String(ownerB), row.id, ownerScope)
            );

            await assert.rejects(() =>
              getOwnerAuditLogService(String(ownerA), row.id, {
                productRequestId: second.request.id,
              })
            );

            assert.equal(
              (
                await listAdminAuditLogsService({
                  page: 1,
                  perPage: 20,
                  action,
                })
              ).total,
              0
            );
          }

          const privateAdmin = activity.items.find(
            (row) => row.action === 'productRequest.comment.created'
          );

          assert.ok(privateAdmin);

          assert.ok(
            !ownerLogs.availableActions.includes(
              'productRequest.comment.created'
            )
          );

          await assert.rejects(() =>
            getOwnerAuditLogService(String(ownerA), privateAdmin.id, ownerScope)
          );

          assert.equal(
            (
              await listAdminAuditLogsService(
                { page: 1, perPage: 20 },
                ownerScope
              )
            ).total,
            3
          );

          assert.equal(
            (
              await listOwnerAuditLogsService(String(ownerB), {
                ...ownerScope,
                page: 1,
                perPage: 20,
              })
            ).total,
            0
          );

          const creation = activity.items.find(
            (item) => item.action === 'productRequest.created'
          );

          assert.ok(creation);

          const creationDetails = await getAdminAuditLogService(creation.id, {
            productRequestId: id,
          });

          const category = await ProductCategory.findById(medicineCategoryId)
            .select('name slug icon')
            .lean<{ name: string; slug: string; icon?: string | null }>();

          assert.ok(category);
          assert.equal(creationDetails.after.categoryName, category.name);

          const categoryIcon = resolveProductCategoryIcon(category);

          assert.equal(creationDetails.after.categoryIcon, categoryIcon);

          // Older audit rows sometimes recorded a null icon. Resolve it on
          // read without overwriting the stored name or historical icons.
          const legacyCategory: typeof creationDetails.after = {
            ...creationDetails.after,
            categoryIcon: null,
          };

          const historicalCategory = {
            ...creationDetails.after,
            categoryName: 'Historical category name',
            categoryIcon: 'heart-pulse',
          };

          await resolveProductRequestAuditCategoryNames(
            historicalCategory,
            legacyCategory,
            { legacyRead: true }
          );

          assert.equal(legacyCategory.categoryIcon, categoryIcon);
          assert.equal(legacyCategory.categoryIconSource, 'current_catalog');

          assert.equal(
            historicalCategory.categoryName,
            'Historical category name'
          );

          assert.equal(historicalCategory.categoryIcon, 'heart-pulse');

          assert.equal(
            creationDetails.after.categoryId,
            medicineCategoryId.toString()
          );

          const edit = activity.items.find(
            (item) => item.action === 'productRequest.updated'
          );

          assert.ok(edit);

          const detail = await getAdminAuditLogService(edit.id, {
            productRequestId: id,
          });

          assert.equal(detail.before.name, 'Audit original name');
          assert.equal(detail.after.name, 'Audit edited name');

          await assert.rejects(() =>
            getAdminAuditLogService(edit.id, {
              productRequestId: second.request.id,
            })
          );

          await assert.rejects(() =>
            deleteProductRequestAdminCommentService(
              second.request.id,
              comment.id,
              adminUserId.toString(),
              randomUUID()
            )
          );

          await deleteProductRequestAdminCommentService(
            id,
            comment.id,
            adminUserId.toString(),
            randomUUID()
          );

          assert.deepEqual(
            await listProductRequestAdminCommentsService(id),
            []
          );

          const after = await listAdminAuditLogsService(
            { page: 1, perPage: 20 },
            { productRequestId: id }
          );

          assert.equal(after.total, 4);

          for (const action of [
            'productRequest.comment.created',
            'productRequest.comment.deleted',
          ] as const) {
            assert.ok(after.availableActions.includes(action));

            assert.equal(
              (
                await listAdminAuditLogsService(
                  { page: 1, perPage: 20, action },
                  ownerScope
                )
              ).total,
              1
            );

            assert.equal(
              (
                await listOwnerAuditLogsService(String(ownerA), {
                  ...ownerScope,
                  page: 1,
                  perPage: 20,
                  action,
                })
              ).total,
              0
            );
          }

          assert.ok(
            after.availableActions.every(
              (action) => !action.startsWith('productRequest.pharmacyComment.')
            )
          );

          for (const action of ownerCommentActions) {
            assert.equal(
              (
                await listOwnerAuditLogsService(String(ownerA), {
                  page: 1,
                  perPage: 20,
                  action,
                })
              ).total,
              1
            );
          }
        }
      );

      await context.test(
        'owner submission and cancellation return the complete authorized detail contract',
        async () => {
          const request = await ProductRequest.create({
            ownerId: ownerA,
            name: 'Complete moderation request',
            article: `REQ-SUBMIT-${suffix.slice(-10)}`,
            status: 'new',
            categoryMode: 'catalog',
            categoryId: medicineCategoryId,
            brand: 'Workflow Brand',
            series: 'Workflow Series',
            manufacturer: 'Workflow Manufacturer',

            fullDescription:
              'Complete product description for moderation. '.repeat(4),

            productImage: {
              name: 'image.png',
              type: 'image/png',
              size: 1,
              dataUrl: 'data:image/png;base64,AA==',
            },

            additionalFiles: [
              {
                name: 'certificate.pdf',
                type: 'application/pdf',
                size: 1,
                dataUrl: 'data:application/pdf;base64,AA==',
              },
            ],

            history: [
              {
                status: 'new',
                title: 'Request created',
                description: 'The pharmacy owner saved a new request.',
                createdAt: new Date(),
              },
            ],
          });

          requestIds.push(request._id as Types.ObjectId);

          const id = String(request._id);

          await PharmacyNote.create({
            ownerId: ownerA,
            entityType: 'product_request',
            entityId: request._id,
            text: 'Private owner note',
            createdBy: ownerA,
          });

          const submitted = await submitProductRequestService(
            ownerA.toString(),
            id,
            randomUUID()
          );

          assert.equal(submitted.request.status, 'on_moderation');

          assert.equal(
            submitted.request.category?.id,
            String(medicineCategoryId)
          );

          assert.ok(submitted.request.category?.name);
          assert.equal(submitted.request.commentsTotal, 1);

          assert.equal(
            submitted.request.history?.at(-1)?.title,
            'Sent for moderation'
          );

          assert.ok(submitted.request.history?.at(-1)?.actorName);

          assert.deepEqual(
            submitted,
            await getProductRequestByIdService(ownerA.toString(), id)
          );

          await moderateProductRequestByAdminService(
            id,

            {
              status: 'on_moderation',
              reviewState: 'changes_requested',
              reason: 'Provide additional information',
            },

            adminUserId.toString(),
            randomUUID()
          );

          const ownerListQuery = {
            page: 1,
            perPage: 20 as const,
            requestId: id,
          };

          const correctionsList = await getProductRequestsService(
            ownerA.toString(),
            ownerListQuery
          );

          const correctionsDetail = await getProductRequestByIdService(
            ownerA.toString(),
            id
          );

          assert.equal(correctionsList.items.length, 1);
          assert.equal(correctionsList.items[0]?.status, 'on_moderation');

          assert.equal(
            correctionsList.items[0]?.reviewState,
            'changes_requested'
          );

          assert.equal(
            correctionsList.items[0]?.reviewState,
            correctionsDetail.request.reviewState
          );

          const resent = await submitProductRequestService(
            ownerA.toString(),
            id,
            randomUUID()
          );

          assert.equal(resent.request.category?.id, String(medicineCategoryId));
          assert.equal(resent.request.reviewState, undefined);

          const resentList = await getProductRequestsService(
            ownerA.toString(),
            ownerListQuery
          );

          assert.equal(resentList.items[0]?.status, 'on_moderation');
          assert.equal(resentList.items[0]?.reviewState, undefined);

          await moderateProductRequestByAdminService(
            id,

            {
              status: 'on_moderation',
              reviewState: 'changes_requested',
              reason: 'Provide additional documents',
            },

            adminUserId.toString(),
            randomUUID()
          );

          const cancellationAuditId = randomUUID();

          const cancelled = await cancelProductRequestService(
            ownerA.toString(),
            id,
            'Required supporting documents are unavailable',
            cancellationAuditId
          );

          assert.equal(cancelled.request.status, 'rejected');
          assert.equal(cancelled.request.cancelledBy, 'owner');

          assert.equal(
            cancelled.request.rejectionReason,
            'Required supporting documents are unavailable'
          );

          assert.equal(
            cancelled.request.history?.at(-1)?.description,
            'Required supporting documents are unavailable'
          );

          assert.equal(
            cancelled.request.category?.id,
            String(medicineCategoryId)
          );

          assert.equal(cancelled.request.commentsTotal, 1);

          assert.deepEqual(
            cancelled,
            await getProductRequestByIdService(ownerA.toString(), id)
          );

          const audit = await AdminAuditLog.findOne({
            requestId: cancellationAuditId,
            entityId: id,
          }).lean();

          assert.equal(
            audit?.reason,
            'Required supporting documents are unavailable'
          );
        }
      );

      await context.test(
        'parallel creates keep one active request per article',

        async () => {
          const article = `REQ-RACE-${suffix.slice(-10)}`;

          const input = {
            status: 'new' as const,
            name: 'Concurrent request product',
            article,
            categoryMode: 'catalog' as const,
            categoryId: medicineCategoryId.toString(),
          };

          const results = await Promise.allSettled([
            createProductRequestService(ownerA.toString(), input),
            createProductRequestService(ownerB.toString(), input),
          ]);

          assert.equal(
            results.filter((result) => result.status === 'fulfilled').length,
            1
          );

          assert.equal(
            results.filter((result) => result.status === 'rejected').length,
            1
          );

          const rejected = results.find(
            (result) => result.status === 'rejected'
          );

          const error = rejected ? getRejectedHttpError(rejected) : null;

          assert.ok(error);
          assert.equal(error.status, 409);
          assert.equal(error.code, 'PRODUCT_REQUEST_ARTICLE_CONFLICT');

          const created = await ProductRequest.find({ article })
            .select('_id')
            .lean<Array<{ _id: Types.ObjectId }>>();

          assert.equal(created.length, 1);
          requestIds.push(...created.map((request) => request._id));
        }
      );

      await context.test(
        'article availability excludes only requests owned by the authenticated owner',

        async () => {
          const ownArticle = `REQ-OWN-${suffix.slice(-10)}`;

          const ownRequest = await ProductRequest.create({
            pharmacyId: pharmacyA,
            name: 'Own availability request',
            article: ownArticle,
            categoryMode: 'catalog',
            categoryId: medicineCategoryId,
            status: 'new',
          });

          const foreignRequest = await ProductRequest.create({
            pharmacyId: pharmacyB,
            name: 'Foreign availability request',
            article: `REQ-FOREIGN-${suffix.slice(-10)}`,
            categoryMode: 'catalog',
            categoryId: medicineCategoryId,
            status: 'new',
          });

          requestIds.push(
            ownRequest._id as Types.ObjectId,
            foreignRequest._id as Types.ObjectId
          );

          const ownResult = await getProductRequestArticleAvailabilityService(
            ownerA.toString(),

            {
              article: ownArticle,
              excludeRequestId: String(ownRequest._id),
            }
          );

          assert.equal(ownResult.available, true);

          await assert.rejects(
            getProductRequestArticleAvailabilityService(ownerA.toString(), {
              article: foreignRequest.article,
              excludeRequestId: String(foreignRequest._id),
            }),

            (error: unknown) => {
              const httpError = error as HttpError;

              return (
                httpError.status === 404 &&
                httpError.code === 'PRODUCT_REQUEST_NOT_FOUND'
              );
            }
          );

          await assert.rejects(
            getProductRequestArticleAvailabilityService(ownerA.toString(), {
              article: ownArticle,
              excludeRequestId: new Types.ObjectId().toString(),
            }),

            (error: unknown) => {
              const httpError = error as HttpError;

              return (
                httpError.status === 404 &&
                httpError.code === 'PRODUCT_REQUEST_NOT_FOUND'
              );
            }
          );
        }
      );

      await context.test(
        'create and update keep authoritative article conflict checks',
        async () => {
          const occupiedArticle = `REQ-OCCUPIED-${suffix.slice(-10)}`;
          const editableArticle = `REQ-EDITABLE-${suffix.slice(-10)}`;

          const occupiedRequest = await ProductRequest.create({
            pharmacyId: pharmacyB,
            name: 'Occupied request',
            article: occupiedArticle,
            categoryMode: 'catalog',
            categoryId: medicineCategoryId,
            status: 'new',
          });

          const editableRequest = await ProductRequest.create({
            pharmacyId: pharmacyA,
            name: 'Editable request',
            article: editableArticle,
            categoryMode: 'catalog',
            categoryId: medicineCategoryId,
            status: 'new',
          });

          requestIds.push(
            occupiedRequest._id as Types.ObjectId,
            editableRequest._id as Types.ObjectId
          );

          await assert.rejects(
            createProductRequestService(ownerA.toString(), {
              status: 'new',
              name: 'Conflicting create',
              article: occupiedArticle,
              categoryMode: 'catalog',
              categoryId: medicineCategoryId.toString(),
            }),

            (error: unknown) => {
              const httpError = error as HttpError;

              return (
                httpError.status === 409 &&
                httpError.code === 'PRODUCT_REQUEST_ARTICLE_CONFLICT'
              );
            }
          );

          await assert.rejects(
            updateProductRequestService(
              ownerA.toString(),
              String(editableRequest._id),

              {
                status: 'new',
                name: 'Conflicting update',
                article: occupiedArticle,
                categoryMode: 'catalog',
                categoryId: medicineCategoryId.toString(),
              }
            ),

            (error: unknown) => {
              const httpError = error as HttpError;

              return (
                httpError.status === 409 &&
                httpError.code === 'PRODUCT_REQUEST_ARTICLE_CONFLICT'
              );
            }
          );

          const persisted = await ProductRequest.findById(editableRequest._id)
            .select('article')
            .lean<{ article: string } | null>();

          assert.equal(persisted?.article, editableArticle);
        }
      );

      await context.test(
        'invalid transitions are rejected by the service',
        async () => {
          const request = await ProductRequest.create({
            pharmacyId: pharmacyA,
            name: 'Invalid transition product',
            article: `REQ-INVALID-${suffix.slice(-10)}`,
            categoryMode: 'catalog',
            categoryId: medicineCategoryId,
            status: 'new',
          });

          requestIds.push(request._id as Types.ObjectId);

          await assert.rejects(
            moderateProductRequestByAdminService(
              String(request._id),
              { status: 'on_moderation' },
              adminUserId.toString()
            ),

            (error: unknown) => {
              const httpError = error as HttpError;

              return (
                httpError.status === 409 &&
                httpError.code === 'PRODUCT_REQUEST_INVALID_TRANSITION'
              );
            }
          );
        }
      );

      await context.test(
        'Private Admin product comments are scoped, audited and removed with their draft',

        async () => {
          const actor = String(adminUserId);

          const first = await createAdminProduct(
            adminProductCreateSchema.parse({
              form: {
                name: 'Comment audit draft',
                article: `COMMENT-A-${suffix.slice(-10)}`,
              },
            }).form,
            actor
          );

          productIds.push(new Types.ObjectId(first.id));

          const second = await createAdminProduct(
            adminProductCreateSchema.parse({
              form: {
                name: 'Independent draft',
                article: `COMMENT-B-${suffix.slice(-10)}`,
              },
            }).form,
            actor
          );

          productIds.push(new Types.ObjectId(second.id));

          const input = {
            text: 'Private product audit comment',
            clientRequestId: randomUUID(),
          };

          const comment = await createProductAdminCommentService(
            first.id,
            actor,
            input,
            randomUUID()
          );

          const replay = await createProductAdminCommentService(
            first.id,
            actor,
            input,
            randomUUID()
          );

          assert.equal(replay.id, comment.id);

          assert.deepEqual(
            await listProductAdminCommentsService(second.id),
            []
          );

          assert.equal(
            (await listProductAdminCommentsService(first.id)).length,
            1
          );

          await assert.rejects(() =>
            deleteProductAdminCommentService(
              second.id,
              comment.id,
              actor,
              randomUUID()
            )
          );

          const logs = await listAdminAuditLogsService(
            { page: 1, perPage: 20 },
            { productId: first.id }
          );

          assert.equal(logs.total, 2);

          const created = logs.items.find(
            (row) => row.action === 'product.comment.created'
          );

          assert.ok(created);

          const audit = await getAdminAuditLogService(created.id, {
            productId: first.id,
          });

          assert.equal(audit.after.text, input.text);

          await assert.rejects(() =>
            getAdminAuditLogService(created.id, { productId: second.id })
          );

          const ownerLogs = await listOwnerAuditLogsService(String(ownerA), {
            page: 1,
            perPage: 20,
          });

          assert.ok(!JSON.stringify(ownerLogs).includes(input.text));

          await assert.rejects(() =>
            getOwnerAuditLogService(String(ownerA), created.id, {})
          );

          const saved = await Product.findById(first.id);

          assert.ok(saved);

          const revision = saved.updatedAt.toISOString();

          const detail = await getAdminProductDetailService(
            first.id,
            true,
            true,
            true,
            true,
            true
          );

          assert.equal(detail.canDelete, true);
          assert.equal(detail.hasDeleteDependencies, false);

          await deleteProductAdminCommentService(
            first.id,
            comment.id,
            actor,
            randomUUID()
          );

          assert.deepEqual(await listProductAdminCommentsService(first.id), []);

          const after = await listAdminAuditLogsService(
            { page: 1, perPage: 20 },
            { productId: first.id }
          );

          const deleted = after.items.find(
            (row) => row.action === 'product.comment.deleted'
          );

          assert.ok(deleted);

          assert.equal(
            (await getAdminAuditLogService(deleted.id, { productId: first.id }))
              .before.text,
            input.text
          );

          // Keep explicit comment deletion coverage above, then verify cascade
          // deletion with multiple live comments and another independent draft.
          const retainedComment = await createProductAdminCommentService(
            first.id,
            actor,

            {
              text: 'Comment retained in audit',
              clientRequestId: randomUUID(),
            },

            randomUUID()
          );

          await createProductAdminCommentService(
            first.id,
            actor,
            { text: 'Another draft comment', clientRequestId: randomUUID() },
            randomUUID()
          );

          const independentComment = await createProductAdminCommentService(
            second.id,
            actor,
            { text: 'Independent comment', clientRequestId: randomUUID() },
            randomUUID()
          );

          const currentLogs = await listAdminAuditLogsService(
            { page: 1, perPage: 20 },
            { productId: first.id }
          );

          const retainedAudit = currentLogs.items.find(
            (row) =>
              row.action === 'product.comment.created' &&
              row.entityId === retainedComment.id
          );

          assert.ok(retainedAudit);

          // A genuine business reference must still prevent deletion and
          // must leave the draft and its comments intact.
          const selection = await OwnerProductSelection.collection.insertOne({
            productId: new Types.ObjectId(first.id),
            ownerId: ownerA,
          });

          try {
            assert.equal(
              (
                await getAdminProductDetailService(
                  first.id,
                  true,
                  true,
                  true,
                  true,
                  true
                )
              ).hasDeleteDependencies,
              true
            );

            await assert.rejects(
              () => deleteAdminProduct(first.id, revision, actor),
              (error: unknown) => (error as HttpError).status === 409
            );

            assert.ok(await Product.exists({ _id: first.id }));

            assert.equal(
              await ProductAdminComment.countDocuments({ productId: first.id }),
              2
            );
          } finally {
            await OwnerProductSelection.collection.deleteOne({
              _id: selection.insertedId,
            });
          }

          await deleteAdminProduct(first.id, revision, actor);

          assert.equal(await Product.exists({ _id: first.id }), null);

          assert.equal(
            await ProductAdminComment.countDocuments({ productId: first.id }),
            0
          );

          assert.equal(
            (await listProductAdminCommentsService(second.id))[0]?.id,
            independentComment.id
          );

          const finalLogs = await listAdminAuditLogsService(
            { page: 1, perPage: 20 },
            { productId: first.id }
          );

          assert.ok(
            finalLogs.items.some((row) => row.action === 'product.deleted')
          );

          assert.equal(finalLogs.total, currentLogs.total + 1);

          assert.equal(
            (await getAdminAuditLogService(retainedAudit.id)).after.text,
            'Comment retained in audit'
          );

          assert.equal(
            (await getAdminAuditLogService(deleted.id)).before.text,
            input.text
          );

          const savedSecond = await Product.findById(second.id);

          assert.ok(savedSecond);

          await deleteAdminProduct(
            second.id,
            savedSecond.updatedAt.toISOString(),
            actor
          );
        }
      );

      // Stage 15.7 replaces the old one-click approval with an independently
      // persisted draft and an atomic Product/Request activation.
      async function verifySourceWorkflow(custom: boolean) {
        const actor = String(adminUserId);
        const article = `REQ-SOURCE-${custom ? 'CUSTOM' : 'CATALOG'}-${suffix.slice(-10)}`;
        const requestId = new Types.ObjectId();

        requestIds.push(requestId);

        // A valid managed upload may have a >2 MB original even though its
        // optimized request metadata satisfies the existing 2 MB form limit.
        const png = custom
          ? await sharp(randomBytes(1024 * 1024 * 3), {
              raw: { width: 1024, height: 1024, channels: 3 },
            })
              .png()
              .toBuffer()
          : await sharp({
              create: { width: 4, height: 4, channels: 3, background: 'white' },
            })
              .png()
              .toBuffer();

        if (custom) assert.ok(png.length > 2 * 1024 * 1024);

        const dataUrl = `data:image/png;base64,${png.toString('base64')}`;
        const pdf = Buffer.from('%PDF-1.4\nSource document\n%%EOF');

        const originalDocument = await ProductRequestDocumentFile.create({
          requestId,
          ownerId: ownerA,
          uploadedByUserId: ownerA,
          attachedAt: new Date(),
          name: 'Source.pdf',
          type: 'application/pdf',
          size: pdf.length,
          content: pdf,
          sha256: createHash('sha256').update(pdf).digest('hex'),
        });

        const originalDocumentId = String(originalDocument._id);
        const db = mongoose.connection.db;

        assert.ok(db);

        const manifests = db.collection<{ _id: string }>(
          'productPhotoManifests'
        );

        const mediaIds = new Set<string>();
        const createdIds: string[] = [];

        let originalPublicMediaId: string | undefined;

        try {
          // Exercise inline images and the actual Pharmacy editor contract:
          // the uploaded original is PNG, but the saved request describes WebP.
          const managed = custom ? await storeManagedPhoto(dataUrl) : undefined;
          const originalImageUrl = managed?.url ?? dataUrl;

          if (managed) {
            assert.ok(managed.size <= 2 * 1024 * 1024);
            originalPublicMediaId = managed.url.split('/')[3];

            // Preserve support for migrated requests describing the master.
            const legacy = await copyPublicRequestPhoto(
              originalPublicMediaId,
              'image/png',
              png.length
            );

            mediaIds.add(legacy.mediaId);
            assert.equal(legacy.type, 'image/png');
            assert.equal(legacy.size, png.length);

            await assert.rejects(
              copyPublicRequestPhoto(
                originalPublicMediaId,
                'image/webp',
                managed.size + 1
              ),

              (error: unknown) => (error as HttpError).status === 400
            );

            await assert.rejects(
              copyPublicRequestPhoto(legacy.mediaId, 'image/png', png.length),
              (error: unknown) => (error as HttpError).status === 400
            );
          }

          const description = [
            'Complete source product description for the new catalog activation workflow.',
            '',
            '| Ingredient | Amount |',
            '| --- | --- |',
            '| Ingredient A | 10 mg |',
            '| A \\| B | 5 mg |',
          ].join('\n');

          const request = await ProductRequest.create({
            _id: requestId,
            pharmacyId: pharmacyA,
            name: 'Source request product',
            article,
            categoryMode: custom ? 'custom' : 'catalog',

            ...(custom
              ? { customCategory: 'Herbal wellness blends' }
              : { categoryId: medicineCategoryId }),

            status: 'on_moderation',
            fullDescription: description,
            brand: 'Workflow Brand',
            series: 'Workflow Series',
            manufacturer: 'Workflow Manufacturer',
            releaseForm: 'Tablets',
            activeIngredients: 'Ingredient A',
            activeIngredientCount: 'Ingredient A: 10 mg',

            productImage: {
              name: managed ? 'Source.webp' : 'Source.png',
              type: managed ? 'image/webp' : 'image/png',
              size: managed?.size ?? png.length,
              dataUrl: originalImageUrl,
            },

            additionalFiles: [
              {
                documentId: originalDocumentId,
                name: 'Source.pdf',
                type: 'application/pdf',
                size: pdf.length,
              },
            ],
          });

          const sourceId = String(requestId);
          const revision = request.updatedAt.toISOString();
          const preview = await getAdminProductSource(sourceId);

          assert.equal(preview.request.id, sourceId);
          assert.equal(preview.request.updatedAt, revision);
          assert.equal(preview.request.fullDescription, description);
          assert.equal(preview.existingProduct, null);

          assert.equal(
            preview.request.additionalFiles[0]?.documentId,
            originalDocumentId
          );

          assert.equal('dataUrl' in preview.request.additionalFiles[0], false);

          const form = {
            sourceRequestId: sourceId,
            name: request.name,
            article,
            categoryId: String(medicineCategoryId),
            brand: 'Workflow Brand',
            series: 'Workflow Series',
            manufacturer: 'Workflow Manufacturer',
            description,
            releaseForm: 'Tablets',
            activeIngredients: 'Ingredient A',
            activeIngredientCount: 'Ingredient A: 10 mg',
          };

          const input = adminProductCreateSchema.parse({
            form,
            expectedSourceRevision: revision,
          });

          const conflict = (error: unknown) =>
            (error as HttpError).status === 409;

          const forbidden = (error: unknown) =>
            (error as HttpError).status === 403;

          await assert.rejects(
            moderateProductRequestByAdminService(
              sourceId,
              { status: 'approved' },
              actor
            ),

            conflict
          );

          await assert.rejects(
            createAdminProduct(input.form, actor, undefined, input),
            forbidden
          );

          await assert.rejects(
            createAdminProduct(
              input.form,
              actor,
              undefined,
              { ...input, expectedSourceRevision: '2000-01-01T00:00:00.000Z' },
              true
            ),
            conflict
          );

          // Save/delete first to prove the request and source resources survive unchanged.
          const first = await createAdminProduct(
            input.form,
            actor,
            undefined,
            input,
            true
          );

          createdIds.push(first.id);

          const firstDraft = await Product.findById(first.id).select(
            '+sourceRequestId +productImage +additionalFiles'
          );

          assert.ok(firstDraft?.productImage?.mediaId);
          mediaIds.add(firstDraft.productImage.mediaId);
          assert.equal(firstDraft.productImage.name, 'Source.png');
          assert.equal(firstDraft.productImage.type, 'image/png');
          assert.equal(firstDraft.productImage.size, png.length);
          assert.equal(firstDraft.status, 'new');
          assert.equal(firstDraft.description, description);
          assert.equal(String(firstDraft.sourceRequestId), sourceId);

          assert.equal(
            await readManagedPhoto(firstDraft.productImage.mediaId, 'large'),
            null
          );

          assert.notEqual(
            firstDraft.productImage.mediaId,
            originalPublicMediaId
          );

          const copiedFileId = firstDraft.additionalFiles?.[0]?.documentId;

          assert.ok(copiedFileId);
          assert.notEqual(copiedFileId, originalDocumentId);

          assert.deepEqual(
            (await downloadAdminProductDocument(first.id, copiedFileId))
              .content,
            pdf
          );

          assert.equal(
            (await getAdminProductSource(sourceId)).existingProduct?.id,
            first.id
          );

          assert.equal(
            (await getAdminProductSource(sourceId)).existingProduct?.linked,
            true
          );

          const adminWithProducts = await getAdminProductRequestByIdService(
            sourceId,
            true
          );

          assert.equal(adminWithProducts.relatedDraftId, first.id);

          const adminWithoutProducts =
            await getAdminProductRequestByIdService(sourceId);

          assert.equal(adminWithoutProducts.relatedDraftId, undefined);

          const pending = await getProductRequestByIdService(
            String(ownerA),
            sourceId
          );

          assert.equal(pending.request.status, 'on_moderation');
          assert.equal(pending.request.productId, undefined);
          assert.equal(pending.request.sourceDraftLocked, true);
          assert.equal(pending.request.updatedAt, revision);
          assert.equal(JSON.stringify(pending).includes(first.id), false);

          await assert.rejects(
            createAdminProduct(input.form, actor, undefined, input, true),
            conflict
          );

          await assert.rejects(
            moderateProductRequestByAdminService(
              sourceId,
              { status: 'on_moderation', reason: 'Correction' },
              actor
            ),
            conflict
          );

          await assert.rejects(
            moderateProductRequestByAdminService(
              sourceId,
              { status: 'rejected', reason: 'Reject' },
              actor
            ),
            conflict
          );

          await assert.rejects(
            cancelProductRequestService(String(ownerA), sourceId, 'Cancel'),
            conflict
          );

          await assert.rejects(
            deleteAdminProduct(
              first.id,
              firstDraft.updatedAt.toISOString(),
              actor
            ),
            forbidden
          );

          await deleteAdminProduct(
            first.id,
            firstDraft.updatedAt.toISOString(),
            actor,
            undefined,
            true
          );

          assert.equal(await Product.findById(first.id), null);
          assert.equal(await ProductDocumentFile.findById(copiedFileId), null);

          assert.ok(
            await ProductRequestDocumentFile.exists({
              _id: originalDocumentId,
              requestId,
            })
          );

          assert.equal(
            (await getAdminProductSource(sourceId)).existingProduct,
            null
          );

          assert.equal(
            (await getProductRequestByIdService(String(ownerA), sourceId))
              .request.sourceDraftLocked,
            false
          );

          assert.equal(
            (await ProductRequest.findById(requestId))?.updatedAt.toISOString(),
            revision
          );

          // Incomplete Product data must not approve the otherwise valid source.
          const incomplete = adminProductCreateSchema.parse({
            form: { ...form, manufacturer: undefined },
            expectedSourceRevision: revision,
          });

          const created = await createAdminProduct(
            incomplete.form,
            actor,
            undefined,
            incomplete,
            true
          );

          createdIds.push(created.id);

          const draft = await Product.findById(created.id).select(
            '+productImage +additionalFiles'
          );

          assert.ok(draft?.productImage?.mediaId);
          mediaIds.add(draft.productImage.mediaId);

          const activate = (expectedRevision: string) =>
            adminProductStatusSchema.parse({
              action: 'activate',
              expectedRevision,
            });

          await assert.rejects(
            changeAdminProductStatus(
              created.id,
              activate(draft.updatedAt.toISOString()),
              actor
            ),
            forbidden
          );

          await assert.rejects(
            changeAdminProductStatus(
              created.id,
              activate(draft.updatedAt.toISOString()),
              actor,
              undefined,
              true
            ),

            (error: unknown) => (error as HttpError).status === 400
          );

          assert.equal((await Product.findById(created.id))?.status, 'new');

          assert.equal(
            (await ProductRequest.findById(requestId))?.status,
            'on_moderation'
          );

          const editableForm = { ...form, sourceRequestId: undefined };

          const update = adminProductUpdateSchema.parse({
            form: editableForm,
            expectedRevision: draft.updatedAt.toISOString(),
          });

          await assert.rejects(
            updateAdminProduct(created.id, update, actor),
            forbidden
          );

          await updateAdminProduct(created.id, update, actor, undefined, true);

          const saved = await Product.findById(created.id);

          assert.ok(saved);

          const correlation = randomUUID();

          await changeAdminProductStatus(
            created.id,
            activate(saved.updatedAt.toISOString()),
            actor,
            correlation,
            true
          );

          const product = await Product.findById(created.id).select(
            '+sourceRequestId +productImage +additionalFiles'
          );

          assert.ok(product?.productImage?.mediaId);
          assert.equal(product.description, description);
          mediaIds.add(product.productImage.mediaId);
          assert.equal(product.status, 'active');
          assert.equal(product.article, article);
          assert.equal(product.brand, 'Workflow Brand');
          assert.equal(product.series, 'Workflow Series');
          assert.equal(product.manufacturer, 'Workflow Manufacturer');
          assert.equal(product.releaseForm, 'Tablets');
          assert.equal(product.activeIngredients, 'Ingredient A');
          assert.equal(product.activeIngredientCount, 'Ingredient A: 10 mg');
          assert.equal(String(product.categoryId), String(medicineCategoryId));

          assert.notEqual(
            product.productImage.mediaId,
            draft.productImage.mediaId
          );

          assert.equal(
            await readManagedPhoto(draft.productImage.mediaId, 'large'),
            null
          );

          assert.ok(
            await readManagedPhoto(product.productImage.mediaId, 'large')
          );

          const result = await getAdminProductRequestByIdService(sourceId);

          assert.equal(result.request.status, 'approved');
          assert.equal(result.request.sourceDraftLocked, false);
          assert.equal(result.request.productId, created.id);

          assert.equal(
            result.request.categoryMode,
            custom ? 'custom' : 'catalog'
          );

          assert.equal(
            result.request.customCategory,
            custom ? 'Herbal wellness blends' : undefined
          );

          assert.equal(result.request.category?.id, String(medicineCategoryId));
          assert.equal(result.request.productImage?.dataUrl, originalImageUrl);

          assert.equal(
            result.request.productImage?.type,
            managed ? 'image/webp' : 'image/png'
          );

          assert.equal(
            result.request.productImage?.size,
            managed?.size ?? png.length
          );

          assert.equal(product.productImage.type, 'image/png');
          assert.equal(product.productImage.size, png.length);

          if (originalPublicMediaId)
            assert.ok(await readManagedPhoto(originalPublicMediaId, 'large'));

          assert.ok(
            await ProductRequestDocumentFile.exists({
              _id: originalDocumentId,
              requestId,
            })
          );

          const adminActor = await User.findById(adminUserId)
            .select('name')
            .lean();

          assert.ok(adminActor?.name);

          assert.equal(
            result.request.history?.at(-1)?.actorName,
            adminActor.name
          );

          assert.equal(
            (
              await getProductRequestByIdService(String(ownerA), sourceId)
            ).request.history?.at(-1)?.actorName,
            adminActor.name
          );

          await assert.rejects(
            getProductRequestByIdService(String(ownerB), sourceId)
          );

          assert.equal(
            await AdminAuditLog.countDocuments({
              requestId: correlation,

              action: {
                $in: [
                  'product.status.changed',
                  'productRequest.status.changed',
                ],
              },
            }),
            2
          );

          await assert.rejects(getAdminProductSource(sourceId), conflict);
        } finally {
          await ProductDocumentFile.deleteMany({
            productId: { $in: createdIds },
          });

          await Product.deleteMany({ _id: { $in: createdIds } });

          await ProductRequestDocumentFile.deleteOne({
            _id: originalDocumentId,
          });

          for (const id of mediaIds) {
            await manifests.deleteOne({ _id: id });
            await removePrivateProductPhoto(id);
          }

          if (originalPublicMediaId) {
            const bucket = new mongoose.mongo.GridFSBucket(db, {
              bucketName: 'mediaPhotos',
            });

            for (const file of await bucket
              .find({ 'metadata.photoId': originalPublicMediaId })
              .toArray())
              await bucket.delete(file._id);
          }
        }
      }

      await context.test(
        'source draft remains private until atomic approval; delete releases the source',
        () => verifySourceWorkflow(false)
      );

      await context.test(
        'custom category metadata survives activation and managed WebP request metadata copies the original independently',
        () => verifySourceWorkflow(true)
      );

      await context.test(
        'approval rejects an explicitly mismatched catalog product',
        async () => {
          const request = await ProductRequest.create({
            pharmacyId: pharmacyA,
            name: 'Mismatched approval request',
            article: `REQ-MISMATCH-${suffix.slice(-10)}`,
            categoryMode: 'catalog',
            categoryId: medicineCategoryId,
            status: 'on_moderation',
          });

          requestIds.push(request._id as Types.ObjectId);

          const otherProduct = await Product.create({
            name: 'Different catalog product',
            article: `PRODUCT-OTHER-${suffix.slice(-10)}`,
            categoryId: medicineCategoryId,
            status: 'active',
            inStock: false,
          });

          productIds.push(otherProduct._id as Types.ObjectId);

          await assert.rejects(
            moderateProductRequestByAdminService(
              String(request._id),
              { status: 'approved', productId: String(otherProduct._id) },
              adminUserId.toString()
            ),

            (error: unknown) => {
              const httpError = error as HttpError;

              return (
                httpError.status === 409 &&
                httpError.code === 'PRODUCT_REQUEST_APPROVAL_PRODUCT_CONFLICT'
              );
            }
          );

          const persistedRequest = await ProductRequest.findById(request._id)
            .select('status productId')
            .lean<{ status: string; productId?: Types.ObjectId } | null>();

          assert.equal(persistedRequest?.status, 'on_moderation');
          assert.equal(persistedRequest?.productId, undefined);

          // Legacy cross-collection collision is shown, never silently linked.
          await Product.updateOne(
            { _id: otherProduct._id },
            { $set: { article: request.article } }
          );

          const source = await getAdminProductSource(String(request._id));

          assert.equal(source.existingProduct?.id, String(otherProduct._id));
          assert.equal(source.existingProduct?.linked, false);

          const form = adminProductCreateSchema.parse({
            form: {
              name: request.name,
              article: request.article,
              sourceRequestId: String(request._id),
            },

            expectedSourceRevision: request.updatedAt.toISOString(),
          });

          await assert.rejects(
            createAdminProduct(
              form.form,
              String(adminUserId),
              undefined,
              form,
              true
            ),
            (error: unknown) => (error as HttpError).status === 409
          );
        }
      );

      await context.test(
        'Admin standalone draft saves, protects private files, rejects stale saves and keeps deletion audit',
        async () => {
          const actor = String(adminUserId);

          const png = await sharp({
            create: { width: 4, height: 4, channels: 3, background: 'white' },
          })
            .png()
            .toBuffer();

          const pdf = Buffer.from('%PDF-1.4\nTest document\n%%EOF');

          const { document } = await uploadAdminProductDocument(actor, {
            name: 'Test.pdf',
            type: 'application/pdf',
            size: pdf.length,
            dataUrl: `data:application/pdf;base64,${pdf.toString('base64')}`,
          });

          let productId: string | undefined;
          let mediaId: string | undefined;

          try {
            const form = adminProductCreateSchema.parse({
              form: {
                name: 'Draft with private files',
                article: `PRIVATE-${suffix.slice(-10)}`,
                categoryId: String(medicineCategoryId),

                productImage: {
                  name: 'Test.png',
                  type: 'image/png',
                  size: png.length,
                  dataUrl: `data:image/png;base64,${png.toString('base64')}`,
                },

                additionalFiles: [document],
              },
            }).form;

            const created = await createAdminProduct(form, actor);

            productId = created.id;
            productIds.push(new Types.ObjectId(created.id));

            const product = await Product.findById(productId).select(
              '+productImage +additionalFiles'
            );

            assert.ok(product);
            assert.equal(product.status, 'new');
            assert.equal(product.article, `PRIVATE-${suffix.slice(-10)}`);
            assert.equal(product.imageUrl, undefined);

            const creation = await AdminAuditLog.findOne({
              entityType: 'product',
              entityId: productId,
              action: 'product.created',
            }).lean<{ _id: Types.ObjectId }>();

            assert.ok(creation);

            const creationDetails = await getAdminAuditLogService(
              String(creation._id),
              { productId }
            );

            const category = await ProductCategory.findById(medicineCategoryId)
              .select('name slug icon')
              .lean<{ name: string; slug: string; icon?: string | null }>();

            assert.ok(category);
            assert.equal(creationDetails.after.categoryName, category.name);

            assert.equal(
              creationDetails.after.categoryIcon,
              resolveProductCategoryIcon(category)
            );

            mediaId = product.productImage?.mediaId;
            assert.ok(mediaId);
            assert.equal(await readManagedPhoto(mediaId, 'large'), null);

            const thumbnails = await listAdminProductsService(
              adminProductOptionsQuerySchema.parse({ productId }),
              true
            );

            assert.equal(thumbnails.items[0].privatePhotoAvailable, true);
            assert.equal(thumbnails.items[0].imageUrl, null);
            assert.ok(!('productImage' in thumbnails.items[0]));
            assert.ok(!('mediaId' in thumbnails.items[0]));

            assert.ok(
              (await downloadAdminProductPhoto(productId, 'thumb')).length > 0
            );

            assert.ok(
              (await downloadAdminProductPhoto(productId, 'large')).length > 0
            );

            assert.deepEqual(
              (
                await downloadAdminProductDocument(
                  productId,
                  document.documentId
                )
              ).content,
              pdf
            );

            await assert.rejects(
              downloadAdminProductDocument(
                String(new Types.ObjectId()),
                document.documentId
              )
            );

            const revision = product.updatedAt.toISOString();

            await assert.rejects(
              changeAdminProductStatus(
                productId,

                adminProductStatusSchema.parse({
                  action: 'activate',
                  expectedRevision: revision,
                }),

                actor
              ),

              (error: unknown) => (error as HttpError).status === 400
            );

            assert.equal((await Product.findById(productId))?.status, 'new');
            assert.equal(await readManagedPhoto(mediaId, 'large'), null);

            await updateAdminProduct(
              productId,

              adminProductUpdateSchema.parse({
                form: {
                  name: 'Renamed draft',
                  article: `PRIVATE-${suffix.slice(-10)}`,
                },
                expectedRevision: revision,
              }),

              actor
            );

            await assert.rejects(
              updateAdminProduct(
                productId,

                adminProductUpdateSchema.parse({
                  form: {
                    name: 'Stale edit',
                    article: `PRIVATE-${suffix.slice(-10)}`,
                  },
                  expectedRevision: revision,
                }),

                actor
              ),

              (error: unknown) => (error as HttpError).status === 409
            );

            const updated = await Product.findById(productId);

            assert.ok(updated);

            await deleteAdminProduct(
              productId,
              updated.updatedAt.toISOString(),
              actor
            );

            assert.equal(await Product.exists({ _id: productId }), null);

            assert.equal(
              await ProductDocumentFile.exists({ _id: document.documentId }),
              null
            );

            assert.equal(await readManagedPhoto(mediaId, 'large', true), null);

            const actions = await AdminAuditLog.find({
              entityType: 'product',
              entityId: productId,
            }).distinct('action');

            assert.deepEqual([...actions].sort(), [
              'product.created',
              'product.deleted',
              'product.updated',
            ]);
          } finally {
            if (productId) await Product.deleteOne({ _id: productId });

            await ProductDocumentFile.deleteOne({ _id: document.documentId });

            if (mediaId) await removePrivateProductPhoto(mediaId);
          }
        }
      );

      await context.test(
        'Published products retain legacy fields and historical photos; failed publication stays private',
        async () => {
          const actor = String(adminUserId);

          const png = await sharp({
            create: { width: 4, height: 4, channels: 3, background: 'red' },
          })
            .png()
            .toBuffer();

          const dataUrl = `data:image/png;base64,${png.toString('base64')}`;

          const image = {
            name: 'Replacement.png',
            type: 'image/png',
            size: png.length,
            dataUrl,
          };

          const ids: string[] = [];
          const db = mongoose.connection.db;

          assert.ok(db);

          const publishedIds: string[] = [];
          const testProductIds: Types.ObjectId[] = [];

          const manifestCollection = db.collection<{
            _id: string;
            fileIds: Types.ObjectId[];
          }>('productPhotoManifests');

          const privateUpload = await storeManagedPhoto(dataUrl, true);
          const privateId = privateUpload.url.split('/')[3];

          ids.push(privateId);

          try {
            // Publication marker is transactional: an aborted write must not
            // make the bytes accessible on the public path.
            const session = await mongoose.startSession();

            try {
              await assert.rejects(
                session.withTransaction(async () => {
                  await publishProductPhoto(
                    privateId,
                    String(new Types.ObjectId()),
                    session
                  );

                  throw new Error('abort publication');
                }),
                /abort publication/
              );
            } finally {
              await session.endSession();
            }

            assert.equal(await readManagedPhoto(privateId, 'large'), null);
            assert.ok(await readManagedPhoto(privateId, 'large', true));

            // Interrupted GridFS stream: chunks without a files document are
            // recoverable because the manifest precedes upload.
            const orphanId = new Types.ObjectId().toHexString();

            const fileIds = Array.from(
              { length: 4 },
              () => new Types.ObjectId()
            );

            ids.push(orphanId);

            await reserveProductPhoto(orphanId, fileIds);

            await db.collection('mediaPhotos.chunks').insertOne({
              files_id: fileIds[0],
              n: 0,
              data: Buffer.from('partial'),
            });

            const preview = await reconcilePrivateProductPhotos(
              false,
              new Date(Date.now() + 60_000)
            );

            assert.ok(preview.eligible >= 1);
            assert.equal(preview.removed, 0);
            assert.ok(await manifestCollection.findOne({ _id: orphanId }));
            assert.equal(await removeUnreferencedProductPhoto(orphanId), true);

            assert.equal(
              await db
                .collection('mediaPhotos.chunks')
                .countDocuments({ files_id: fileIds[0] }),
              0
            );

            assert.equal(
              await manifestCollection.findOne({ _id: orphanId }),
              null
            );

            for (const status of ['active', 'blocked'] as const) {
              const article = `PUBLISHED-${status.toUpperCase()}-${suffix.slice(-8)}`;

              const product = await Product.create({
                name: 'Старий товар',
                article,
                categoryId: medicineCategoryId,
                status,
                description: 'Старий опис',
                brand: 'Legacy Brand',
                noteForAdmin: 'Historical note',
                price: 19,
                rating: 4,
                imageUrl: '/images/legacy.webp',
              });

              const id = String(product._id);

              productIds.push(product._id);
              testProductIds.push(product._id);

              const form = {
                name: product.name,
                article,
                categoryId: String(medicineCategoryId),
                description: product.description,
                brand: product.brand,
              };

              const revision = product.updatedAt.toISOString();

              const edit = (
                expectedRevision: string,
                fields: Record<string, unknown> = {},
                removePhoto = false
              ) =>
                adminProductUpdateSchema.parse({
                  form: { ...form, ...fields },
                  expectedRevision,
                  removePhoto,
                });

              await assert.rejects(
                updateAdminProduct(
                  id,
                  edit(revision, { name: 'Нова назва' }),
                  actor
                ),

                (error: unknown) => (error as HttpError).status === 400
              );

              await assert.rejects(
                updateAdminProduct(id, edit(revision, { brand: '' }), actor),
                (error: unknown) => (error as HttpError).status === 400
              );

              await assert.rejects(
                updateAdminProduct(id, edit(revision, {}, true), actor),
                (error: unknown) => (error as HttpError).status === 400
              );

              await assert.rejects(
                deleteAdminProduct(id, revision, actor),
                (error: unknown) => (error as HttpError).status === 409
              );

              await updateAdminProduct(
                id,
                edit(revision, { productImage: image }),
                actor
              );

              const first = await Product.findById(id).select(
                '+productImage +pendingPublication +noteForAdmin'
              );

              assert.ok(first?.pendingPublication?.productImage?.mediaId);

              const firstId = first.pendingPublication.productImage.mediaId;

              ids.push(firstId);
              assert.equal(first.status, status);
              assert.equal(first.name, product.name);
              assert.equal(first.description, product.description);
              assert.equal(first.price, 19);
              assert.equal(first.rating, 4);
              assert.equal(first.noteForAdmin, 'Historical note');
              assert.equal(first.imageUrl, '/images/legacy.webp');
              assert.equal(await readManagedPhoto(firstId, 'thumb'), null);
              assert.ok(await downloadAdminProductPhoto(id, 'large'));

              await assert.rejects(
                getManagedProductPhotoService(
                  id,
                  firstId,
                  'large',
                  String(ownerA)
                ),

                (error: unknown) => (error as HttpError).status === 404
              );

              const catalogBefore = await listAdminProductsService(
                adminProductListQuerySchema.parse({ productId: id })
              );

              assert.equal(
                catalogBefore.items[0]?.imageUrl,
                '/images/legacy.webp'
              );

              assert.equal(
                catalogBefore.items[0]?.privatePhotoAvailable,
                false
              );

              assert.equal(
                (
                  await getManagedProductDetailsService(
                    id,
                    { userId: String(ownerA), role: 'pharmacy' },
                    true
                  )
                ).product.imageUrl,
                '/images/legacy.webp'
              );

              assert.equal(
                await removeUnreferencedProductPhoto(firstId),
                false
              );

              const workingDetail = await getAdminProductDetailService(
                id,
                true
              );

              assert.equal(workingDetail.hasUnpublishedChanges, true);

              assert.deepEqual(workingDetail.unpublishedSections, [
                'Product data',
              ]);

              assert.equal(workingDetail.publishedValues?.name, product.name);

              assert.equal(
                workingDetail.publishedValues?.imageUrl,
                '/images/legacy.webp'
              );

              assert.equal(workingDetail.publishedValues?.productImage, null);

              await assert.rejects(
                updateAdminProduct(
                  id,
                  edit(revision, { productImage: image }),
                  actor
                ),

                (error: unknown) => (error as HttpError).status === 409
              );

              let nextRevision = first.updatedAt.toISOString();

              if (status === 'active') {
                const publication = await changeAdminProductStatus(
                  id,

                  adminProductStatusSchema.parse({
                    action: 'publish',
                    expectedRevision: nextRevision,
                  }),

                  actor
                );

                publishedIds.push(firstId);
                nextRevision = publication.updatedAt;
                assert.ok(await readManagedPhoto(firstId, 'large'));

                assert.ok(
                  await getManagedProductPhotoService(
                    id,
                    firstId,
                    'large',
                    String(ownerA)
                  )
                );

                assert.equal(
                  (await Product.findById(id))?.imageUrl,
                  `/api/media/${firstId}/large`
                );

                assert.equal(
                  (await getAdminProductDetailService(id, true))
                    .hasUnpublishedChanges,
                  false
                );
              }

              await updateAdminProduct(
                id,
                edit(nextRevision, { productImage: image }),
                actor
              );

              const second = await Product.findById(id).select(
                '+productImage +pendingPublication'
              );

              assert.ok(second?.pendingPublication?.productImage?.mediaId);

              const secondId = second.pendingPublication.productImage.mediaId;

              ids.push(secondId);
              assert.notEqual(firstId, secondId);
              assert.equal(await readManagedPhoto(secondId, 'large'), null);

              await assert.rejects(
                getManagedProductPhotoService(
                  id,
                  secondId,
                  'large',
                  String(ownerA)
                ),

                (error: unknown) => (error as HttpError).status === 404
              );

              assert.equal(
                await removeUnreferencedProductPhoto(secondId),
                false
              );

              if (status === 'active') {
                assert.ok(await readManagedPhoto(firstId, 'large'));

                await changeAdminProductStatus(
                  id,

                  adminProductStatusSchema.parse({
                    action: 'publish',
                    expectedRevision: second.updatedAt.toISOString(),
                  }),

                  actor
                );

                publishedIds.push(secondId);
                assert.ok(await readManagedPhoto(secondId, 'large'));
                assert.ok(await readManagedPhoto(firstId, 'large'));
              } else {
                assert.equal(
                  await readManagedPhoto(firstId, 'large', true),
                  null
                );

                assert.equal(second.imageUrl, '/images/legacy.webp');
              }

              assert.equal(
                await AdminAuditLog.countDocuments({
                  entityType: 'product',
                  entityId: id,
                  action: 'product.updated',
                }),
                2
              );

              await Product.deleteOne({ _id: id });
            }
          } finally {
            // Test-owned published resources only; production cleanup never does this.
            await Product.deleteMany({ _id: { $in: testProductIds } });

            for (const id of publishedIds)
              await manifestCollection.deleteOne({ _id: id });

            for (const id of ids) await removePrivateProductPhoto(id);
          }
        }
      );

      await context.test(
        'Product lifecycle publishes complete drafts and serializes stock against deactivation',
        async () => {
          const actor = String(adminUserId);

          const png = await sharp({
            create: { width: 4, height: 4, channels: 3, background: 'blue' },
          })
            .png()
            .toBuffer();

          const pdf = Buffer.from('%PDF-1.4\nLifecycle document\n%%EOF');
          const db = mongoose.connection.db;

          assert.ok(db);

          const orders = db.collection(Order.collection.name);

          const manifests = db.collection<{ _id: string }>(
            'productPhotoManifests'
          );

          const orderId = new Types.ObjectId();
          const offerId = new Types.ObjectId();

          const { document } = await uploadAdminProductDocument(actor, {
            name: 'Lifecycle.pdf',
            type: 'application/pdf',
            size: pdf.length,
            dataUrl: `data:application/pdf;base64,${pdf.toString('base64')}`,
          });

          let id: string | undefined;
          let draftPhoto: string | undefined;
          let publicPhoto: string | undefined;

          try {
            const created = await createAdminProduct(
              adminProductCreateSchema.parse({
                form: {
                  name: 'Lifecycle test product',
                  article: `LIFECYCLE-${suffix.slice(-8)}`,
                  categoryId: String(medicineCategoryId),
                  brand: 'Test Brand',
                  series: 'Test Series',
                  manufacturer: 'Test Manufacturer',

                  description:
                    'This is an example description for the product lifecycle integration test. It contains all required information for activation.',

                  productImage: {
                    name: 'Lifecycle.png',
                    type: 'image/png',
                    size: png.length,
                    dataUrl: `data:image/png;base64,${png.toString('base64')}`,
                  },

                  additionalFiles: [document],
                },
              }).form,

              actor
            );

            id = created.id;
            productIds.push(new Types.ObjectId(id));

            const saved = await Product.findById(id).select('+productImage');

            assert.ok(saved?.productImage);
            draftPhoto = saved.productImage.mediaId;
            assert.ok(draftPhoto);
            assert.equal(await readManagedPhoto(draftPhoto, 'large'), null);

            const activation = adminProductStatusSchema.parse({
              action: 'activate',
              expectedRevision: saved.updatedAt.toISOString(),
            });

            const active = await changeAdminProductStatus(
              id,
              activation,
              actor
            );

            assert.equal(active.status, 'active');

            const recordedActivation = await getAdminProductDetailService(
              id,
              true,
              true,
              true,
              true,
              true,
              true
            );

            assert.equal(recordedActivation.canDelete, false);
            assert.equal(recordedActivation.statusActivity?.before, 'new');
            assert.equal(recordedActivation.statusActivity?.after, 'active');

            assert.equal(
              (await getAdminProductDetailService(id, true)).statusActivity,
              null
            );

            const published =
              await Product.findById(id).select('+productImage');

            assert.ok(published?.productImage);
            publicPhoto = published.productImage.mediaId;
            assert.ok(publicPhoto);
            assert.notEqual(publicPhoto, draftPhoto);
            assert.equal(await readManagedPhoto(draftPhoto, 'large'), null);
            assert.ok(await readManagedPhoto(publicPhoto, 'large'));

            await assert.rejects(
              changeAdminProductStatus(id, activation, actor),
              (error: unknown) => (error as HttpError).status === 409
            );

            const changedCategoryId = await getTestProductCategoryId('beauty');

            const workingForm = {
              name: 'Updated lifecycle product',
              article: `LIFECYCLE-WORK-${suffix.slice(-8)}`,
              categoryId: String(changedCategoryId),
              brand: 'Updated Brand',
              series: 'Test Series',
              manufacturer: 'Test Manufacturer',
              description: `${published.description}\n\n## Updated description\n\n| Field | Value |\n| --- | --- |\n| Brand | Updated Brand |`,
            };

            await updateAdminProduct(
              id,

              adminProductUpdateSchema.parse({
                form: workingForm,
                expectedRevision: active.updatedAt,
              }),

              actor
            );

            const staged = await Product.findById(id).select(
              '+pendingPublication'
            );

            assert.ok(staged?.pendingPublication);
            assert.equal(staged.name, published.name);
            assert.equal(staged.article, published.article);
            assert.equal(staged.pendingPublication.name, workingForm.name);

            assert.equal(
              staged.pendingPublication.article,
              workingForm.article
            );

            const workingDetails = await getAdminProductDetailService(id, true);

            assert.equal(workingDetails.name, workingForm.name);
            assert.equal(workingDetails.hasUnpublishedChanges, true);

            const publicDetails = await getProductDetailsService(id);

            const pharmacyDetails = await getManagedProductDetailsService(
              id,
              { userId: String(ownerA), role: 'pharmacy' },
              true
            );

            assert.equal(publicDetails.product.name, published.name);

            assert.equal(
              Object.hasOwn(publicDetails.product, 'hasUnpublishedChanges'),
              false
            );

            assert.equal(pharmacyDetails.product.hasUnpublishedChanges, true);
            assert.equal(publicDetails.product.article, published.article);
            assert.equal(pharmacyDetails.product.name, published.name);
            assert.equal(pharmacyDetails.product.article, published.article);
            assert.equal(pharmacyDetails.product.brand, published.brand);

            assert.equal(
              pharmacyDetails.product.description,
              published.description
            );

            assert.equal(
              pharmacyDetails.product.category.id,
              String(medicineCategoryId)
            );

            assert.equal(
              pharmacyDetails.product.updatedAt,
              publicDetails.product.updatedAt
            );

            const catalogActor = {
              userId: String(ownerA),
              role: 'pharmacy' as const,
            };

            const adminQuery = adminProductListQuerySchema.parse({
              productId: id,
            });

            const ownerQuery = {
              page: 1,
              perPage: 20,
              productId: id,
              ownerCatalog: true,
            };

            for (const optionsOnly of [false, true]) {
              const before = await listAdminProductsService(
                adminQuery,
                optionsOnly
              );

              assert.equal(before.items[0]?.name, published.name);
              assert.equal(before.items[0]?.hasUnpublishedChanges, true);
              assert.equal(before.items[0]?.article, published.article);

              assert.equal(
                before.items[0]?.category?.id,
                String(medicineCategoryId)
              );

              assert.equal(
                (
                  await listAdminProductsService(
                    { ...adminQuery, search: workingForm.article },
                    optionsOnly
                  )
                ).total,
                0
              );
            }

            const pharmacyCatalogBefore = await getManagedProductsService(
              ownerQuery,
              catalogActor
            );

            assert.equal(pharmacyCatalogBefore.items[0]?.name, published.name);

            assert.equal(
              pharmacyCatalogBefore.items[0]?.hasUnpublishedChanges,
              true
            );

            assert.equal(
              pharmacyCatalogBefore.items[0]?.category.id,
              String(medicineCategoryId)
            );

            assert.equal(
              (
                await getManagedProductsService(
                  { ...ownerQuery, articleKeyword: workingForm.article },
                  catalogActor
                )
              ).total,
              0
            );

            assert.equal(
              (
                await getManagedProductsService(
                  { ...ownerQuery, category: 'beauty' },
                  catalogActor
                )
              ).total,
              0
            );

            assert.deepEqual(
              (await listAdminProductCategoryOptions(adminQuery)).map(
                (category) => category.id
              ),
              [String(medicineCategoryId)]
            );

            assert.deepEqual(
              (
                await getManagedProductFiltersService(
                  { productId: id },
                  String(ownerA)
                )
              ).categories.map((category) => category.value),
              ['all', 'medicine']
            );

            assert.equal(
              pharmacyDetails.product.publicSlugId,
              publicDetails.product.publicSlugId
            );

            assert.ok(await getArticleConflict(workingForm.article));

            await assert.rejects(
              changeAdminProductStatus(
                id,

                adminProductStatusSchema.parse({
                  action: 'publish',
                  expectedRevision: active.updatedAt,
                }),

                actor
              ),

              (error: unknown) => (error as HttpError).status === 409
            );

            const discard = adminProductUpdateSchema.parse({
              form: workingForm,
              expectedRevision: staged.updatedAt.toISOString(),
              discardPublicationField: 'name',
            });

            await updateAdminProduct(id, discard, actor);

            const reverted = await getAdminProductDetailService(id, true);

            assert.equal(reverted.name, published.name);
            assert.equal(reverted.article, workingForm.article);
            assert.equal(reverted.hasUnpublishedChanges, true);
            assert.equal(reverted.publishedValues?.article, published.article);

            await assert.rejects(
              updateAdminProduct(id, discard, actor),
              (error: unknown) => (error as HttpError).status === 409
            );

            await updateAdminProduct(
              id,

              adminProductUpdateSchema.parse({
                form: workingForm,
                expectedRevision: reverted.updatedAt,
              }),

              actor
            );

            const restaged = await getAdminProductDetailService(id, true);

            const promoted = await changeAdminProductStatus(
              id,

              adminProductStatusSchema.parse({
                action: 'publish',
                expectedRevision: restaged.updatedAt,
              }),

              actor
            );

            assert.equal(promoted.status, 'active');
            assert.equal((await Product.findById(id))?.name, workingForm.name);

            assert.equal(
              (await getProductDetailsService(id)).product.name,
              workingForm.name
            );

            assert.equal(
              (await getAdminProductDetailService(id, true))
                .hasUnpublishedChanges,
              false
            );

            const pharmacyCatalogAfter = await getManagedProductsService(
              ownerQuery,
              catalogActor
            );

            assert.equal(pharmacyCatalogAfter.items[0]?.name, workingForm.name);

            assert.equal(
              pharmacyCatalogAfter.items[0]?.hasUnpublishedChanges,
              false
            );

            assert.equal(
              pharmacyCatalogAfter.items[0]?.article,
              workingForm.article
            );

            assert.equal(
              pharmacyCatalogAfter.items[0]?.category.id,
              String(changedCategoryId)
            );

            const adminCatalogAfter = await listAdminProductsService({
              ...adminQuery,
              search: workingForm.article,
            });

            assert.equal(adminCatalogAfter.items[0]?.name, workingForm.name);

            assert.equal(
              adminCatalogAfter.items[0]?.hasUnpublishedChanges,
              false
            );

            assert.equal(
              adminCatalogAfter.items[0]?.category?.id,
              String(changedCategoryId)
            );

            const pharmacyAfter = await getManagedProductDetailsService(
              id,
              catalogActor,
              true
            );

            assert.equal(
              pharmacyAfter.product.description,
              workingForm.description
            );

            assert.equal(pharmacyAfter.product.brand, workingForm.brand);
            assert.equal(pharmacyAfter.product.hasUnpublishedChanges, false);

            assert.deepEqual(
              (await listAdminProductCategoryOptions(adminQuery)).map(
                (category) => category.id
              ),

              [String(changedCategoryId)]
            );

            assert.deepEqual(
              (
                await getManagedProductFiltersService(
                  { productId: id },
                  String(ownerA)
                )
              ).categories.map((category) => category.value),
              ['all', 'beauty']
            );

            assert.equal(
              await AdminAuditLog.countDocuments({
                entityType: 'product',
                entityId: id,
                action: 'product.published',
              }),
              1
            );

            const deactivate = adminProductStatusSchema.parse({
              action: 'deactivate',
              expectedRevision: promoted.updatedAt,
              reason: 'Sold out',
            });

            await ProductOffer.create({
              _id: offerId,
              productId: id,
              pharmacyId: pharmacyA,
              price: 19,
              totalQuantity: 2,
              availableQuantity: 1,
              reservedQuantity: 1,
            });

            await assert.rejects(
              changeAdminProductStatus(id, deactivate, actor),
              (error: unknown) => (error as HttpError).status === 409
            );

            await ProductOffer.updateOne(
              { _id: offerId },
              {
                $set: {
                  totalQuantity: 0,
                  availableQuantity: 0,
                  reservedQuantity: 0,
                },
              }
            );

            await orders.insertOne({
              _id: orderId,
              orderNumber: `LIFECYCLE-${orderId}`,
              status: 'new',
              items: [{ productId: new Types.ObjectId(id) }],
            });

            await assert.rejects(
              changeAdminProductStatus(id, deactivate, actor),
              (error: unknown) => (error as HttpError).status === 409
            );

            await orders.updateOne(
              { _id: orderId },
              { $set: { status: 'successful' } }
            );

            await db
              .collection(ProductOffer.collection.name)
              .updateOne({ _id: offerId }, { $unset: { totalQuantity: 1 } });

            await assert.rejects(
              changeAdminProductStatus(id, deactivate, actor),
              (error: unknown) => (error as HttpError).status === 409
            );

            await db
              .collection(ProductOffer.collection.name)
              .updateOne({ _id: offerId }, { $set: { totalQuantity: 0 } });

            const race = await Promise.allSettled([
              changeAdminProductStatus(id, deactivate, actor),
              setPharmacyOfferStock(offerId, 1),
            ]);

            assert.equal(
              race.filter((result) => result.status === 'fulfilled').length,
              1
            );

            let blocked = await Product.findById(id);

            assert.ok(blocked);

            if (blocked.status === 'active') {
              await setPharmacyOfferStock(offerId, 0);
              await changeAdminProductStatus(id, deactivate, actor);

              blocked = await Product.findById(id);
            }

            assert.ok(blocked);
            assert.equal(blocked.status, 'blocked');

            const recordedDeactivation = await getAdminProductDetailService(
              id,
              true,
              true,
              true,
              true,
              true,
              true
            );

            assert.equal(recordedDeactivation.statusActivity?.before, 'active');
            assert.equal(recordedDeactivation.statusActivity?.after, 'blocked');

            assert.equal(
              recordedDeactivation.statusActivity?.reason,
              'Sold out'
            );

            await assert.rejects(
              setPharmacyOfferStock(offerId, 1),
              (error: unknown) => (error as HttpError).status === 409
            );

            await assert.rejects(
              reserveOfferStock(offerId, 1),
              (error: unknown) => (error as HttpError).status === 409
            );

            assert.equal(
              (await ProductOffer.findById(offerId))?.totalQuantity,
              0
            );

            assert.ok(
              await orders.findOne({ _id: orderId, status: 'successful' })
            );

            await OwnerProductSelection.create({
              ownerId: ownerB,
              productId: id,
            });

            const inheritedOffer = await ProductOffer.create({
              productId: id,
              pharmacyId: pharmacyB,
              price: 21,
              totalQuantity: 0,
              availableQuantity: 0,
              reservedQuantity: 0,
            });

            const offersBeforeReactivation = await ProductOffer.find({
              productId: id,
            })
              .sort({ _id: 1 })
              .lean();

            const reactivated = await changeAdminProductStatus(
              id,

              adminProductStatusSchema.parse({
                action: 'reactivate',
                expectedRevision: blocked.updatedAt.toISOString(),
              }),

              actor
            );

            assert.equal(reactivated.status, 'active');

            const recordedReactivation = await getAdminProductDetailService(
              id,
              true,
              true,
              true,
              true,
              true,
              true
            );

            assert.equal(
              recordedReactivation.statusActivity?.before,
              'blocked'
            );

            assert.equal(recordedReactivation.statusActivity?.after, 'active');
            assert.equal((await ProductOffer.findById(offerId))?.price, 19);

            assert.equal(
              (await ProductOffer.findById(offerId))?.totalQuantity,
              0
            );

            assert.deepEqual(
              await ProductOffer.find({ productId: id })
                .sort({ _id: 1 })
                .lean(),
              offersBeforeReactivation
            );

            assert.equal(
              (await ProductOffer.findById(inheritedOffer._id))?.price,
              21
            );

            assert.ok(await readManagedPhoto(publicPhoto, 'large'));

            assert.equal(
              await AdminAuditLog.countDocuments({
                entityType: 'product',
                entityId: id,
                action: 'product.status.changed',
              }),
              3
            );
          } finally {
            await orders.deleteOne({ _id: orderId });

            if (id) {
              await ProductOffer.deleteMany({ productId: id });
              await OwnerProductSelection.deleteMany({ productId: id });
              await Product.deleteOne({ _id: id });
            }

            await ProductDocumentFile.deleteOne({ _id: document.documentId });

            if (publicPhoto) {
              await manifests.deleteOne({ _id: publicPhoto });
              await removePrivateProductPhoto(publicPhoto);
            }

            if (draftPhoto) await removePrivateProductPhoto(draftPhoto);
          }
        }
      );

      await context.test(
        'concurrent source creation and rejection cannot both commit',

        async () => {
          const request = await ProductRequest.create({
            pharmacyId: pharmacyA,
            name: 'Concurrent moderation request',
            article: `REQ-MODERATE-${suffix.slice(-10)}`,
            categoryMode: 'catalog',
            categoryId: medicineCategoryId,
            status: 'on_moderation',
          });

          requestIds.push(request._id as Types.ObjectId);

          const sourceId = String(request._id);
          const actor = String(adminUserId);

          const input = adminProductCreateSchema.parse({
            form: {
              name: request.name,
              article: request.article,
              sourceRequestId: sourceId,
            },

            expectedSourceRevision: request.updatedAt.toISOString(),
          });

          const results = await Promise.allSettled([
            createAdminProduct(input.form, actor, undefined, input, true),

            moderateProductRequestByAdminService(
              sourceId,
              { status: 'rejected', reason: 'Concurrent rejection.' },
              actor
            ),
          ]);

          assert.equal(
            results.filter((result) => result.status === 'fulfilled').length,
            1
          );

          const current = await ProductRequest.findById(sourceId);

          assert.ok(current);
          assert.equal(current.productId, undefined);

          const draft = await Product.findOne({ sourceRequestId: sourceId });

          if (draft) {
            productIds.push(draft._id as Types.ObjectId);
            assert.equal(current.status, 'on_moderation');
            assert.equal(draft.status, 'new');

            await deleteAdminProduct(
              String(draft._id),
              draft.updatedAt.toISOString(),
              actor,
              undefined,
              true
            );
          } else {
            assert.equal(current.status, 'rejected');
          }
        }
      );
    } finally {
      await Promise.all([
        ProductRequest.deleteMany({ _id: { $in: requestIds } }),

        PharmacyNote.deleteMany({
          entityType: 'product_request',
          entityId: { $in: requestIds },
        }),

        ProductAdminComment.deleteMany({ productId: { $in: productIds } }),
        Product.deleteMany({ _id: { $in: productIds } }),
        Pharmacy.deleteMany({ _id: { $in: [pharmacyA, pharmacyB] } }),
        User.deleteMany({ _id: { $in: [ownerA, ownerB, adminUserId] } }),

        AdminAuditLog.deleteMany({
          actorUserId: { $in: [ownerA, ownerB, adminUserId] },
        }),

        ProductRequestAdminComment.deleteMany({
          productRequestId: { $in: requestIds },
        }),
      ]);
    }
  }
);

//===================================================================

// Stage 15.2 tests storage invariants only. The real Admin create/approval
// workflow is covered when those routes and services are wired in 15.5/15.7.
test(
  'Product requires an article for new drafts; unique indexes protect articles and sources',
  { skip: shouldSkip },

  async (context) => {
    context.after(() => mongoose.disconnect());

    await mongoose.connect(getTestMongoUri());
    await Product.init();

    const indexes = await Product.collection.indexes();

    assert.equal(
      inspectProductDraftIndexes(indexes).ready,
      true,
      'Apply the reviewed Product draft index migration on the test database first.'
    );

    const ids = Array.from({ length: 4 }, () => new Types.ObjectId());
    const sourceRequestId = new Types.ObjectId();
    const article = `DRAFT-${ids[0].toHexString().toUpperCase()}`;

    try {
      await assert.rejects(
        Product.create({ _id: ids[0], name: 'Missing article', status: 'new' }),
        (error: unknown) =>
          error instanceof mongoose.Error.ValidationError &&
          Boolean(error.errors.article)
      );

      await Product.create({
        _id: ids[0],
        name: 'Draft one',
        status: 'new',
        article: `DRAFT-A-${ids[0].toHexString()}`,
      });

      await Product.create({
        _id: ids[1],
        name: 'Draft two',
        status: 'new',
        article: `DRAFT-B-${ids[1].toHexString()}`,
      });

      assert.equal(
        await Product.countDocuments({
          _id: { $in: ids.slice(0, 2) },
          article: { $exists: true },
          categoryId: { $exists: false },
        }),
        2
      );

      await Product.create({
        _id: ids[2],
        name: 'Draft with source',
        status: 'new',
        article,
        sourceRequestId,
      });

      await assert.rejects(
        Product.create({
          _id: ids[3],
          name: 'Duplicate article',
          status: 'new',
          article: article.toLowerCase(),
        }),

        (error: unknown) => (error as { code?: number }).code === 11000
      );

      await assert.rejects(
        Product.create({
          _id: ids[3],
          name: 'Duplicate source',
          status: 'new',
          article: `DRAFT-C-${ids[3].toHexString()}`,
          sourceRequestId,
        }),

        (error: unknown) => (error as { code?: number }).code === 11000
      );

      assert.equal(await Product.countDocuments({ _id: { $in: ids } }), 3);
    } finally {
      await Product.deleteMany({ _id: { $in: ids } });
    }
  }
);

//===================================================================

// Stage 15.4: read-only aggregation contract, with isolated test IDs.
test(
  'Admin Product reads include New, count global stock and unfinished orders, and preserve historical links',
  { skip: shouldSkip },

  async (context) => {
    context.after(() => mongoose.disconnect());

    await mongoose.connect(getTestMongoUri());
    await Product.init();

    const draftId = new Types.ObjectId();
    const activeId = new Types.ObjectId();
    const sourceId = new Types.ObjectId();
    const pharmacyId = new Types.ObjectId();

    const orderIds = [
      new Types.ObjectId(),
      new Types.ObjectId(),
      new Types.ObjectId(),
    ];

    const categoryId = await getTestProductCategoryId();
    const ownerId = new Types.ObjectId();
    const search = `ReadTest${activeId.toHexString()}`;
    const orders = mongoose.connection.collection(Order.collection.name);

    const selections = mongoose.connection.collection(
      OwnerProductSelection.collection.name
    );

    const offers = mongoose.connection.collection(ProductOffer.collection.name);

    const requests = mongoose.connection.collection(
      ProductRequest.collection.name
    );

    try {
      // A pre-existing legacy draft without an article must remain readable.
      await Product.create({
        _id: draftId,
        name: `${search} Draft`,
        status: 'new',
        article: `READ-DRAFT-${draftId.toHexString()}`,
        sourceRequestId: sourceId,
        noteForAdmin: 'Internal only',
      });

      await Product.collection.updateOne(
        { _id: draftId },
        { $unset: { article: '' } }
      );

      await Product.create({
        _id: activeId,
        name: `${search} Active`,
        status: 'active',
        categoryId,
        article: `READ-${activeId.toHexString().toUpperCase()}`,
      });

      // Only fields consumed by the read aggregation are needed for these isolated fixtures.
      // Intentionally no live pharmacy: eligibility must include every offer, even orphaned/blocked pharmacies.
      await offers.insertOne({
        productId: activeId,
        pharmacyId,
        totalQuantity: 5,
        availableQuantity: 3,
        reservedQuantity: 2,
        price: 100,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await selections.insertOne({
        productId: activeId,
        ownerId,
        createdAt: new Date(),
      });

      await requests.insertOne({
        _id: sourceId,
        name: `${search} source`,
        article: `SRC-${sourceId.toHexString().toUpperCase()}`,
        status: 'on_moderation',
        ownerId,
      });

      const soldAt = new Date('2026-01-01T12:00:00.000Z');

      await orders.insertMany([
        {
          _id: orderIds[0],
          orderNumber: `READ-${orderIds[0].toHexString()}`,
          status: 'new',
          items: [{ productId: activeId }, { productId: activeId }],
        },
        {
          _id: orderIds[1],
          orderNumber: `READ-${orderIds[1].toHexString()}`,
          status: 'in_progress',
          items: [{ productId: activeId }],
        },
        {
          _id: orderIds[2],
          orderNumber: `READ-${orderIds[2].toHexString()}`,
          status: 'successful',
          items: [{ productId: activeId }],
          successfulAt: soldAt,
        },
      ]);

      const query = adminProductListQuerySchema.parse({
        search,
        page: '99',
        perPage: '10',
      });

      const page = await listAdminProductsService(query);

      assert.equal(page.total, 2);
      assert.equal(page.page, 1);

      const draft = await getAdminProductDetailService(String(draftId), false);

      assert.equal(draft.article, null);
      assert.equal(draft.category, null);
      assert.equal(draft.noteForAdmin, 'Internal only');
      assert.equal(draft.sourceRequestId, null);
      assert.equal(draft.canEdit, false);
      assert.equal(draft.canDelete, false);
      assert.equal(draft.statusActivity, null);

      assert.equal(
        (
          await getAdminProductDetailService(
            String(draftId),
            false,
            false,
            false,
            true,
            false
          )
        ).canDelete,
        false
      );

      const deletableDraft = await getAdminProductDetailService(
        String(draftId),
        true,
        false,
        false,
        true,
        true
      );

      assert.equal(deletableDraft.canDelete, true);
      assert.equal(deletableDraft.hasDeleteDependencies, false);

      await selections.insertOne({ productId: draftId, ownerId });

      try {
        assert.equal(
          (
            await listAdminProductsService(
              adminProductListQuerySchema.parse({
                ownerId: String(ownerId),
                productId: String(draftId),
                status: 'new',
              })
            )
          ).total,
          0
        );

        assert.equal(
          (await getAdminProductStatisticsService({ ownerId: String(ownerId) }))
            .new,
          0
        );

        assert.equal(
          (
            await getAdminProductDetailService(
              String(draftId),
              true,
              false,
              false,
              true,
              true
            )
          ).hasDeleteDependencies,
          true
        );
      } finally {
        await selections.deleteOne({ productId: draftId, ownerId });
      }

      assert.equal(
        (
          await getAdminProductDetailService(
            String(draftId),
            false,
            true,
            false
          )
        ).canEdit,
        false
      );

      assert.equal(
        (await getAdminProductDetailService(String(draftId), true, true, true))
          .canEdit,
        true
      );

      assert.equal(draft.requestsCount, 1);

      assert.equal(
        (await getAdminProductDetailService(String(draftId), true))
          .sourceRequestId,
        String(sourceId)
      );

      const options = await listAdminProductsService(
        adminProductOptionsQuerySchema.parse({ search, status: 'new' }),
        true
      );

      assert.equal(options.total, 1);
      assert.equal(options.items[0].id, String(draftId));
      assert.ok(!('noteForAdmin' in options.items[0]));
      assert.equal(options.items[0].privatePhotoAvailable, false);

      const categoryOptions = await listAdminProductCategoryOptions(
        adminProductOptionsQuerySchema.parse({
          search,
          pharmacyId: String(pharmacyId),
        })
      );

      assert.deepEqual(
        categoryOptions.map((category) => category.id),
        [] // An orphan offer does not define a pharmacy's catalog.
      );

      assert.deepEqual(
        await listAdminProductCategoryOptions(
          adminProductOptionsQuerySchema.parse({ search, status: 'new' })
        ),
        []
      );

      // Explicit owner selections remain visible even when no offer currently
      // belongs to that owner. Inventory still counts only actual scoped offers.
      const ownerSelectionOnly = await listAdminProductsService(
        adminProductListQuerySchema.parse({
          productId: String(activeId),
          ownerId: String(ownerId),
        })
      );

      assert.equal(ownerSelectionOnly.total, 1);

      const selectedRow = ownerSelectionOnly.items[0];

      assert.ok('scopeInventory' in selectedRow);

      assert.deepEqual(selectedRow.scopeInventory, {
        pharmaciesCount: 0,
        stockQuantity: 0,
        reservedQuantity: 0,
        availableQuantity: 0,
        price: null,
      });

      assert.equal(
        (
          await listAdminProductsService(
            adminProductListQuerySchema.parse({
              productId: String(activeId),
              ownerId: String(ownerId),
              pharmacyId: String(pharmacyId),
            })
          )
        ).total,
        0
      );

      // This isolated fixture intentionally begins as an orphan offer. It must
      // contribute to inventory metrics but not invent a selectable pharmacy.
      const pharmacyScope = adminProductOptionsQuerySchema.parse({
        productId: String(activeId),
        perPage: 20,
      });

      assert.deepEqual(
        (await listAdminProductPharmacyOptions(pharmacyScope)).items,
        []
      );

      const pharmacyCollection = mongoose.connection.collection(
        Pharmacy.collection.name
      );

      await pharmacyCollection.insertOne({
        _id: pharmacyId,
        name: `${search} Pharmacy`,
        ownerId,
        status: 'new',
      });

      try {
        assert.deepEqual(
          (await listAdminProductPharmacyOptions(pharmacyScope)).items,
          [{ id: String(pharmacyId), name: `${search} Pharmacy` }]
        );

        assert.deepEqual(
          (
            await listAdminProductPharmacyOptions({
              ...pharmacyScope,
              search: 'unmatched',
            })
          ).items,
          []
        );

        assert.deepEqual(
          (
            await listAdminProductPharmacyOptions({
              ...pharmacyScope,
              search: String(pharmacyId),
            })
          ).items.map((item) => item.id),
          [String(pharmacyId)]
        );

        assert.deepEqual(
          (
            await listAdminProductPharmacyOptions({
              ...pharmacyScope,
              status: 'new',
            })
          ).items,
          []
        );

        assert.deepEqual(
          (
            await listAdminProductPharmacyOptions({
              ...pharmacyScope,
              addedToPharmacies: 'not-added',
            })
          ).items,
          []
        );

        assert.deepEqual(
          (await listAdminProductPharmacyOptions({ ...pharmacyScope, page: 2 }))
            .items,
          []
        );

        assert.deepEqual(
          (
            await listAdminProductCategoryOptions(
              adminProductOptionsQuerySchema.parse({
                pharmacyId: String(pharmacyId),
                productId: String(activeId),
              })
            )
          ).map((category) => category.id),
          [String(categoryId)]
        );

        // Even before its physical offer exists, a New pharmacy inherits
        // membership; the inventory tab must fail closed instead of inventing stock.
        const missingPharmacy = new Types.ObjectId();

        await pharmacyCollection.insertOne({
          _id: missingPharmacy,
          name: `${search} Missing`,
          ownerId,
          status: 'new',
        });

        try {
          const inherited = await listAdminProductsService(
            adminProductListQuerySchema.parse({
              pharmacyId: String(missingPharmacy),
              productId: String(activeId),
            })
          );

          assert.equal(inherited.total, 1);

          const row = inherited.items[0];

          assert.ok('scopeInventory' in row);

          assert.deepEqual(row.scopeInventory, {
            pharmaciesCount: 0,
            stockQuantity: 0,
            reservedQuantity: 0,
            availableQuantity: 0,
            price: null,
          });

          assert.deepEqual(
            await getAdminProductStatisticsService({
              pharmacyId: String(missingPharmacy),
            }),

            { total: 1, new: 0, active: 1, blocked: 0 }
          );

          const inheritedScope = {
            ownerId: String(ownerId),
            pharmacyId: String(missingPharmacy),
          };

          const inheritedOptionsQuery = adminProductOptionsQuerySchema.parse({
            ...inheritedScope,
            search,
            page: 99,
            perPage: 1,
          });

          for (const optionsOnly of [false, true]) {
            const result = await listAdminProductsService(
              inheritedOptionsQuery,
              optionsOnly
            );

            assert.equal(result.total, 1);
            assert.equal(result.page, 1);
            assert.equal(result.totalPages, 1);

            assert.deepEqual(
              result.items.map((item) => item.id),
              [String(activeId)]
            );

            if (!optionsOnly) {
              const inheritedRow = result.items[0];

              assert.ok('scopeInventory' in inheritedRow);
              assert.deepEqual(inheritedRow.scopeInventory, row.scopeInventory);
            }
          }

          assert.deepEqual(
            (await listAdminProductCategoryOptions(inheritedOptionsQuery)).map(
              (category) => category.id
            ),
            [String(categoryId)]
          );

          assert.deepEqual(
            await getAdminProductStatisticsService(inheritedScope),
            { total: 1, new: 0, active: 1, blocked: 0 }
          );

          assert.ok(
            (await listAdminProductPharmacyOptions(pharmacyScope)).items.some(
              (item) => item.id === String(missingPharmacy)
            )
          );

          const inheritedPharmacyOptions =
            await listAdminProductPharmacyOptions({
              ...pharmacyScope,
              ...inheritedScope,
            });

          assert.deepEqual(
            inheritedPharmacyOptions.items.map((item) => item.id).sort(),
            [String(pharmacyId), String(missingPharmacy)].sort()
          );

          assert.deepEqual(
            (
              await listAdminProductPharmacyOptions({
                ...pharmacyScope,
                ...inheritedScope,
                search: String(missingPharmacy),
              })
            ).items.map((item) => item.id),
            [String(missingPharmacy)]
          );

          await assert.rejects(
            getAdminProductPharmaciesService(String(activeId), {
              ownerId: String(ownerId),
              pharmacyId: String(missingPharmacy),
              page: 1,
              perPage: 20,
            }),

            (error: unknown) => (error as HttpError).status === 409
          );
        } finally {
          await pharmacyCollection.deleteOne({ _id: missingPharmacy });
        }
      } finally {
        await pharmacyCollection.deleteOne({ _id: pharmacyId });
      }

      // Isolate scope/price assertions from the existing global lifecycle checks.
      const secondPharmacy = new Types.ObjectId();
      const thirdPharmacy = new Types.ObjectId();
      const anotherOwner = new Types.ObjectId();

      const userCollection = mongoose.connection.collection(
        User.collection.name
      );

      await pharmacyCollection.insertMany([
        {
          _id: pharmacyId,
          name: `${search} Pharmacy`,
          ownerId,
          status: 'active',
        },
        {
          _id: secondPharmacy,
          name: `${search} Second`,
          ownerId,
          status: 'active',
          location: { region: 'Cherkasy region', settlement: 'Cherkasy' },
        },
        {
          _id: thirdPharmacy,
          name: `${search} Third`,
          ownerId: anotherOwner,
          status: 'blocked',
        },
      ]);

      try {
        await selections.insertOne({
          productId: activeId,
          ownerId: anotherOwner,
        });

        await userCollection.insertMany(
          [ownerId, anotherOwner].map((_id) => ({
            _id,
            name: 'Read Test Owner',

            ...(String(_id) === String(ownerId)
              ? { pictureUrl: 'https://example.com/owner.png' }
              : {}),

            role: 'pharmacy',
            status: 'active',
            email: `${_id}@example.com`,
            phone: `test-${_id}`,
          }))
        );

        await offers.insertMany([
          {
            productId: activeId,
            pharmacyId: secondPharmacy,
            createdAt: new Date(),
            updatedAt: new Date(),
            price: 200,
            totalQuantity: 4,
            reservedQuantity: 1,
            availableQuantity: 3,
          },
          {
            productId: activeId,
            pharmacyId: thirdPharmacy,
            createdAt: new Date(),
            updatedAt: new Date(),
            price: 300,
            totalQuantity: 6,
            reservedQuantity: 0,
            availableQuantity: 6,
          },
        ]);

        // Product sales sum matching historical lines only, across all
        // pharmacies or the selected owner/pharmacy. Include legacy status history and Kyiv midnight.
        const salesOrderIds = Array.from(
          { length: 5 },
          () => new Types.ObjectId()
        );

        const buyer = new Types.ObjectId();
        const otherBuyer = new Types.ObjectId();
        const item = { productId: activeId, quantity: 2, totalPrice: 80 };
        const date = new Date('2025-12-31T22:30:00.000Z'); // Jan 1 in Kyiv

        try {
          await orders.updateOne(
            { _id: orderIds[2] },
            { $set: { pharmacyId, userId: buyer, items: [item] } }
          );

          await orders.insertMany([
            {
              _id: salesOrderIds[0],
              orderNumber: `SALES-${salesOrderIds[0]}`,
              status: 'successful',
              pharmacyId: secondPharmacy,
              userId: buyer,
              successfulAt: date,

              items: [
                item,
                { productId: activeId, quantity: 1, totalPrice: 50 },
                { productId: draftId, quantity: 10, totalPrice: 999 },
              ],
            },
            {
              _id: salesOrderIds[1],
              orderNumber: `SALES-${salesOrderIds[1]}`,
              status: 'successful',
              pharmacyId: thirdPharmacy,
              userId: otherBuyer,
              statusHistory: [{ status: 'successful', changedAt: date }],
              items: [item],
            },
            {
              _id: salesOrderIds[2],
              orderNumber: `SALES-${salesOrderIds[2]}`,
              status: 'rejected',
              pharmacyId: thirdPharmacy,
              userId: otherBuyer,
              successfulAt: date,
              items: [item],
            },
            {
              _id: salesOrderIds[3],
              orderNumber: `SALES-${salesOrderIds[3]}`,
              status: 'successful',
              pharmacyId: thirdPharmacy,
              userId: otherBuyer,
              successfulAt: new Date('2025-12-31T21:30:00.000Z'),
              items: [item],
            },
            {
              _id: salesOrderIds[4],
              orderNumber: `SALES-${salesOrderIds[4]}`,
              status: 'successful',
              pharmacyId: new Types.ObjectId(),
              userId: buyer,
              successfulAt: date,
              items: [{ productId: activeId, quantity: 1, totalPrice: 10 }],
            },
          ]);

          const sales = (
            groupBy: 'day' | 'month' = 'day',
            scope: Record<string, string> = {}
          ) =>
            getAdminProductSalesService(
              String(activeId),

              adminProductSalesQuerySchema.parse({
                dateFrom: '2026-01-01',
                dateTo: '2026-01-31',
                groupBy,
                ...scope,
              })
            );

          const global = await sales();

          assert.deepEqual(Object.keys(global).sort(), [
            'currency',
            'groupBy',
            'points',
          ]);

          assert.equal(global.points.length, 31);

          assert.deepEqual(global.points[0], {
            key: '2026-01-01',
            label: global.points[0].label,
            quantity: 8,
            amount: 300,
          });

          assert.ok(
            global.points
              .slice(1)
              .every((point) => point.amount === 0 && point.quantity === 0)
          );

          const monthly = await sales('month');

          assert.equal(monthly.points.length, 1);

          assert.deepEqual(monthly.points[0], {
            key: '2026-01',
            label: monthly.points[0].label,
            quantity: 8,
            amount: 300,
          });

          const ownerSales = await sales('day', { ownerId: String(ownerId) });

          assert.deepEqual(ownerSales.points[0], {
            key: '2026-01-01',
            label: ownerSales.points[0].label,
            quantity: 5,
            amount: 210,
          });

          const pharmacySales = await sales('day', {
            ownerId: String(ownerId),
            pharmacyId: String(secondPharmacy),
          });

          assert.deepEqual(pharmacySales.points[0], {
            key: '2026-01-01',
            label: pharmacySales.points[0].label,
            quantity: 3,
            amount: 130,
          });

          const foreignPharmacySales = await sales('day', {
            ownerId: String(ownerId),
            pharmacyId: String(thirdPharmacy),
          });

          assert.ok(
            foreignPharmacySales.points.every(
              (point) => point.amount === 0 && point.quantity === 0
            )
          );

          const inventory = (
            scope: {
              ownerId?: string;
              pharmacyId?: string;
              page?: number;
              perPage?: number;
              status?: 'active' | 'blocked';
              stock?: 'available' | 'unavailable';
              region?: string;
              settlement?: string;
            } = {}
          ) =>
            getAdminProductPharmaciesService(String(activeId), {
              page: 1,
              perPage: 20,
              ...scope,
            });

          const allInventory = await inventory({ perPage: 1 });

          assert.equal(allInventory.items.length, 1);
          assert.equal(allInventory.total, 3);
          assert.ok(!Object.hasOwn(allInventory, 'statistics'));
          assert.ok(allInventory.filterOptions.dates.length > 0);

          const ownerInventory = await inventory({ ownerId: String(ownerId) });

          assert.equal(ownerInventory.total, 2);

          assert.ok(
            ownerInventory.items.every(
              (row) =>
                row.ownerId === String(ownerId) &&
                row.ownerPictureUrl === 'https://example.com/owner.png'
            )
          );

          const foreignInventory = await inventory({
            ownerId: String(anotherOwner),
          });

          assert.equal(foreignInventory.total, 1);
          assert.equal(foreignInventory.items[0].ownerPictureUrl, null);

          assert.equal(
            (
              await inventory({
                ownerId: String(ownerId),
                pharmacyId: String(thirdPharmacy),
              })
            ).total,
            0
          );

          assert.equal(
            ownerInventory.items.reduce((sum, row) => sum + row.stock, 0),
            9
          );

          const pharmacyInventory = await inventory({
            ownerId: String(ownerId),
            pharmacyId: String(secondPharmacy),
          });

          assert.equal(pharmacyInventory.total, 1);
          assert.equal(pharmacyInventory.items[0].stock, 4);
          assert.equal(pharmacyInventory.items[0].price, 200);
          assert.equal(pharmacyInventory.items[0].lastPriceUpdate, null);

          // Oversized legacy data URLs never enter a paginated registry payload.
          await userCollection.updateOne(
            { _id: ownerId },
            {
              $set: { pictureUrl: `data:image/png;base64,${'A'.repeat(4096)}` },
            }
          );

          try {
            const boundedInventory = await inventory({
              ownerId: String(ownerId),
            });

            assert.equal(boundedInventory.total, 2);

            assert.ok(
              boundedInventory.items.every(
                (row) => row.ownerPictureUrl === null
              )
            );
          } finally {
            await userCollection.updateOne(
              { _id: ownerId },
              { $set: { pictureUrl: 'https://example.com/owner.png' } }
            );
          }

          const locationInventory = await inventory({
            region: 'cherkasy-region',
            settlement: 'cherkasy',
          });

          assert.deepEqual(
            locationInventory.items.map((row) => row.id),
            [String(secondPharmacy)]
          );

          assert.equal(
            (await inventory({ region: 'cherkasy-region', settlement: 'lviv' }))
              .total,
            0
          );

          const pricedOffer = await offers.findOne({
            productId: activeId,
            pharmacyId: secondPharmacy,
          });

          assert.ok(pricedOffer);

          const stockMovements = mongoose.connection.collection(
            StockMovement.collection.name
          );

          const arrivalDate = new Date('2026-01-01T10:00:00.000Z');

          const movementIds = [
            new Types.ObjectId(),
            new Types.ObjectId(),
            new Types.ObjectId(),
          ];

          const movementBase = {
            productOfferId: pricedOffer._id,
            productId: activeId,
            pharmacyId: secondPharmacy,
            unitPrice: 200,
          };

          await stockMovements.insertMany([
            {
              ...movementBase,
              _id: movementIds[0],
              eventType: 'arrival',
              source: 'pharmacy_stock',
              stockDelta: 4,
              occurredAt: arrivalDate,
            },
            {
              ...movementBase,
              _id: movementIds[1],
              eventType: 'reserve',
              source: 'client_order',
              stockDelta: 0,
              occurredAt: new Date('2026-01-02T10:00:00.000Z'),
            },
            {
              ...movementBase,
              _id: movementIds[2],
              eventType: 'arrival',
              source: 'pharmacy_stock',
              stockDelta: 0,
              occurredAt: new Date('2026-01-03T10:00:00.000Z'),
            },
          ]);

          try {
            const pricedInventory = await inventory({
              ownerId: String(ownerId),
              pharmacyId: String(secondPharmacy),
            });

            assert.equal(
              pricedInventory.items[0].lastPriceUpdate,
              arrivalDate.toISOString()
            );

            assert.equal(
              pricedInventory.items[0].lastPriceUpdateReconstructed,
              false
            );

            const ownerOffer = async () => {
              const { product } = await getManagedProductDetailsService(
                String(activeId),
                { userId: String(ownerId), role: 'pharmacy' },
                true
              );

              const offer = product.offers.find(
                (row) => row.pharmacyId === String(secondPharmacy)
              );

              assert.ok(offer);

              return offer;
            };

            assert.equal(
              (await ownerOffer()).lastPriceUpdate,
              arrivalDate.toISOString()
            );

            await stockMovements.updateOne(
              { _id: movementIds[0] },
              {
                $set: {
                  unitPrice: 0,
                  comment:
                    'Initial stock added from the owner-wide product catalog.',
                  reservedDelta: 0,
                  reservedAfter: 0,
                  stockAfter: 4,
                  availableDelta: 4,
                  availableAfter: 4,
                },
              }
            );

            const legacyInventory = await inventory({
              ownerId: String(ownerId),
              pharmacyId: String(secondPharmacy),
            });

            assert.equal(
              legacyInventory.items[0].lastPriceUpdate,
              arrivalDate.toISOString()
            );

            assert.equal(
              legacyInventory.items[0].lastPriceUpdateReconstructed,
              true
            );

            const legacyOffer = await ownerOffer();

            assert.equal(
              legacyOffer.lastPriceUpdate,
              arrivalDate.toISOString()
            );

            assert.equal(legacyOffer.lastPriceUpdateReconstructed, true);

            const publicDetails = await getProductDetailsService(
              String(activeId)
            );

            assert.ok(
              publicDetails.product.offers.some(
                (row) => row.pharmacyId === String(secondPharmacy)
              )
            );

            assert.ok(
              publicDetails.product.offers.every(
                (row) =>
                  row.lastPriceUpdate === undefined &&
                  row.lastPriceUpdateReconstructed === undefined
              )
            );

            await stockMovements.updateOne(
              { _id: movementIds[0] },
              { $set: { comment: 'Unknown zero-price arrival' } }
            );

            assert.equal(
              (
                await inventory({
                  ownerId: String(ownerId),
                  pharmacyId: String(secondPharmacy),
                })
              ).items[0].lastPriceUpdate,
              null
            );

            assert.equal((await ownerOffer()).lastPriceUpdate, null);
          } finally {
            await stockMovements.deleteMany({ _id: { $in: movementIds } });
          }

          assert.ok(!Object.hasOwn(pharmacyInventory.items[0], 'ordersCount'));
          assert.equal(pharmacyInventory.items[0].sellable, true);

          assert.equal(
            (
              await inventory({
                ownerId: String(ownerId),
                pharmacyId: String(secondPharmacy),
                status: 'blocked',
              })
            ).total,
            0
          );

          assert.equal(
            (
              await inventory({
                ownerId: String(ownerId),
                pharmacyId: String(secondPharmacy),
                stock: 'available',
              })
            ).total,
            1
          );

          // Owner status alone must make a pharmacy's stock unsellable,
          // without changing membership, inventory, or historical sales.
          await userCollection.updateOne(
            { _id: ownerId },
            { $set: { status: 'blocked' } }
          );

          try {
            const blockedOwnerInventory = await inventory({
              ownerId: String(ownerId),
            });

            assert.deepEqual(
              blockedOwnerInventory.items.map((row) => row.stock),
              ownerInventory.items.map((row) => row.stock)
            );

            assert.ok(
              blockedOwnerInventory.items.every((row) => !row.sellable)
            );

            assert.deepEqual(
              (await sales('day', { ownerId: String(ownerId) })).points,
              ownerSales.points
            );
          } finally {
            await userCollection.updateOne(
              { _id: ownerId },
              { $set: { status: 'active' } }
            );
          }

          // Status changes must never create or remove a catalog membership.
          for (const status of [
            'new',
            'on_verification',
            'on_reactivation',
            'blocked',
            'on_moderation',
          ]) {
            await pharmacyCollection.updateOne(
              { _id: secondPharmacy },
              { $set: { status } }
            );

            const scoped = await inventory({
              ownerId: String(ownerId),
              pharmacyId: String(secondPharmacy),
            });

            assert.equal(scoped.total, 1);
            assert.equal(scoped.items[0].sellable, status === 'on_moderation');

            assert.equal(
              scoped.items[0].stock,
              pharmacyInventory.items[0].stock
            );
          }

          await pharmacyCollection.updateOne(
            { _id: secondPharmacy },
            { $set: { status: 'active' } }
          );

          const secondOffer = {
            productId: activeId,
            pharmacyId: secondPharmacy,
          };

          await offers.updateOne(secondOffer, { $set: { price: 0 } });

          assert.equal(
            (
              await inventory({
                ownerId: String(ownerId),
                pharmacyId: String(secondPharmacy),
              })
            ).items[0].sellable,
            false
          );

          await offers.updateOne(secondOffer, {
            $set: { price: 200, availableQuantity: 0, reservedQuantity: 4 },
          });

          assert.equal(
            (
              await inventory({
                ownerId: String(ownerId),
                pharmacyId: String(secondPharmacy),
              })
            ).items[0].sellable,
            false
          );

          await offers.updateOne(secondOffer, {
            $set: { availableQuantity: 3, reservedQuantity: 1 },
          });

          // An unrelated legacy offer must not grant membership or appear in
          // the canonical pharmacy facet, but global stock guards retain it.
          await selections.deleteOne({
            productId: activeId,
            ownerId: anotherOwner,
          });

          try {
            assert.equal(
              (await inventory({ ownerId: String(anotherOwner) })).total,
              0
            );

            assert.equal((await inventory()).total, 2);

            assert.equal(
              (
                await listAdminProductsService(
                  adminProductListQuerySchema.parse({
                    pharmacyId: String(thirdPharmacy),
                    productId: String(activeId),
                  })
                )
              ).total,
              0
            );

            assert.equal(
              (await getAdminProductDetailService(String(activeId), true))
                .stockQuantity,
              15
            );
          } finally {
            await selections.insertOne({
              productId: activeId,
              ownerId: anotherOwner,
            });
          }

          assert.equal(
            (
              await inventory({
                ownerId: String(anotherOwner),
                pharmacyId: String(thirdPharmacy),
              })
            ).items[0].sellable,
            false
          );

          assert.equal(
            (
              await inventory({
                ownerId: String(ownerId),
                pharmacyId: String(thirdPharmacy),
              })
            ).total,
            0
          );

          assert.equal((await inventory({ page: 99, perPage: 1 })).page, 3);

          const draftSales = await getAdminProductSalesService(
            String(draftId),
            adminProductSalesQuerySchema.parse({
              dateFrom: '2026-01-01',
              dateTo: '2026-01-31',
            })
          );

          assert.ok(
            draftSales.points.every(
              (point) => point.amount === 0 && point.quantity === 0
            )
          );

          await Product.collection.updateOne(
            { _id: activeId },
            { $set: { status: 'blocked' } }
          );

          assert.equal((await sales()).points[0].amount, 300);

          const blockedInventory = await inventory();

          assert.equal(blockedInventory.total, 3);
          assert.ok(blockedInventory.items.every((row) => !row.sellable));

          assert.deepEqual(
            blockedInventory.filterOptions,
            allInventory.filterOptions
          );

          assert.deepEqual(
            await getAdminProductStatisticsService({
              ownerId: String(ownerId),
            }),
            { total: 1, new: 0, active: 0, blocked: 1 }
          );
        } finally {
          await Product.collection.updateOne(
            { _id: activeId },
            { $set: { status: 'active' } }
          );

          await orders.deleteMany({ _id: { $in: salesOrderIds } });

          await orders.updateOne(
            { _id: orderIds[2] },
            {
              $unset: { pharmacyId: '', userId: '' },
              $set: { items: [{ productId: activeId }] },
            }
          );
        }

        const read = (scope: Record<string, string>) =>
          listAdminProductsService(
            adminProductListQuerySchema.parse({
              productId: String(activeId),
              ...scope,
            })
          );

        const global = (await read({})).items[0];

        assert.ok('scopeInventory' in global);

        assert.deepEqual(global.scopeInventory, {
          pharmaciesCount: 3,
          stockQuantity: 15,
          reservedQuantity: 3,
          availableQuantity: 12,
          price: 200,
        });

        const owner = (await read({ ownerId: String(ownerId) })).items[0];

        assert.ok('scopeInventory' in owner);

        assert.deepEqual(owner.scopeInventory, {
          pharmaciesCount: 2,
          stockQuantity: 9,
          reservedQuantity: 3,
          availableQuantity: 6,
          price: 150,
        });

        // The shared service also returns lightweight search options. Require
        // the global lifecycle fields on this full list row before reading them.
        assert.ok('stockQuantity' in owner);
        assert.ok('eligibleForDeactivation' in owner);
        assert.equal(owner.stockQuantity, 15); // global, even in scoped response
        assert.equal(owner.eligibleForDeactivation, false);

        const single = (
          await read({
            ownerId: String(ownerId),
            pharmacyId: String(secondPharmacy),
          })
        ).items[0];

        assert.ok('scopeInventory' in single);

        assert.deepEqual(single.scopeInventory, {
          pharmaciesCount: 1,
          stockQuantity: 4,
          reservedQuantity: 1,
          availableQuantity: 3,
          price: 200,
        });

        const pharmacyOnly = (
          await read({ pharmacyId: String(secondPharmacy) })
        ).items[0];

        assert.ok('scopeInventory' in pharmacyOnly);
        assert.deepEqual(pharmacyOnly.scopeInventory, single.scopeInventory);

        const incompatible = {
          ownerId: String(ownerId),
          pharmacyId: String(thirdPharmacy),
        };

        const incompatibleQuery = adminProductOptionsQuerySchema.parse({
          ...incompatible,
          productId: String(activeId),
          page: 99,
          perPage: 1,
        });

        // Both owners actually selected this product. An explicit foreign
        // pharmacy must not expand the owner catalog or any of its facets.
        assert.equal((await read(incompatible)).total, 0);

        for (const optionsOnly of [false, true]) {
          assert.deepEqual(
            await listAdminProductsService(incompatibleQuery, optionsOnly),

            { items: [], page: 1, perPage: 1, total: 0, totalPages: 0 }
          );
        }

        assert.deepEqual(
          await listAdminProductCategoryOptions(incompatibleQuery),
          []
        );

        assert.deepEqual(await getAdminProductStatisticsService(incompatible), {
          total: 0,
          new: 0,
          active: 0,
          blocked: 0,
        });

        assert.deepEqual(
          await listAdminProductPharmacyOptions({
            ...incompatibleQuery,
            page: 1,
          }),
          { items: [] }
        );

        assert.deepEqual(
          await getAdminProductStatisticsService({ ownerId: String(ownerId) }),
          { total: 1, new: 0, active: 1, blocked: 0 }
        );

        const category = await ProductCategory.findById(categoryId)
          .select('slug')
          .lean<{ slug: string }>();

        assert.ok(category);

        assert.equal(
          (await read({ categorySlug: category.slug, rating: '0-0.9' })).total,
          1
        );

        assert.equal((await read({ rating: '4-5' })).total, 0);

        assert.equal(
          (await read({ categorySlug: 'unknown_test_category' })).total,
          0
        );
      } finally {
        await selections.deleteOne({
          productId: activeId,
          ownerId: anotherOwner,
        });

        await userCollection.deleteMany({
          _id: { $in: [ownerId, anotherOwner] },
        });

        await offers.deleteMany({
          productId: activeId,
          pharmacyId: { $in: [secondPharmacy, thirdPharmacy] },
        });

        await pharmacyCollection.deleteMany({
          _id: { $in: [pharmacyId, secondPharmacy, thirdPharmacy] },
        });
      }

      const active = await getAdminProductDetailService(String(activeId), true);

      assert.equal(active.stockQuantity, 5);
      assert.equal(active.reservedQuantity, 2);
      assert.equal(active.ownersCount, 1);
      assert.equal(active.pharmaciesCount, 1);
      assert.equal(active.newOrders, 1);
      assert.equal(active.inProgressOrders, 1);
      assert.equal(active.lastSuccessfulOrderAt, soldAt.toISOString());
      assert.equal(active.eligibleForDeactivation, false);

      await offers.updateOne(
        { productId: activeId },
        {
          $set: { totalQuantity: 0, availableQuantity: 0, reservedQuantity: 0 },
        }
      );

      assert.equal(
        (await getAdminProductDetailService(String(activeId), true))
          .eligibleForDeactivation,
        false
      );

      await orders.updateMany(
        { _id: { $in: orderIds.slice(0, 2) } },
        { $set: { status: 'rejected' } }
      );

      const ready = await getAdminProductDetailService(String(activeId), true);

      assert.equal(ready.eligibleForDeactivation, true);
      assert.equal(ready.lastSuccessfulOrderAt, soldAt.toISOString());

      assert.equal(
        (
          await listAdminProductsService(
            adminProductListQuerySchema.parse({
              search,
              eligibleForDeactivation: 'true',
            })
          )
        ).total,
        1
      );

      // Bad legacy balance must fail closed, not appear as a deactivatable zero.
      await offers.updateOne(
        { productId: activeId },
        { $unset: { totalQuantity: 1 } }
      );

      const invalid = await getAdminProductDetailService(
        String(activeId),
        true
      );

      assert.equal(invalid.invalidBalances, 1);
      assert.equal(invalid.eligibleForDeactivation, false);

      await assert.rejects(
        getAdminProductDetailService(String(new Types.ObjectId()), true),
        (error: unknown) => (error as HttpError).status === 404
      );
    } finally {
      await Promise.all([
        offers.deleteMany({ productId: activeId }),
        selections.deleteMany({ productId: activeId }),
        requests.deleteOne({ _id: sourceId }),
        orders.deleteMany({ _id: { $in: orderIds } }),
        Product.deleteMany({ _id: { $in: [draftId, activeId] } }),
      ]);
    }
  }
);
