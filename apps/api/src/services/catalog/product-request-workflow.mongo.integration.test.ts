import sharp from 'sharp';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import mongoose, { Types } from 'mongoose';

import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { PharmacyNote } from '../../models/pharmacies/pharmacyNote.model';

import { Product } from '../../models/catalog/product.model';
import { ProductCategory } from '../../models/catalog/productCategory.model';
import { ProductRequest } from '../../models/catalog/productRequest.model';
import { ProductDocumentFile } from '../../models/catalog/productDocumentFile.model';
import { OwnerProductSelection } from '../../models/catalog/ownerProductSelection.model';

import { AdminAuditLog } from '../../models/audit/adminAuditLog.model';
import { Order } from '../../models/orders/order.model';
import { ProductOffer } from '../../models/inventory/productOffer.model';
import { User } from '../../models/accounts/user.model';
import { ProductRequestAdminComment } from '../../models/admin/comments/productRequestAdminComment.model';

import {
  adminProductListQuerySchema,
  adminProductOptionsQuerySchema,
} from '../../schemas/catalog/admin-product-read.schema';

import {
  adminProductCreateSchema,
  adminProductUpdateSchema,
  adminProductStatusSchema,
} from '../../schemas/catalog/admin-product-mutation.schema';

import type { HttpError } from '../../types/http/errors';

import {
  createProductRequestAdminCommentService,
  listProductRequestAdminCommentsService,
  deleteProductRequestAdminCommentService,
} from '../admin/catalog/product-request-admin-comment.service';

import {
  listAdminProductsService,
  getAdminProductDetailService,
} from '../admin/catalog/admin-product-read.service';

import {
  createAdminProduct,
  updateAdminProduct,
  deleteAdminProduct,
  downloadAdminProductPhoto,
} from '../admin/catalog/admin-product-mutation.service';

import { changeAdminProductStatus } from '../admin/catalog/admin-product-status.service';

import {
  setPharmacyOfferStock,
  reserveOfferStock,
} from '../inventory/stock.service';

import {
  uploadAdminProductDocument,
  downloadAdminProductDocument,
} from '../admin/catalog/admin-product-documents';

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
  removePrivateProductPhoto,
} from '../media/managed-photo.service';

import {
  publishProductPhoto,
  reserveProductPhoto,
  removeUnreferencedProductPhoto,
  reconcilePrivateProductPhotos,
} from '../media/product-photo-lifecycle';

import { seedIntegrationPharmacyActors } from '../__tests__/fixtures/pharmacy-integration-actors.helper';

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

import { moderateProductRequestByAdminService } from './product-request-moderation.service';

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
            .select('name icon')
            .lean();

          assert.ok(category);
          assert.equal(creationDetails.after.categoryName, category.name);
          assert.equal(creationDetails.after.categoryIcon, category.icon);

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
        'approval creates and links a canonical catalog product',
        async () => {
          const article = `REQ-APPROVE-${suffix.slice(-10)}`;

          const request = await ProductRequest.create({
            pharmacyId: pharmacyA,
            name: 'Approved request product',
            article,
            categoryMode: 'catalog',
            categoryId: medicineCategoryId,
            status: 'on_moderation',
            fullDescription: 'Approved product description.',
            brand: 'Workflow Brand',
            series: 'Workflow Series',
            manufacturer: 'Workflow Manufacturer',
            releaseForm: 'Tablets',
            activeIngredients: 'Ingredient A',
            activeIngredientCount: 'Ingredient A: 10 mg',
          });

          requestIds.push(request._id as Types.ObjectId);

          const result = await moderateProductRequestByAdminService(
            String(request._id),
            { status: 'approved' },
            adminUserId.toString()
          );

          assert.equal(result.request.status, 'approved');
          assert.ok(result.request.productId);

          const adminActor = await User.findById(adminUserId)
            .select('name')
            .lean();

          assert.ok(adminActor?.name);

          assert.equal(
            (
              await getAdminProductRequestByIdService(String(request._id))
            ).request.history?.at(-1)?.actorName,
            adminActor.name
          );

          assert.equal(
            result.request.history?.at(-1)?.actorName,
            adminActor.name
          );

          assert.equal(
            (
              await getProductRequestByIdService(
                ownerA.toString(),
                String(request._id)
              )
            ).request.history?.at(-1)?.actorName,
            adminActor.name
          );

          await assert.rejects(() =>
            getProductRequestByIdService(ownerB.toString(), String(request._id))
          );

          const product = await Product.findById(result.request.productId)
            .select(
              '_id article brand series manufacturer releaseForm activeIngredients activeIngredientCount'
            )
            .lean<{
              _id: Types.ObjectId;
              article: string;
              brand?: string;
              series?: string;
              manufacturer?: string;
              releaseForm?: string;
              activeIngredients?: string;
              activeIngredientCount?: string;
            } | null>();

          assert.ok(product);
          assert.equal(product.article, article);
          assert.equal(product.brand, 'Workflow Brand');
          assert.equal(product.series, 'Workflow Series');
          assert.equal(product.manufacturer, 'Workflow Manufacturer');
          assert.equal(product.releaseForm, 'Tablets');
          assert.equal(product.activeIngredients, 'Ingredient A');
          assert.equal(product.activeIngredientCount, 'Ingredient A: 10 mg');
          productIds.push(product._id);

          const persistedRequest = await ProductRequest.findById(request._id)
            .select('status productId')
            .lean<{
              status: string;
              productId?: Types.ObjectId;
            } | null>();

          assert.equal(persistedRequest?.status, 'approved');

          assert.equal(
            String(persistedRequest?.productId),
            String(product._id)
          );
        }
      );

      await context.test(
        'custom category metadata survives approval while the request gains a canonical category relation',
        async () => {
          const article = `REQ-CUSTOM-${suffix.slice(-10)}`;

          const request = await ProductRequest.create({
            pharmacyId: pharmacyA,
            name: 'Custom category request product',
            article,
            categoryMode: 'custom',
            customCategory: 'Herbal wellness blends',
            status: 'on_moderation',

            fullDescription:
              'Custom metadata must remain historical request data.',
          });

          requestIds.push(request._id as Types.ObjectId);

          const result = await moderateProductRequestByAdminService(
            String(request._id),
            {
              status: 'approved',
              categoryId: medicineCategoryId.toString(),
            },
            adminUserId.toString()
          );

          assert.equal(result.request.categoryMode, 'custom');
          assert.equal(result.request.customCategory, 'Herbal wellness blends');

          const category = await ProductCategory.findById(medicineCategoryId)
            .select('name slug color icon')
            .lean<{
              name: string;
              slug: string;
              color: string;
              icon: string;
            } | null>();

          assert.ok(category);

          assert.deepEqual(result.request.category, {
            id: medicineCategoryId.toString(),
            name: category.name,
            slug: category.slug,
            color: category.color,
            icon: category.icon,
          });

          assert.ok(result.request.productId);

          const product = await Product.findById(result.request.productId)
            .select('_id categoryId')
            .lean<{
              _id: Types.ObjectId;
              categoryId: Types.ObjectId;
            } | null>();

          assert.ok(product);

          assert.equal(
            String(product.categoryId),
            medicineCategoryId.toString()
          );

          productIds.push(product._id);

          const persistedRequest = await ProductRequest.findById(request._id)
            .select('categoryMode categoryId customCategory productId')

            .lean<{
              categoryMode: string;
              categoryId?: Types.ObjectId;
              customCategory?: string;
              productId?: Types.ObjectId;
            } | null>();

          assert.equal(persistedRequest?.categoryMode, 'custom');

          assert.equal(
            String(persistedRequest?.categoryId),
            medicineCategoryId.toString()
          );

          assert.equal(
            persistedRequest?.customCategory,
            'Herbal wellness blends'
          );

          assert.equal(
            String(persistedRequest?.productId),
            String(product._id)
          );
        }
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
            assert.equal(product.article, undefined);
            assert.equal(product.imageUrl, undefined);
            mediaId = product.productImage?.mediaId;
            assert.ok(mediaId);
            assert.equal(await readManagedPhoto(mediaId, 'large'), null);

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
                form: { name: 'Renamed draft' },
                expectedRevision: revision,
              }),
              actor
            );

            await assert.rejects(
              updateAdminProduct(
                productId,
                adminProductUpdateSchema.parse({
                  form: { name: 'Stale edit' },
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
                noteForAdmin: 'Edited note',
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
                '+productImage +noteForAdmin'
              );

              assert.ok(first?.productImage?.mediaId);

              const firstId = first.productImage.mediaId;

              ids.push(firstId);
              publishedIds.push(firstId);
              assert.equal(first.status, status);
              assert.equal(first.name, product.name);
              assert.equal(first.description, product.description);
              assert.equal(first.price, 19);
              assert.equal(first.rating, 4);
              assert.equal(first.noteForAdmin, 'Edited note');
              assert.equal(first.imageUrl, `/api/media/${firstId}/large`);
              assert.ok(await readManagedPhoto(firstId, 'thumb'));
              assert.ok(await downloadAdminProductPhoto(id, 'large'));

              await assert.rejects(
                updateAdminProduct(
                  id,
                  edit(revision, { productImage: image }),
                  actor
                ),

                (error: unknown) => (error as HttpError).status === 409
              );

              assert.ok(await readManagedPhoto(firstId, 'large'));

              assert.equal(
                (await Product.findById(id))?.imageUrl,
                first.imageUrl
              );

              await updateAdminProduct(
                id,
                edit(first.updatedAt.toISOString(), { productImage: image }),
                actor
              );

              const second = await Product.findById(id).select('+productImage');

              assert.ok(second?.productImage?.mediaId);

              const secondId = second.productImage.mediaId;

              ids.push(secondId);
              publishedIds.push(secondId);
              assert.notEqual(firstId, secondId);
              assert.ok(await readManagedPhoto(firstId, 'large'));
              assert.ok(await readManagedPhoto(secondId, 'large'));

              assert.equal(
                await removeUnreferencedProductPhoto(firstId),
                false
              );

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

            const deactivate = adminProductStatusSchema.parse({
              action: 'deactivate',
              expectedRevision: active.updatedAt,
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

            const reactivated = await changeAdminProductStatus(
              id,

              adminProductStatusSchema.parse({
                action: 'reactivate',
                expectedRevision: blocked.updatedAt.toISOString(),
              }),

              actor
            );

            assert.equal(reactivated.status, 'active');
            assert.equal((await ProductOffer.findById(offerId))?.price, 19);

            assert.equal(
              (await ProductOffer.findById(offerId))?.totalQuantity,
              0
            );

            const restored = await ProductOffer.findOne({
              productId: id,
              pharmacyId: pharmacyB,
            });

            assert.ok(restored);
            assert.equal(restored.totalQuantity, 0);
            assert.equal(restored.reservedQuantity, 0);
            assert.ok(restored.createdAt);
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
        'concurrent moderation cannot commit two terminal outcomes',
        async () => {
          const article = `REQ-MODERATE-${suffix.slice(-10)}`;

          const request = await ProductRequest.create({
            pharmacyId: pharmacyA,
            name: 'Concurrent moderation request',
            article,
            categoryMode: 'catalog',
            categoryId: medicineCategoryId,
            status: 'on_moderation',
          });

          requestIds.push(request._id as Types.ObjectId);

          const results = await Promise.allSettled([
            moderateProductRequestByAdminService(
              String(request._id),
              { status: 'approved' },
              adminUserId.toString()
            ),

            moderateProductRequestByAdminService(
              String(request._id),
              { status: 'rejected', reason: 'Concurrent rejection.' },
              adminUserId.toString()
            ),
          ]);

          assert.equal(
            results.filter((result) => result.status === 'fulfilled').length,
            1
          );

          assert.equal(
            results.filter((result) => result.status === 'rejected').length,
            1
          );

          const persistedRequest = await ProductRequest.findById(request._id)
            .select('status productId')
            .lean<{ status: string; productId?: Types.ObjectId } | null>();

          assert.ok(persistedRequest);

          assert.ok(
            persistedRequest.status === 'approved' ||
              persistedRequest.status === 'rejected'
          );

          if (persistedRequest.productId) {
            productIds.push(persistedRequest.productId);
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
  'Product partial unique indexes allow multiple name-only drafts but reject duplicate article/source',
  { skip: shouldSkip },
  async (context) => {
    context.after(() => mongoose.disconnect());

    await mongoose.connect(getTestMongoUri());
    await Product.init();

    const indexes = await Product.collection.indexes();

    assert.ok(
      !indexes.some((index: { name?: string }) => index.name === 'article_1'),
      'Apply the reviewed Product draft index migration on the test database first.'
    );

    const ids = Array.from({ length: 4 }, () => new Types.ObjectId());
    const sourceRequestId = new Types.ObjectId();
    const article = `DRAFT-${ids[0].toHexString().toUpperCase()}`;

    try {
      await Product.create({ _id: ids[0], name: 'Draft one', status: 'new' });
      await Product.create({ _id: ids[1], name: 'Draft two', status: 'new' });

      assert.equal(
        await Product.countDocuments({
          _id: { $in: ids.slice(0, 2) },
          article: { $exists: false },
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
      await Product.create({
        _id: draftId,
        name: `${search} Draft`,
        status: 'new',
        sourceRequestId: sourceId,
        noteForAdmin: 'Internal only',
      });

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
        createdAt: new Date(),
      });

      await selections.insertOne({ productId: activeId, ownerId });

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
