import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import { AdminAuditLog } from '../../models/audit/adminAuditLog.model';
import { Order } from '../../models/orders/order.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { Product } from '../../models/catalog/product.model';
import { User } from '../../models/accounts/user.model';

import { ProductOffer } from '../../models/inventory/productOffer.model';
import { StockMovement } from '../../models/inventory/stockMovement.model';

import type { HttpError } from '../../types/http/errors';
import { getBusinessCalendarDate } from '../../utils/dates/date-range';

import { getAdminAuditLogService } from '../admin/audit/admin-audit-read.service';
import { getAdminProductSalesService } from '../admin/catalog/admin-product-sales.service';

import {
  getOwnerAuditLogService,
  listOwnerAuditLogsService,
} from '../owners/owner-audit-read.service';

import { getTestProductCategoryId } from '../catalog/__tests__/product-category-test.helper';
import { seedIntegrationPharmacyActors } from '../__tests__/fixtures/pharmacy-integration-actors.helper';

import {
  createOrderManagerCommentService,
  deleteOrderManagerCommentService,
  getOrderManagerCommentsService,
} from './order-comments.service';

import {
  getOrderByIdService,
  getOrdersService,
  getOwnerOrderOptionsService,
} from './order-query.service';

import type { OrderDocument } from './order-shared';
import { getOrderSalesStatisticsService } from './order-sales-statistics.service';
import { checkoutOrderService } from './order-checkout.service';
import { createManagerOrderService } from './order-manager-orders.service';

import {
  updateOrderDetailsService,
  updateOrderStatusService,
} from './order-mutations.service';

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

function getPhoneSuffix(seed: string): string {
  return String(Number.parseInt(seed.slice(-6), 16) % 10_000_000).padStart(
    7,
    '0'
  );
}

//===================================================================

async function expectHttpStatus(
  action: () => Promise<unknown>,
  expectedStatus: number
): Promise<void> {
  await assert.rejects(action, (error: unknown) => {
    assert.equal((error as HttpError).status, expectedStatus);

    return true;
  });
}

//===================================================================

test(
  'order services keep owner/manager membership explicit and block a foreign pharmacy across read and mutation paths',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const medicineCategoryId = await getTestProductCategoryId();

    await Order.syncIndexes();

    const suffix = new Types.ObjectId().toHexString().toUpperCase();
    const ownerA = new Types.ObjectId();
    const managerA = new Types.ObjectId();
    const ownerB = new Types.ObjectId();
    const pharmacyA = new Types.ObjectId();
    const pharmacyB = new Types.ObjectId();
    const productId = new Types.ObjectId();
    const offerId = new Types.ObjectId();
    const clientId = new Types.ObjectId();
    const adminId = new Types.ObjectId();

    await seedIntegrationPharmacyActors([ownerA, ownerB]);

    await User.updateOne(
      { _id: ownerA },
      { $set: { name: 'Tenant Owner Original' } }
    );

    await Promise.all([
      Pharmacy.create({
        _id: pharmacyA,
        ownerId: ownerA,
        managerUserIds: [managerA],
        documents: [],
        name: `Tenant Pharmacy A ${suffix.slice(-6)}`,
        status: 'active',
      }),

      Pharmacy.create({
        _id: pharmacyB,
        ownerId: ownerB,
        managerUserIds: [],
        documents: [],
        name: `Tenant Pharmacy B ${suffix.slice(-6)}`,
        status: 'active',
      }),

      Product.create({
        _id: productId,
        name: `Tenant Product ${suffix.slice(-6)}`,
        article: `TP-${suffix.slice(-10)}`,
        categoryId: medicineCategoryId,
        status: 'active',
        inStock: true,
      }),

      User.create({
        _id: managerA,
        name: 'Tenant Manager Original',
        email: `tenant-manager-${suffix.toLowerCase()}@example.com`,
        password: 'test-password-hash',
        role: 'pharmacy',
        status: 'active',
        phone: `+38093${getPhoneSuffix(suffix)}`,
      }),

      User.create({
        _id: clientId,
        name: 'Tenant Test Client',
        email: `tenant-${suffix.toLowerCase()}@example.com`,
        password: 'test-password-hash',
        role: 'client',
        status: 'active',
        phone: `+38050${getPhoneSuffix(suffix)}`,
        isDefaultPharmacyClient: true,
        defaultClientPharmacyId: pharmacyA,
      }),
    ]);

    await ProductOffer.create({
      _id: offerId,
      productId,
      pharmacyId: pharmacyA,
      price: 100,
      totalQuantity: 5,
      availableQuantity: 5,
      reservedQuantity: 0,
    });

    const ownerActor = { id: ownerA.toString(), role: 'pharmacy' as const };

    const managerActor = {
      id: managerA.toString(),
      role: 'pharmacy' as const,
    };

    const foreignActor = { id: ownerB.toString(), role: 'pharmacy' as const };

    try {
      await User.create({
        _id: adminId,
        role: 'admin',
        status: 'active',
        name: 'Order View Admin',
        email: `tenant-admin-${suffix.toLowerCase()}@example.com`,
        phone: `+38067${getPhoneSuffix(suffix)}`,
        password: 'test-password-hash',
      });

      const created = await createManagerOrderService(ownerActor, {
        clientRequestId: 'de84ad81-5eca-4d66-9952-6f68e8d52178',
        clientId: clientId.toString(),
        items: [{ productOfferId: offerId.toString(), quantity: 1 }],
        paymentMethod: 'cash',
        deliveryMethod: 'pickup',
        comment: '',
      });

      // Temporarily model historical mixed-product and repeated-product lines.
      // Restore the real order before exercising stock and mutation invariants.
      const stored = await Order.findById(
        created.order.id
      ).lean<OrderDocument | null>();

      assert.ok(stored);

      const originalItem = stored.items[0];

      assert.ok(originalItem);

      const otherProductId = new Types.ObjectId();

      const mixedItems = [
        originalItem,
        {
          ...originalItem,
          _id: new Types.ObjectId(),
          quantity: 2,
          unitPrice: 20,
          totalPrice: 40,
        },
        {
          ...originalItem,
          _id: new Types.ObjectId(),
          productId: otherProductId,
          productOfferId: new Types.ObjectId(),
          unitPrice: 50,
          totalPrice: 50,
        },
      ];

      const ownerQuery = {
        scope: 'owner',
        pharmacyId: String(pharmacyA),
        page: 1,
        perPage: 20,
      } as const;

      try {
        for (const status of [
          'new',
          'in_progress',
          'successful',
          'rejected',
        ] as const) {
          await Order.updateOne(
            { _id: stored._id },
            {
              $set: {
                items: mixedItems,
                totalItems: 4,
                totalPrice: 190,
                status,
              },
            }
          );

          const related = await getOrdersService(
            String(ownerA),
            { ...ownerQuery, productId: String(productId), status },
            'pharmacy'
          );

          assert.equal(related.total, 1);

          assert.deepEqual(
            related.items.map(({ id }) => id),
            [created.order.id]
          );

          const lines = related.items[0]!.items.filter(
            (item) => item.productId === String(productId)
          );

          assert.equal(lines.length, 2);

          assert.equal(
            lines.reduce((sum, item) => sum + item.quantity, 0),
            3
          );

          assert.equal(
            lines.reduce((sum, item) => sum + item.totalPrice, 0),
            140
          );

          assert.deepEqual(related.statistics, {
            new: {
              count: status === 'new' ? 1 : 0,
              amount: status === 'new' ? 140 : 0,
            },

            in_progress: {
              count: status === 'in_progress' ? 1 : 0,
              amount: status === 'in_progress' ? 140 : 0,
            },

            successful: {
              count: status === 'successful' ? 1 : 0,
              amount: status === 'successful' ? 140 : 0,
            },

            rejected: {
              count: status === 'rejected' ? 1 : 0,
              amount: status === 'rejected' ? 140 : 0,
            },
          });

          const general = await getOrdersService(
            String(ownerA),
            ownerQuery,
            'pharmacy'
          );

          assert.deepEqual(general.statistics[status], {
            count: 1,
            amount: 190,
          });

          if (status === 'successful') {
            const salesQuery = {
              dateFrom: '2026-12-15',
              dateTo: '2026-12-15',
              groupBy: 'day',
              pharmacyId: String(pharmacyA),
            } as const;

            await Order.updateOne(
              { _id: stored._id },
              { $set: { successfulAt: new Date('2026-12-15T12:00:00Z') } }
            );

            try {
              const slug = originalItem.productSnapshot.categorySlugSnapshot;

              assert.ok(slug);

              const sales = await getOrderSalesStatisticsService(
                String(ownerA),
                { ...salesQuery, scope: 'owner', productId: String(productId) },
                'pharmacy'
              );

              assert.equal(sales.points.length, 1);

              assert.deepEqual(sales.points[0]!.values[slug], {
                quantity: 3,
                amount: 140,
              });

              const allSales = await getOrderSalesStatisticsService(
                String(ownerA),
                { ...salesQuery, scope: 'owner' },
                'pharmacy'
              );

              assert.deepEqual(allSales.points[0]!.values[slug], {
                quantity: 4,
                amount: 190,
              });

              const adminSales = await getAdminProductSalesService(
                String(productId),
                { ...salesQuery, ownerId: String(ownerA) }
              );

              assert.equal(adminSales.points.length, 1);
              assert.equal(adminSales.points[0]!.quantity, 3);
              assert.equal(adminSales.points[0]!.amount, 140);
            } finally {
              await Order.updateOne(
                { _id: stored._id },

                stored.successfulAt
                  ? { $set: { successfulAt: stored.successfulAt } }
                  : { $unset: { successfulAt: 1 } }
              );
            }
          }
        }

        const other = await getOrdersService(
          String(ownerA),
          { ...ownerQuery, productId: String(otherProductId) },
          'pharmacy'
        );

        assert.equal(other.total, 1);
        assert.deepEqual(other.statistics.rejected, { count: 1, amount: 50 });

        const foreign = await getOrdersService(
          String(ownerB),
          {
            ...ownerQuery,
            pharmacyId: String(pharmacyB),
            productId: String(productId),
          },
          'pharmacy'
        );

        assert.equal(foreign.total, 0);
        assert.deepEqual(foreign.items, []);

        assert.deepEqual(foreign.statistics, {
          new: { count: 0, amount: 0 },
          in_progress: { count: 0, amount: 0 },
          successful: { count: 0, amount: 0 },
          rejected: { count: 0, amount: 0 },
        });
      } finally {
        await Order.updateOne(
          { _id: stored._id },
          {
            $set: {
              items: stored.items,
              totalItems: stored.totalItems,
              totalPrice: stored.totalPrice,
              status: stored.status,
            },
          }
        );
      }

      // Simulate historical rows with identical timestamps without touching
      // stock or audit history. Pagination must use the ID as tie-breaker.
      const duplicateId = new Types.ObjectId();
      const secondClientOrderId = new Types.ObjectId();
      const historicalClientId = new Types.ObjectId();

      await Order.collection.insertMany([
        {
          ...stored,
          _id: duplicateId,
          orderNumber: `PAGINATION-${duplicateId}`,
          managerRequestId: undefined,
          managerRequestFingerprint: undefined,
        },
        {
          ...stored,
          _id: secondClientOrderId,
          userId: historicalClientId,

          clientSnapshot: {
            ...stored.clientSnapshot,
            name: 'Historical second client',
            isDefaultPharmacyClient: false,
          },

          orderNumber: `PAGINATION-${secondClientOrderId}`,
          managerRequestId: undefined,
          managerRequestFingerprint: undefined,
        },
      ]);

      try {
        const expectedIds = [
          String(stored._id),
          String(duplicateId),
          String(secondClientOrderId),
        ]
          .sort()
          .reverse();

        for (let page = 1; page <= 3; page++) {
          const result = await getOrdersService(
            ownerActor.id,
            { ...ownerQuery, page, perPage: 1 },
            ownerActor.role
          );

          assert.deepEqual(
            result.items.map(({ id }) => id),
            [expectedIds[page - 1]]
          );

          assert.equal(result.total, 3);
          assert.equal(result.totalPages, 3);
          assert.equal(result.statistics.in_progress.count, 3);

          assert.equal(
            result.statistics.in_progress.amount,
            stored.totalPrice * 3
          );
        }

        const clamped = await getOrdersService(
          ownerActor.id,
          { ...ownerQuery, page: 4, perPage: 1 },
          ownerActor.role
        );

        assert.equal(clamped.page, 3);

        assert.deepEqual(
          clamped.items.map(({ id }) => id),
          [expectedIds[2]]
        );

        const clientOrderIds = [String(stored._id), String(duplicateId)]
          .sort()
          .reverse();

        for (let page = 1; page <= 2; page++) {
          const result = await getOrdersService(
            String(clientId),
            { page, perPage: 1 },
            'client'
          );

          assert.equal(result.total, 2);

          assert.deepEqual(
            result.items.map(({ id }) => id),
            [clientOrderIds[page - 1]]
          );
        }

        const optionQuery = {
          kind: 'client',
          pharmacyId: String(pharmacyA),
          productId: String(productId),
          perPage: 1,
        } as const;

        const optionIds: string[] = [];

        for (let page = 1; page <= 2; page++) {
          const result = await getOwnerOrderOptionsService(ownerActor.id, {
            ...optionQuery,
            page,
          });

          assert.equal(result.totalPages, 2);
          assert.equal(result.items.length, 1);
          optionIds.push(result.items[0]!.id);
        }

        assert.deepEqual(
          optionIds.sort(),
          [String(clientId), String(historicalClientId)].sort()
        );

        const emptyPage = await getOwnerOrderOptionsService(ownerActor.id, {
          ...optionQuery,
          page: 3,
        });

        assert.equal(emptyPage.page, 3);
        assert.equal(emptyPage.totalPages, 2);
        assert.deepEqual(emptyPage.items, []);
      } finally {
        await Order.deleteMany({
          _id: { $in: [duplicateId, secondClientOrderId] },
        });
      }

      // A filtered empty client table keeps the exact days of the selected
      // pharmacy; other pharmacies and other accounts cannot expose them.
      const clientCalendar = await getOrdersService(
        clientId.toString(),
        {
          page: 1,
          perPage: 20,
          pharmacyId: pharmacyA.toString(),
          orderNumber: 'nonexistent-order',
        },
        'client'
      );

      const orderDay = getBusinessCalendarDate(
        new Date(created.order.createdAt)
      );

      assert.equal(clientCalendar.total, 0);
      assert.deepEqual(clientCalendar.availableOrderDates, [orderDay]);
      assert.equal(clientCalendar.earliestCreatedAt, orderDay);

      for (const [accountId, selectedPharmacy] of [
        [clientId, pharmacyB],
        [new Types.ObjectId(), pharmacyA],
      ]) {
        const emptyCalendar = await getOrdersService(
          accountId.toString(),
          {
            page: 1,
            perPage: 20,
            pharmacyId: selectedPharmacy.toString(),
          },
          'client'
        );

        assert.deepEqual(emptyCalendar.availableOrderDates, []);
        assert.equal(emptyCalendar.earliestCreatedAt, null);
      }

      // The Owner can read the order; a legacy Manager is not granted read_orders.
      const ownerRead = await getOrderByIdService(
        ownerA.toString(),
        created.order.id,
        'pharmacy'
      );

      assert.equal(ownerRead.order.id, created.order.id);

      await expectHttpStatus(
        () =>
          getOrderByIdService(
            managerA.toString(),
            created.order.id,
            'pharmacy'
          ),
        403
      );

      await expectHttpStatus(
        () =>
          getOrderManagerCommentsService(managerActor, created.order.id, {
            page: 1,
            perPage: 10,
          }),
        403
      );

      await expectHttpStatus(
        () =>
          createOrderManagerCommentService(managerActor, created.order.id, {
            text: 'Manager cannot create order comments',
            clientRequestId: '1fb1ade4-94ef-49f7-bffc-17c035215346',
          }),
        403
      );

      await expectHttpStatus(
        () =>
          getOrderByIdService(ownerB.toString(), created.order.id, 'pharmacy'),
        404
      );

      await expectHttpStatus(
        () =>
          updateOrderDetailsService(foreignActor, created.order.id, {
            paymentMethod: 'cash',
          }),
        403
      );

      await expectHttpStatus(
        () =>
          updateOrderStatusService(foreignActor, created.order.id, {
            status: 'successful',
          }),
        403
      );

      await expectHttpStatus(
        () =>
          getOrderManagerCommentsService(foreignActor, created.order.id, {
            page: 1,
            perPage: 10,
          }),
        403
      );

      await expectHttpStatus(
        () =>
          createOrderManagerCommentService(foreignActor, created.order.id, {
            text: 'Foreign comment attempt',
            clientRequestId: '23bfe97c-0fbe-4747-aee9-1f7658301316',
          }),
        403
      );

      await expectHttpStatus(
        () =>
          deleteOrderManagerCommentService(
            foreignActor,
            created.order.id,
            new Types.ObjectId().toString()
          ),
        403
      );

      assert.equal(created.order.status, 'in_progress');

      const commentRequestId = '047f6380-56b4-4b49-b9ce-6b687559dd0b';

      const firstComment = await createOrderManagerCommentService(
        ownerActor,
        created.order.id,
        {
          text: 'Owner idempotent comment',
          clientRequestId: commentRequestId,
        }
      );

      // Exercise the actual order services against an existing editable order.
      // The same role is used for Platform Owner and restricted Admin accounts.
      const adminActor = { id: adminId.toString(), role: 'admin' as const };
      const orderId = created.order.id;
      const beforeOrder = await Order.findById(orderId).lean();
      const beforeOffer = await ProductOffer.findById(offerId).lean();

      const beforeOrderCount = await Order.countDocuments({
        pharmacyId: pharmacyA,
      });

      const beforeMovements = await StockMovement.countDocuments({
        productOfferId: offerId,
      });

      const beforeAuditCount = await AdminAuditLog.countDocuments({
        entityType: 'order',
        pharmacyId: String(pharmacyA),
      });

      assert.ok(beforeOrder);
      assert.ok(beforeOffer);

      for (const operation of [
        () =>
          checkoutOrderService(adminActor, {
            pharmacyId: pharmacyA.toString(),
            expectedCartRevision: 0,
            groupFingerprint: 'test',
            paymentMethod: 'cash',
            deliveryMethod: 'pickup',
          }),

        () =>
          createManagerOrderService(adminActor, {
            clientRequestId: 'de84ad81-5eca-4d66-9952-6f68e8d52178',
            clientId: clientId.toString(),
            items: [{ productOfferId: offerId.toString(), quantity: 1 }],
            paymentMethod: 'cash',
            deliveryMethod: 'pickup',
            comment: '',
          }),

        () =>
          updateOrderDetailsService(adminActor, orderId, {
            items: [{ productOfferId: offerId.toString(), quantity: 2 }],
            managerComment: 'Forbidden private edit',
          }),

        () =>
          updateOrderStatusService(adminActor, orderId, {
            status: 'successful',
          }),

        () =>
          updateOrderStatusService(adminActor, orderId, {
            status: 'rejected',
            rejectionReason: 'Forbidden cancellation attempt',
          }),
        () =>
          getOrderManagerCommentsService(adminActor, orderId, {
            page: 1,
            perPage: 10,
          }),

        () =>
          createOrderManagerCommentService(adminActor, orderId, {
            text: 'Forbidden comment',
            clientRequestId: commentRequestId,
          }),

        () =>
          deleteOrderManagerCommentService(
            adminActor,
            orderId,
            firstComment.comment.id
          ),

        () =>
          getOrdersService(adminActor.id, { page: 1, perPage: 20 }, 'admin'),

        () => getOrderByIdService(adminActor.id, orderId, 'admin'),

        () =>
          getOwnerOrderOptionsService(adminActor.id, {
            kind: 'order',
            page: 1,
            perPage: 20,
          }),
      ]) {
        await expectHttpStatus(operation, 403);
      }

      assert.deepEqual(await Order.findById(orderId).lean(), beforeOrder);

      assert.deepEqual(
        await ProductOffer.findById(offerId).lean(),
        beforeOffer
      );

      assert.equal(
        await Order.countDocuments({ pharmacyId: pharmacyA }),
        beforeOrderCount
      );

      assert.equal(
        await StockMovement.countDocuments({ productOfferId: offerId }),
        beforeMovements
      );

      assert.equal(
        await AdminAuditLog.countDocuments({
          entityType: 'order',
          pharmacyId: String(pharmacyA),
        }),
        beforeAuditCount
      );

      const retriedComment = await createOrderManagerCommentService(
        ownerActor,
        created.order.id,

        {
          text: 'Owner idempotent comment',
          clientRequestId: commentRequestId,
        }
      );

      assert.equal(retriedComment.comment.id, firstComment.comment.id);

      let persistedComments = await getOrderManagerCommentsService(
        ownerActor,
        created.order.id,
        { page: 1, perPage: 10 }
      );

      assert.equal(persistedComments.total, 1);

      // Model the legacy single-note field alongside the current private
      // comments array. Both remain readable to the owner, never to the client.
      await Order.updateOne(
        { _id: orderId },
        {
          $set: {
            managerComment: 'Legacy private note',
            comment: 'Public customer note',
          },
        }
      );

      try {
        const clientActor = { id: String(clientId), role: 'client' as const };

        const clientDetail = await getOrderByIdService(
          clientActor.id,
          orderId,
          clientActor.role
        );

        const clientQuery = {
          page: 1,
          perPage: 20,
          orderId,
        } as const;

        const clientList = await getOrdersService(
          clientActor.id,
          clientQuery,
          clientActor.role
        );

        assert.deepEqual(
          clientList.items.map(({ id }) => id),
          [orderId]
        );

        assert.equal(clientList.total, 1);

        for (const order of [clientDetail.order, clientList.items[0]!]) {
          assert.equal(order.comment, 'Public customer note');
          assert.equal('managerComment' in order, false);
          assert.equal('managerComments' in order, false);
          assert.equal(order.managerCommentsCount, 0);
        }

        const ownerDetail = await getOrderByIdService(
          ownerActor.id,
          orderId,
          ownerActor.role
        );

        assert.equal(ownerDetail.order.managerComment, 'Legacy private note');
        assert.equal(ownerDetail.order.managerCommentsCount, 2);

        assert.deepEqual(
          ownerDetail.order.managerComments?.map(({ text }) => text).sort(),
          ['Legacy private note', 'Owner idempotent comment']
        );

        for (const comment of [
          'Legacy private note',
          'Owner idempotent comment',
        ]) {
          const hidden = await getOrdersService(
            clientActor.id,
            { ...clientQuery, comment },
            clientActor.role
          );

          assert.deepEqual(hidden.items, []);
          assert.equal(hidden.total, 0);
          assert.equal(hidden.totalPages, 0);

          for (const statistics of Object.values(hidden.statistics)) {
            assert.deepEqual(statistics, { count: 0, amount: 0 });
          }

          const visible = await getOrdersService(
            ownerActor.id,
            { ...ownerQuery, orderId, comment },
            ownerActor.role
          );

          assert.deepEqual(
            visible.items.map(({ id }) => id),
            [orderId]
          );

          assert.equal(visible.total, 1);
          assert.equal(visible.statistics.in_progress.count, 1);
          assert.equal(visible.items[0]?.managerCommentsCount, 2);
        }

        const publicSearch = await getOrdersService(
          clientActor.id,
          { ...clientQuery, comment: 'Public customer note' },
          clientActor.role
        );

        assert.deepEqual(
          publicSearch.items.map(({ id }) => id),
          [orderId]
        );

        assert.equal(publicSearch.statistics.in_progress.count, 1);

        await expectHttpStatus(
          () =>
            getOrderManagerCommentsService(clientActor, orderId, {
              page: 1,
              perPage: 10,
            }),
          403
        );
      } finally {
        // Keep later audit, deletion and idempotency assertions unchanged.
        await Order.updateOne(
          { _id: orderId },
          {
            $unset: { managerComment: '' },
            $set: { comment: stored.comment ?? '' },
          }
        );
      }

      assert.equal(
        persistedComments.items[0]?.author.displayName,
        'Tenant Owner Original'
      );

      await User.updateOne(
        { _id: ownerA },
        { $set: { name: 'Tenant Owner Renamed' } }
      );

      persistedComments = await getOrderManagerCommentsService(
        ownerActor,
        created.order.id,
        { page: 1, perPage: 10 }
      );

      assert.equal(
        persistedComments.items[0]?.author.displayName,
        'Tenant Owner Original'
      );

      await expectHttpStatus(
        () =>
          createOrderManagerCommentService(ownerActor, created.order.id, {
            text: 'Different comment content',
            clientRequestId: commentRequestId,
          }),
        409
      );

      await expectHttpStatus(
        () =>
          createManagerOrderService(foreignActor, {
            clientRequestId: '189255d5-b4ef-454e-97dd-5ab26a11aed1',
            clientId: clientId.toString(),
            items: [{ productOfferId: offerId.toString(), quantity: 1 }],
            paymentMethod: 'cash',
            deliveryMethod: 'pickup',
            comment: '',
          }),
        400
      );

      const createdAudits = await AdminAuditLog.find({
        action: 'order.comment.created',
        entityId: created.order.id,
        'after.commentId': firstComment.comment.id,
      }).lean();

      assert.equal(createdAudits.length, 1);

      const firstAudit = createdAudits[0]!;

      const creation = await getOwnerAuditLogService(
        String(ownerA),
        String(firstAudit._id),
        { orderId: created.order.id }
      );

      assert.equal(creation.after.authorName, 'Tenant Owner Original');
      assert.equal(creation.after.createdBy, String(ownerA));
      assert.equal(creation.after.createdAt, firstComment.comment.createdAt);
      assert.equal(creation.after.text, 'Owner idempotent comment');

      assert.deepEqual(creation.changedFields, [
        'authorName',
        'createdAt',
        'createdBy',
        'ownerUserId',
        'orderId',
        'text',
      ]);

      for (const scope of [undefined, { orderId: created.order.id }]) {
        await expectHttpStatus(
          () => getAdminAuditLogService(String(firstAudit._id), scope),
          404
        );
      }

      await expectHttpStatus(
        () =>
          getOwnerAuditLogService(String(ownerB), String(firstAudit._id), {}),
        404
      );

      const second = await createOrderManagerCommentService(
        ownerActor,
        created.order.id,
        {
          text: 'Private deletion snapshot',
          clientRequestId: '0819324c-51ce-4e3c-9d82-5ffebed034a1',
        }
      );

      await deleteOrderManagerCommentService(
        ownerActor,
        created.order.id,
        second.comment.id
      );

      const deletionLog = await AdminAuditLog.findOne({
        action: 'order.comment.deleted',
        entityId: created.order.id,
        'before.commentId': second.comment.id,
      }).lean();

      assert.ok(deletionLog);

      const deletion = await getOwnerAuditLogService(
        String(ownerA),
        String(deletionLog._id),
        { orderId: created.order.id }
      );

      assert.equal(deletion.before.authorName, 'Tenant Owner Renamed');
      assert.equal(deletion.before.text, 'Private deletion snapshot');
      assert.deepEqual(deletion.after, {});

      for (const scope of [undefined, { orderId: created.order.id }]) {
        await expectHttpStatus(
          () => getAdminAuditLogService(String(deletionLog._id), scope),
          404
        );
      }

      const historyQuery = {
        orderId: created.order.id,
        page: 1,
        perPage: 20,
      } as const;

      for (const [action, auditId] of [
        ['order.comment.created', String(firstAudit._id)],
        ['order.comment.deleted', String(deletionLog._id)],
      ] as const) {
        const history = await listOwnerAuditLogsService(String(ownerA), {
          ...historyQuery,
          action,
        });

        assert.ok(history.items.some((item) => item.id === auditId));
        assert.ok(history.availableActions.includes(action));
      }

      // Preserve the existing capability boundary: a legacy manager has no
      // read_orders grant, and another owner cannot read this order history.
      for (const actor of [managerA, ownerB]) {
        await expectHttpStatus(
          () => listOwnerAuditLogsService(String(actor), historyQuery),
          403
        );
      }

      await expectHttpStatus(
        () =>
          getOwnerAuditLogService(String(ownerB), String(deletionLog._id), {}),
        404
      );

      // The immutable author snapshot survives deleting the account.
      await User.deleteOne({ _id: ownerA });

      const storedOrder = await Order.findById(created.order.id)
        .select('managerComments')
        .lean<{ managerComments?: { authorDisplayName: string }[] } | null>();

      assert.equal(
        storedOrder?.managerComments?.[0]?.authorDisplayName,
        'Tenant Owner Original'
      );
    } finally {
      await Promise.all([
        AdminAuditLog.deleteMany({
          entityType: 'order',
          pharmacyId: { $in: [String(pharmacyA), String(pharmacyB)] },
        }),

        Order.deleteMany({ pharmacyId: { $in: [pharmacyA, pharmacyB] } }),
        ProductOffer.deleteOne({ _id: offerId }),
        Product.deleteOne({ _id: productId }),
        Pharmacy.deleteMany({ _id: { $in: [pharmacyA, pharmacyB] } }),
        StockMovement.deleteMany({ productOfferId: offerId }),

        User.deleteMany({
          _id: { $in: [ownerA, ownerB, clientId, managerA, adminId] },
        }),
      ]);

      await mongoose.disconnect();
    }
  }
);
