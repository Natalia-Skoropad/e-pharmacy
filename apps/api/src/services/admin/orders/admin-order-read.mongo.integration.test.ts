import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import { app } from '../../../app';
import { env } from '../../../config/env';

import { ADMIN_PERMISSIONS } from '../../../constants/admin/access/admin-permissions';

import { User } from '../../../models/accounts/user.model';
import { Session } from '../../../models/accounts/session.model';

import { Product } from '../../../models/catalog/product.model';
import { OwnerProductSelection } from '../../../models/catalog/ownerProductSelection.model';

import { AdminAuditLog } from '../../../models/audit/adminAuditLog.model';
import { AdminAccess } from '../../../models/admin/access/adminAccess.model';
import { Order } from '../../../models/orders/order.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';
import type { UserRole } from '../../../types/accounts/user';

import type {
  AdminAuditActorsResponseDto,
  AdminAuditListResponseDto,
} from '../../../types/admin/audit/admin-audit';

import type {
  OrderResponseDto,
  OrdersResponseDto,
  OrderStatus,
} from '../../../types/orders/order';

import { signToken } from '../../../utils/auth/jwt';
import { getBusinessCalendarDate } from '../../../utils/dates/date-range';

import {
  buildAdminOrderListMatches,
  buildAdminOrderRowsPipeline,
  buildAdminOrderStatisticsPipeline,
  buildAdminOrderDatesPipeline,
} from './admin-order-list-query';

import {
  buildAdminOrderOptionCandidates,
  buildAdminOrderOptionPage,
} from './admin-order-options-query';

import { resolveAdminOrderListScope } from './admin-order-scope';
import { listAdminOrdersService } from './admin-order-list.service';
import { getAdminOrderDetailService } from './admin-order-detail.service';
import { listAdminOrderOptionsService } from './admin-order-options.service';

//===============================================================

// The production URI is never used. Raw fixture inserts intentionally cover
// persisted historical snapshots, deleted references and duplicate item lines.
const mongoUri = process.env.E_PHARMACY_TEST_MONGODB_URI;

//===============================================================

const id = () => new Types.ObjectId();
const str = (value: Types.ObjectId) => value.toHexString();

//===============================================================

function summarizeExplain(value: unknown): unknown[] {
  const result: unknown[] = [];

  function visit(node: unknown) {
    if (!node || typeof node !== 'object') return;

    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }

    const record = node as Record<string, unknown>;

    // Only numeric metrics and plan/index names, never query values or fixtures.
    const summary: Record<string, string | number> = {};

    for (const key of [
      'stage',
      'indexName',
      'nReturned',
      'totalDocsExamined',
      'totalKeysExamined',
      'executionTimeMillis',
      'executionTimeMillisEstimate',
    ]) {
      const field = record[key];

      if (typeof field === 'string' || typeof field === 'number')
        summary[key] = field;
    }

    if (Object.keys(summary).length) result.push(summary);

    Object.values(record).forEach(visit);
  }

  visit(value);

  return result;
}

//===============================================================

test(
  'Stage 17.4.3: Admin Orders real MongoDB scopes, options, HTTP authorization and explain',
  { skip: !mongoUri },
  async (t) => {
    await mongoose.connect(mongoUri!, {
      autoIndex: false,
      autoCreate: false,
      serverSelectionTimeoutMS: 10000,
    });

    const a = id(),
      b = id(),
      pager = id(),
      emptyOwner = id();

    const a1 = id(),
      a2 = id(),
      a3 = id(),
      b1 = id(),
      pPage = id(),
      deletedPharmacy = id();

    const c1 = id(),
      c2 = id(),
      walk = id(),
      emptyWalk = id(),
      emptyClient = id(),
      pagingClient = id(),
      deletedClient = id();

    const product = id(),
      otherProduct = id(),
      pagingProduct = id();

    const admin = id(),
      limited = id(),
      denied = id(),
      auditOnly = id(),
      orderAuditor = id();

    const o1 = id(),
      o2 = id(),
      o3 = id(),
      o4 = id(),
      o5 = id(),
      o6 = id();

    const pagingOrders = Array.from({ length: 21 }, () => id());
    const fixtureKey = str(o1);
    const auditIds = [id(), id(), id(), id(), id()];
    const privateAuthor = id();

    const userIds = [
      a,
      b,
      pager,
      emptyOwner,
      c1,
      c2,
      walk,
      emptyWalk,
      emptyClient,
      pagingClient,
      admin,
      limited,
      denied,
      auditOnly,
      orderAuditor,
    ];

    const pharmacyIds = [a1, a2, a3, b1, pPage];
    const productIds = [product, otherProduct, pagingProduct];
    const orderIds = [o1, o2, o3, o4, o5, o6, ...pagingOrders];
    const adminIds = [admin, limited, denied, auditOnly, orderAuditor];

    const sessionIds = new Map(
      [...adminIds, b, c2].map((user) => [str(user), id()])
    );

    const now = new Date();

    const full: AdminAuthorization = {
      userId: str(admin),
      status: 'active',
      isPlatformOwner: true,
      permissions: [],
    };

    const restricted: AdminAuthorization = {
      userId: str(limited),
      status: 'active',
      isPlatformOwner: false,
      permissions: [ADMIN_PERMISSIONS.orders.view],
    };

    const ownerScope = { scope: 'owner', scopeId: str(a) };
    const productScope = { scope: 'product', scopeId: str(product) };
    const common = { scope: 'global' };
    const snapshotName = 'Historical pharmacy';
    const clientSecret = `private-contact-${fixtureKey}@example.com`;
    const managerSecret = `manager-only-${fixtureKey}`;

    const privateComment = {
      _id: id(),
      text: `private-current-note-${fixtureKey}`,
      createdAt: now,
      createdBy: a,
      authorDisplayName: `private-author-${fixtureKey}`,
    };

    const publicComment = `client-note-[.*]-${fixtureKey}`;

    const user = (
      userId: Types.ObjectId,
      role: UserRole,
      name: string,
      data = {}
    ) => ({
      _id: userId,
      role,
      name,
      status: 'active',
      email: `audit-${str(userId)}@example.com`,

      // Random suffix for unique phone index, no actual contact or credentials.
      phone: `+${BigInt('0x' + str(userId))
        .toString()
        .slice(-15)}`,

      password: 'integration-fixture-only',
      createdAt: now,
      updatedAt: now,

      ...data,
    });

    const pharmacy = (
      _id: Types.ObjectId,
      ownerId: Types.ObjectId,
      name: string,
      status = 'active'
    ) => ({
      _id,
      ownerId,
      name,
      status,
      createdAt: now,
      updatedAt: now,
    });

    const item = (
      productId: Types.ObjectId,
      quantity: number,
      unitPrice: number,
      metrics?: { rating: number; reviewsCount: number }
    ) => ({
      productId,

      productSnapshot: {
        name: 'Historical product',
        article: 'OLD-ARTICLE',
        categoryNameSnapshot: 'Historical category',
        categorySlugSnapshot: 'historical-category',
        ...metrics,
      },

      quantity,
      unitPrice,
      totalPrice: quantity * unitPrice,
    });

    const order = (
      _id: Types.ObjectId,
      pharmacyId: Types.ObjectId,
      userId: Types.ObjectId,
      status: OrderStatus,
      createdAt: string,
      items: ReturnType<typeof item>[],
      data = {}
    ) => ({
      _id,
      pharmacyId,
      userId,
      status,
      orderNumber: `AUDIT-${str(_id)}`,
      createdAt: new Date(createdAt),
      updatedAt: new Date(createdAt),
      items,
      totalItems: items.reduce((sum, entry) => sum + entry.quantity, 0),
      totalPrice: items.reduce((sum, entry) => sum + entry.totalPrice, 0),
      paymentMethod: 'cash',
      delivery: { method: 'pickup' },
      createdByType: 'manager',
      currency: '₴',

      clientSnapshot: {
        name: 'Historical client',
        isDefaultPharmacyClient: false,
        email: clientSecret,
      },

      pharmacySnapshot: {
        name: snapshotName,
        imageUrl: 'https://example.com/pharmacy.png',
        bankDetails: { iban: managerSecret },
      },

      managerComment: managerSecret,

      ...data,
    });

    // This line must also be readable by the legacy Client serializer.
    // Keep the historical offer ID and complete product snapshot without
    // creating a live offer or changing the original historical price.
    const clientItem = {
      ...item(otherProduct, 3, 100, { rating: 4.6, reviewsCount: 12 }),
      productOfferId: id(),
    };

    const clientOrderItem = {
      ...clientItem,

      productSnapshot: {
        ...clientItem.productSnapshot,
        categoryIconSnapshot: 'pill',
      },
    };

    const orderDocs = [
      order(
        o1,
        a1,
        c1,
        'new',
        '2026-12-11T22:15:00Z',
        [
          item(product, 1, 100, { rating: 0, reviewsCount: 0 }),
          item(otherProduct, 1, 50),
        ],
        { comment: publicComment }
      ),

      order(o2, a1, c1, 'in_progress', '2026-12-11T22:15:00Z', [
        item(product, 1, 80),
        item(product, 2, 60),
      ]),

      order(
        o3,
        a2,
        c2,
        'successful',
        '2026-12-13T12:00:00Z',

        [clientOrderItem],

        {
          statusHistory: [],
          managerComments: [privateComment],
          paymentMethod: 'bank_transfer',
          createdByType: 'client',

          delivery: {
            method: 'postal_delivery',

            details: {
              recipientName: 'Recorded recipient',
              recipientPhone: '+380000000001',
              address: 'Recorded delivery address',
            },
          },
        }
      ),

      order(
        o4,
        b1,
        walk,
        'rejected',
        '2026-12-14T12:00:00Z',

        [item(product, 1, 80), item(otherProduct, 1, 20)],

        {
          clientSnapshot: { name: 'Walk-in', isDefaultPharmacyClient: true },

          pharmacySnapshot: {
            name: 'Saved B pharmacy',
            imageUrl: 'https://example.com/walk.png',
          },
        }
      ),

      order(o5, deletedPharmacy, c1, 'successful', '2026-12-15T12:00:00Z', [
        item(product, 2, 60),
        item(otherProduct, 1, 30),
      ]),

      order(o6, b1, deletedClient, 'successful', '2026-12-16T12:00:00Z', [
        item(product, 1, 60),
        item(otherProduct, 1, 40),
      ]),

      ...pagingOrders.map((orderId) =>
        order(orderId, pPage, pagingClient, 'new', '2026-12-17T12:00:00Z', [
          item(pagingProduct, 1, 10),
        ])
      ),
    ];

    // Never drop a database or collection. Cleanup only fixture IDs, even if
    // setup or a subtest fails. The DB name guard also prevents accidental writes
    // if the dedicated test URI points at an ordinary application database.
    let safeToClean = false;

    try {
      assert.match(
        mongoose.connection.name,
        /(?:^|[-_])(test|tests|integration)(?:$|[-_])/i,
        'Use a dedicated test/integration database'
      );

      safeToClean = true;

      await User.collection.insertMany([
        user(a, 'pharmacy', 'Blocked owner', {
          status: 'blocked',
          pictureUrl: 'https://example.com/owner.png',
        }),

        user(b, 'pharmacy', 'Other owner'),
        user(pager, 'pharmacy', 'Paging owner'),
        user(emptyOwner, 'pharmacy', 'Empty owner'),
        user(c1, 'client', 'Current name', { status: 'blocked' }),
        user(c2, 'client', 'Other client'),

        user(walk, 'client', 'Walk-in', {
          isDefaultPharmacyClient: true,
          defaultClientPharmacyId: b1,
        }),

        user(emptyWalk, 'client', 'Walk-in', {
          isDefaultPharmacyClient: true,
          defaultClientPharmacyId: a3,
        }),

        user(emptyClient, 'client', 'Empty client'),
        user(pagingClient, 'client', 'Paging client'),
        user(admin, 'admin', 'Platform owner'),
        user(limited, 'admin', 'Orders only'),
        user(denied, 'admin', 'No permissions'),
        user(auditOnly, 'admin', 'Audit only'),
        user(orderAuditor, 'admin', 'Order auditor'),
      ]);

      await Pharmacy.collection.insertMany([
        pharmacy(a1, a, 'Current pharmacy', 'blocked'),
        pharmacy(a2, a, 'Second pharmacy'),
        pharmacy(a3, a, 'Empty pharmacy'),
        pharmacy(b1, b, 'Other pharmacy'),
        pharmacy(pPage, pager, 'Paging pharmacy'),
      ]);

      await Product.collection.insertMany(
        productIds.map((_id) => ({
          _id,
          name: 'Fixture product',
          article: `AUDIT-${str(_id)}`,
          status: _id.equals(product) ? 'blocked' : 'active',
          rating: 4.6,
          reviewsCount: 12,
          createdAt: now,
          updatedAt: now,
        }))
      );

      await Order.collection.insertMany(orderDocs);

      const baseAudit = {
        section: 'orders',
        entityType: 'order',
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: str(a),
        pharmacyId: str(a1),
        entityLabelSnapshot: 'Historical order',
        before: {},
        after: {},
        changedFields: [],
        createdAt: now,
      };

      await AdminAuditLog.collection.insertMany([
        {
          ...baseAudit,
          _id: auditIds[0],
          actorUserId: a,
          actorNameSnapshot: 'Historical author',
          entityId: str(o1),
          action: 'order.status.changed',
          before: { orderStatus: 'in_progress' },

          after: {
            orderStatus: 'rejected',
            rejectionReason: 'Recorded reason',
            rejectedByType: 'manager',
            managerComment: managerSecret,
            bankDetails: { iban: managerSecret },
          },

          reason: 'Recorded reason',

          changedFields: [
            'orderStatus',
            'rejectionReason',
            'rejectedByType',
            'managerComment',
            'bankDetails',
          ],

          requestId: str(auditIds[0]!),
        },
        {
          ...baseAudit,
          _id: auditIds[1],
          actorUserId: a,
          actorNameSnapshot: 'Historical author',
          entityId: str(o1),
          action: 'order.comment.created',
          after: { orderId: str(o1), text: managerSecret },
          changedFields: ['text'],
          requestId: str(auditIds[1]!),
        },
        {
          ...baseAudit,
          _id: auditIds[2],
          actorUserId: b,
          actorNameSnapshot: 'Unrelated author',
          entityId: str(o2),
          action: 'order.created',
          after: { orderStatus: 'new' },
          changedFields: ['orderStatus'],
          requestId: str(auditIds[2]!),
        },
        {
          ...baseAudit,
          _id: auditIds[3],
          actorUserId: privateAuthor,
          actorNameSnapshot: 'Deleted private author',
          entityId: str(o1),
          action: 'order.comment.deleted',
          before: { orderId: str(o1), text: managerSecret },
          changedFields: ['text'],
          requestId: str(auditIds[3]!),
          createdAt: new Date(now.getTime() - 86400000),
        },
        {
          ...baseAudit,
          _id: auditIds[4],
          actorUserId: privateAuthor,
          actorNameSnapshot: 'Deleted private author',
          pharmacyId: str(a2),
          entityId: str(o3),
          action: 'order.comment.created',
          after: { orderId: str(o3), text: managerSecret },
          changedFields: ['text'],
          requestId: str(auditIds[4]!),
        },
      ]);

      await AdminAccess.collection.insertMany(
        adminIds.map((userId) => ({
          userId,
          status: 'active',
          isPlatformOwner: userId.equals(admin),

          permissions: userId.equals(limited)
            ? ['orders.view']
            : userId.equals(auditOnly)
              ? ['audit.view']
              : userId.equals(orderAuditor)
                ? ['orders.view', 'audit.view']
                : [],

          createdAt: now,
          updatedAt: now,
        }))
      );

      await Session.collection.insertMany(
        [...adminIds, b, c2].map((userId) => ({
          _id: sessionIds.get(str(userId))!,
          userId,
          refreshTokenHash: str(id()),

          roleAtLogin: userId.equals(b)
            ? 'pharmacy'
            : userId.equals(c2)
              ? 'client'
              : 'admin',

          expiresAt: new Date(now.getTime() + 3600000),
          absoluteExpiresAt: new Date(now.getTime() + 3600000),
          lastUsedAt: now,
          createdAt: now,
          updatedAt: now,
        }))
      );

      await t.test(
        'real list aggregates: owner, pharmacy, client, orphan and blocked history',
        async () => {
          const result = await listAdminOrdersService(full, ownerScope);

          assert.equal(result.total, 3);

          assert.deepEqual(
            result.items.map((row) => row.id),
            [str(o3), str(o2), str(o1)]
          );

          assert.deepEqual(result.statistics, {
            new: { count: 1, amount: 150 },
            in_progress: { count: 1, amount: 200 },
            successful: { count: 1, amount: 300 },
            rejected: { count: 0, amount: 0 },
          });

          assert.deepEqual(result.availableOrderDates, [
            '2026-12-12',
            '2026-12-13',
          ]);

          assert.equal(result.earliestCreatedAt, '2026-12-12');
          assert.equal(result.items[2]?.owner?.id, str(a));
          assert.equal(result.items[2]?.owner?.photoUrl, undefined);

          const globalOrder = await listAdminOrdersService(full, {
            scope: 'global',
            orderId: str(o1),
          });

          assert.equal(globalOrder.total, 1);
          assert.equal(globalOrder.items[0]?.owner?.id, str(a));

          assert.equal(
            globalOrder.items[0]?.owner?.photoUrl,
            'https://example.com/owner.png'
          );

          assert.equal(result.items[2]?.client.name, 'Historical client');
          assert.equal(result.items[2]?.client.canOpen, true);
          assert.equal(result.items[2]?.pharmacy.name, snapshotName);
          assert.equal(result.items[2]?.clientComment, publicComment);
          assert.ok(result.items.every((item) => item.currency === '₴'));
          assert.ok(!JSON.stringify(result).includes(managerSecret));
          assert.ok(!JSON.stringify(result).includes(clientSecret));

          const scopedPharmacy = await listAdminOrdersService(full, {
            ...ownerScope,
            pharmacyId: str(a1),
          });

          assert.equal(scopedPharmacy.total, 2);

          assert.ok(
            scopedPharmacy.items.every((row) => row.pharmacy.id === str(a1))
          );

          for (const selection of [
            { orderId: str(o4) },
            { clientId: str(walk) },
          ]) {
            const foreign = await listAdminOrdersService(full, {
              ...ownerScope,
              ...selection,
            });

            assert.equal(foreign.total, 0);
            assert.deepEqual(foreign.items, []);

            assert.ok(
              Object.values(foreign.statistics).every(
                (group) => group.count === 0 && group.amount === 0
              )
            );
          }

          await assert.rejects(
            listAdminOrdersService(full, {
              ...ownerScope,
              pharmacyId: str(b1),
            }),
            { status: 403 }
          );

          const fixed = await listAdminOrdersService(full, {
            scope: 'pharmacy',
            scopeId: str(a1),
          });

          assert.equal(fixed.total, 2);

          assert.deepEqual(
            fixed.items.map((row) => row.id),
            [str(o2), str(o1)]
          );

          assert.ok(fixed.items.every((row) => row.pharmacy.id === str(a1)));

          assert.deepEqual(fixed.statistics, {
            new: { count: 1, amount: 150 },
            in_progress: { count: 1, amount: 200 },
            successful: { count: 0, amount: 0 },
            rejected: { count: 0, amount: 0 },
          });

          assert.deepEqual(fixed.availableOrderDates, ['2026-12-12']);
          assert.equal(fixed.earliestCreatedAt, '2026-12-12');

          for (const selection of [
            { orderId: str(o3) },
            { orderId: str(o4) },
            { clientId: str(c2) },
            { clientId: str(walk) },
          ]) {
            const foreign = await listAdminOrdersService(full, {
              scope: 'pharmacy',
              scopeId: str(a1),
              ...selection,
            });

            assert.equal(foreign.total, 0);
            assert.deepEqual(foreign.items, []);

            assert.deepEqual(foreign.statistics, {
              new: { count: 0, amount: 0 },
              in_progress: { count: 0, amount: 0 },
              successful: { count: 0, amount: 0 },
              rejected: { count: 0, amount: 0 },
            });

            assert.equal(foreign.totalPages, 0);
            assert.equal(foreign.page, 1);
          }

          const byClient = await listAdminOrdersService(full, {
            scope: 'client',
            scopeId: str(c1),
          });

          assert.equal(byClient.total, 3);

          assert.deepEqual(
            byClient.items.map((row) => row.id),
            [str(o5), str(o2), str(o1)]
          );

          assert.deepEqual(
            byClient.items.map((row) => row.totalItems),
            [3, 3, 2]
          );

          assert.deepEqual(
            byClient.items.map((row) => row.totalPrice),
            [150, 200, 150]
          );

          assert.equal(
            byClient.items[2]?.owner?.photoUrl,
            'https://example.com/owner.png'
          );

          assert.ok(
            byClient.items.every(
              (row) =>
                row.clientComment === undefined &&
                row.productSelection === undefined &&
                row.client.photoUrl === undefined
            )
          );

          assert.ok(!JSON.stringify(byClient).includes(managerSecret));
          assert.ok(!JSON.stringify(byClient).includes(publicComment));

          assert.deepEqual(byClient.statistics, {
            new: { count: 1, amount: 150 },
            in_progress: { count: 1, amount: 200 },
            successful: { count: 1, amount: 150 },
            rejected: { count: 0, amount: 0 },
          });

          const clientScope = { scope: 'client', scopeId: str(c1) };

          const combined = await listAdminOrdersService(full, {
            ...clientScope,
            ownerId: str(a),
            pharmacyId: str(a1),
            status: 'in_progress',
            dateFrom: '2026-12-12',
            dateTo: '2026-12-12',
            orderId: str(o2),
          });

          assert.equal(combined.total, 1);
          assert.equal(combined.items[0]?.id, str(o2));
          assert.equal(combined.items[0]?.totalPrice, 200);

          const unrelatedClientOrder = await listAdminOrdersService(full, {
            ...clientScope,
            orderId: str(o3),
          });

          assert.equal(unrelatedClientOrder.total, 0);
          assert.deepEqual(unrelatedClientOrder.items, []);

          await assert.rejects(
            listAdminOrdersService(full, {
              ...clientScope,
              ownerId: str(a),
              pharmacyId: str(b1),
            }),
            { status: 403 }
          );

          await assert.rejects(
            listAdminOrdersService(full, { ...clientScope, clientId: str(c2) }),
            { status: 400 }
          );

          await assert.rejects(
            listAdminOrdersService(restricted, clientScope),
            { status: 403 }
          );

          const orphan = byClient.items.find((row) => row.id === str(o5));

          assert.equal(orphan?.owner, null);
          assert.equal(orphan?.pharmacy.exists, false);
          assert.equal(orphan?.pharmacy.canOpen, false);
          assert.equal(orphan?.pharmacy.name, snapshotName);

          const missingClient = await listAdminOrdersService(full, {
            ...common,
            orderId: str(o6),
          });

          assert.equal(missingClient.total, 1);
          assert.equal(missingClient.items[0]?.client.exists, false);
          assert.equal(missingClient.items[0]?.client.canOpen, false);

          const walkIn = await listAdminOrdersService(full, {
            ...common,
            orderId: str(o4),
          });

          assert.equal(walkIn.items[0]?.client.name, 'Walk-in client');

          assert.equal(
            walkIn.items[0]?.client.photoUrl,
            'https://example.com/walk.png'
          );

          const noOwner = await listAdminOrdersService(full, {
            ...common,
            ownerId: str(id()),
          });

          assert.equal(noOwner.total, 0);
          assert.equal(noOwner.totalPages, 0);
          assert.deepEqual(noOwner.availableOrderDates, []);
        }
      );

      await t.test(
        'status and method filters, business-day edges, exact number, real product sums',
        async () => {
          const result = await listAdminOrdersService(full, {
            ...ownerScope,

            dateFrom: '2026-12-12',
            dateTo: '2026-12-12',
            status: 'in_progress',
          });

          assert.equal(result.total, 1);
          assert.equal(result.items[0]?.id, str(o2));
          assert.deepEqual(result.statistics.new, { count: 1, amount: 150 });

          assert.deepEqual(result.statistics.in_progress, {
            count: 1,
            amount: 200,
          });

          assert.deepEqual(result.statistics.successful, {
            count: 0,
            amount: 0,
          });

          assert.deepEqual(result.availableOrderDates, [
            '2026-12-12',
            '2026-12-13',
          ]);

          const byMethod = await listAdminOrdersService(full, {
            ...ownerScope,
            deliveryMethod: 'postal_delivery',
            paymentMethod: 'bank_transfer',
            createdByType: 'client',
          });

          assert.deepEqual(
            byMethod.items.map((row) => row.id),
            [str(o3)]
          );

          const byNumber = await listAdminOrdersService(full, {
            ...ownerScope,
            orderNumber: `audit-${str(o1)}`,
          });

          assert.deepEqual(
            byNumber.items.map((row) => row.id),
            [str(o1)]
          );

          const productResult = await listAdminOrdersService(
            full,
            productScope
          );

          assert.equal(productResult.total, 5);

          assert.deepEqual(
            productResult.items.map((row) => row.id),
            [str(o6), str(o5), str(o4), str(o2), str(o1)]
          );

          assert.deepEqual(productResult.availableOrderDates, [
            '2026-12-12',
            '2026-12-14',
            '2026-12-15',
            '2026-12-16',
          ]);

          assert.equal(productResult.items[1]?.pharmacy.exists, false);
          assert.ok(!JSON.stringify(productResult).includes(managerSecret));
          assert.ok(!JSON.stringify(productResult).includes(publicComment));

          assert.equal(
            productResult.items[4]?.owner?.photoUrl,
            'https://example.com/owner.png'
          );

          assert.deepEqual(productResult.statistics, {
            new: { count: 1, amount: 100 },
            in_progress: { count: 1, amount: 200 },
            successful: { count: 2, amount: 180 },
            rejected: { count: 1, amount: 80 },
          });

          assert.deepEqual(
            productResult.items.find((row) => row.id === str(o2))
              ?.productSelection,

            {
              productId: str(product),
              quantity: 3,
              amount: 200,
              unitPrice: null,
              multipleUnitPrices: true,
            }
          );

          assert.deepEqual(
            productResult.items.find((row) => row.id === str(o1))
              ?.productSelection,

            {
              productId: str(product),
              quantity: 1,
              amount: 100,
              unitPrice: 100,
              multipleUnitPrices: false,
            }
          );

          const selected = await listAdminOrdersService(full, {
            ...productScope,

            ownerId: str(b),
            pharmacyId: str(b1),
          });

          assert.deepEqual(
            selected.items.map((row) => row.id),
            [str(o6), str(o4)]
          );

          assert.equal(selected.total, 2);

          assert.deepEqual(selected.statistics, {
            new: { count: 0, amount: 0 },
            in_progress: { count: 0, amount: 0 },
            successful: { count: 1, amount: 60 },
            rejected: { count: 1, amount: 80 },
          });

          const blockedOwner = await listAdminOrdersService(full, {
            ...productScope,
            ownerId: str(a),
            pharmacyId: str(a1),
          });

          assert.equal(blockedOwner.total, 2);

          assert.deepEqual(
            blockedOwner.items.map((row) => row.id),
            [str(o2), str(o1)]
          );

          assert.deepEqual(blockedOwner.statistics, {
            new: { count: 1, amount: 100 },
            in_progress: { count: 1, amount: 200 },
            successful: { count: 0, amount: 0 },
            rejected: { count: 0, amount: 0 },
          });

          const unrelated = await listAdminOrdersService(full, {
            ...productScope,
            orderId: str(o3),
          });

          assert.equal(unrelated.total, 0);
          assert.deepEqual(unrelated.items, []);
          assert.equal(unrelated.totalPages, 0);
          assert.equal(unrelated.page, 1);

          assert.deepEqual(unrelated.statistics, {
            new: { count: 0, amount: 0 },
            in_progress: { count: 0, amount: 0 },
            successful: { count: 0, amount: 0 },
            rejected: { count: 0, amount: 0 },
          });

          const filtered = await listAdminOrdersService(full, {
            ...productScope,
            ownerId: str(a),
            pharmacyId: str(a1),
            clientId: str(c1),
            status: 'in_progress',
            dateFrom: '2026-12-12',
            dateTo: '2026-12-12',
          });

          assert.deepEqual(
            filtered.items.map((row) => row.id),
            [str(o2)]
          );

          assert.equal(filtered.total, 1);
          assert.deepEqual(filtered.statistics, blockedOwner.statistics);

          await assert.rejects(
            listAdminOrdersService(full, {
              ...productScope,
              ownerId: str(a),
              pharmacyId: str(b1),
            }),

            { status: 403 }
          );
        }
      );

      await t.test(
        'actual stable second page and last-page clamp',
        async () => {
          const input = { scope: 'pharmacy', scopeId: str(pPage), perPage: 20 };
          const first = await listAdminOrdersService(full, input);

          const second = await listAdminOrdersService(full, {
            ...input,
            page: 2,
          });

          const clamped = await listAdminOrdersService(full, {
            ...input,
            page: 100,
          });

          assert.equal(first.total, 21);
          assert.equal(first.totalPages, 2);
          assert.equal(first.items.length, 20);
          assert.equal(second.items.length, 1);

          assert.deepEqual(
            [...first.items, ...second.items].map((row) => row.id),

            pagingOrders.map(str).sort().reverse()
          );

          assert.equal(clamped.page, 2);
          assert.deepEqual(clamped.items, second.items);

          const productInput = {
            scope: 'product',
            scopeId: str(pagingProduct),
            perPage: 20,
          };

          const clientInput = {
            scope: 'client',
            scopeId: str(pagingClient),
            perPage: 20,
          };

          const clientFirst = await listAdminOrdersService(full, clientInput);

          const clientSecond = await listAdminOrdersService(full, {
            ...clientInput,
            page: 100,
          });

          assert.equal(clientFirst.total, 21);
          assert.equal(clientFirst.totalPages, 2);
          assert.equal(clientFirst.items.length, 20);
          assert.equal(clientSecond.page, 2);
          assert.equal(clientSecond.items.length, 1);

          assert.deepEqual(
            [...clientFirst.items, ...clientSecond.items].map((row) => row.id),
            pagingOrders.map(str).sort().reverse()
          );

          const productFirst = await listAdminOrdersService(full, productInput);

          const productSecond = await listAdminOrdersService(full, {
            ...productInput,
            page: 100,
          });

          assert.equal(productFirst.total, 21);
          assert.equal(productFirst.totalPages, 2);
          assert.equal(productFirst.items.length, 20);
          assert.equal(productSecond.items.length, 1);
          assert.equal(productSecond.page, 2);

          assert.deepEqual(productFirst.statistics, {
            new: { count: 21, amount: 210 },
            in_progress: { count: 0, amount: 0 },
            successful: { count: 0, amount: 0 },
            rejected: { count: 0, amount: 0 },
          });

          assert.deepEqual(productSecond.statistics, productFirst.statistics);

          const productRows = [...productFirst.items, ...productSecond.items];

          assert.deepEqual(
            productRows.map((row) => row.id),
            pagingOrders.map(str).sort().reverse()
          );

          for (const row of productRows) {
            assert.deepEqual(row.productSelection, {
              productId: str(pagingProduct),
              quantity: 1,
              amount: 10,
              unitPrice: 10,
              multipleUnitPrices: false,
            });
          }
        }
      );

      await t.test(
        'actual grouped options, dependency scopes, exact restored identity and privacy',
        async () => {
          const clientScope = { scope: 'client', scopeId: str(c1) };

          const clientOwners = await listAdminOrderOptionsService(full, {
            ...clientScope,
            kind: 'owner',
          });

          assert.deepEqual(
            clientOwners.items.map((entry) => entry.id),
            [str(a)]
          );

          const clientPharmacies = await listAdminOrderOptionsService(full, {
            ...clientScope,
            kind: 'pharmacy',
            ownerId: str(a),
            selectedId: str(a2),
          });

          assert.deepEqual(
            clientPharmacies.items.map((entry) => entry.id),
            [str(a1)]
          );

          assert.equal(clientPharmacies.selected, null);

          const clientOrders = await listAdminOrderOptionsService(full, {
            ...clientScope,
            kind: 'order',
            ownerId: str(a),
            pharmacyId: str(a1),
            selectedId: str(o3),
          });

          assert.deepEqual(
            clientOrders.items.map((entry) => entry.id).sort(),
            [str(o1), str(o2)].sort()
          );

          assert.equal(clientOrders.selected, null);

          await assert.rejects(
            listAdminOrderOptionsService(restricted, {
              ...clientScope,
              kind: 'owner',
            }),

            { status: 403 }
          );

          const owners = await listAdminOrderOptionsService(full, {
            ...productScope,
            kind: 'owner',
            ownerId: str(a),
            clientId: str(c1),
          });

          assert.deepEqual(
            owners.items.map((entry) => entry.id).sort(),
            [str(a), str(b)].sort()
          );

          assert.equal(owners.total, 2);

          const productPharmacies = await listAdminOrderOptionsService(full, {
            ...productScope,
            kind: 'pharmacy',
            ownerId: str(a),
            selectedId: str(a2),
          });

          assert.equal(productPharmacies.total, 1);

          assert.deepEqual(
            productPharmacies.items.map((entry) => entry.id),
            [str(a1)]
          );

          assert.equal(productPharmacies.selected, null);

          const productOrders = await listAdminOrderOptionsService(full, {
            ...productScope,
            kind: 'order',
            ownerId: str(a),
            pharmacyId: str(a1),
            selectedId: str(o3),
          });

          assert.equal(productOrders.total, 2);

          assert.deepEqual(
            productOrders.items.map((entry) => entry.id).sort(),
            [str(o1), str(o2)].sort()
          );

          assert.equal(productOrders.selected, null);

          const pharmacyPage = await listAdminOrderOptionsService(full, {
            ...ownerScope,

            kind: 'pharmacy',
            pharmacyId: str(a1),
            clientId: str(c1),
            perPage: 1,
            page: 99,
            selectedId: str(a3),
          });

          assert.equal(pharmacyPage.total, 2);
          assert.equal(pharmacyPage.page, 2);
          assert.equal(pharmacyPage.items.length, 1);
          assert.equal(pharmacyPage.selected?.id, str(a3));
          assert.ok(!pharmacyPage.items.some((entry) => entry.id === str(a3)));

          const ownersSearch = await listAdminOrderOptionsService(full, {
            ...common,

            kind: 'owner',
            search: `audit-${str(a)}@example.com`,
          });

          assert.deepEqual(
            ownersSearch.items.map((entry) => entry.id),
            [str(a)]
          );

          assert.ok(!JSON.stringify(ownersSearch).includes('@example.com'));

          const hiddenOwnerSearch = await listAdminOrderOptionsService(
            restricted,
            { ...common, kind: 'owner', search: `audit-${str(a)}@example.com` }
          );

          assert.equal(hiddenOwnerSearch.total, 0);

          const clientSearch = await listAdminOrderOptionsService(full, {
            ...common,

            kind: 'client',
            ownerId: str(a),
            pharmacyId: str(a1),
            search: clientSecret,
          });

          assert.deepEqual(
            clientSearch.items.map((entry) => entry.id),
            [str(c1)]
          );

          assert.ok(!JSON.stringify(clientSearch).includes(clientSecret));

          const hidden = await listAdminOrderOptionsService(restricted, {
            ...common,

            kind: 'client',
            ownerId: str(a),
            pharmacyId: str(a1),
            search: clientSecret,
          });

          assert.equal(hidden.total, 0);

          const clients = await listAdminOrderOptionsService(full, {
            ...productScope,

            kind: 'client',
            search: 'Walk-in',
          });

          assert.deepEqual(clients.items, [
            {
              id: str(walk),
              label: 'Walk-in client (Saved B pharmacy)',
              photoUrl: 'https://example.com/walk.png',
            },
          ]);

          const restored = await listAdminOrderOptionsService(full, {
            ...ownerScope,

            kind: 'order',
            search: 'no-match',
            selectedId: str(o1),
          });

          assert.equal(restored.total, 0);
          assert.equal(restored.selected?.id, str(o1));

          const unrelated = await listAdminOrderOptionsService(full, {
            ...ownerScope,

            kind: 'order',
            selectedId: str(o4),
          });

          assert.equal(unrelated.selected, null);

          for (const foreignId of [o3, o4]) {
            const options = await listAdminOrderOptionsService(full, {
              scope: 'pharmacy',
              scopeId: str(a1),
              kind: 'order',
              selectedId: str(foreignId),
            });

            assert.equal(options.selected, null);
            assert.equal(options.total, 2);

            assert.deepEqual(
              options.items.map((entry) => entry.id),
              [str(o2), str(o1)]
            );
          }

          for (const foreignId of [c2, walk]) {
            const options = await listAdminOrderOptionsService(full, {
              scope: 'pharmacy',
              scopeId: str(a1),
              kind: 'client',
              selectedId: str(foreignId),
            });

            assert.equal(options.selected, null);
            assert.equal(options.total, 1);

            assert.deepEqual(
              options.items.map((entry) => entry.id),
              [str(c1)]
            );
          }

          const literal = await listAdminOrderOptionsService(full, {
            ...ownerScope,

            kind: 'order',
            search: '[.*]',
          });

          assert.deepEqual(
            literal.items.map((entry) => entry.id),
            [str(o1)]
          );

          const privateSearch = await listAdminOrderOptionsService(full, {
            ...ownerScope,

            kind: 'order',
            search: managerSecret,
          });

          assert.equal(privateSearch.total, 0);

          const noOrders = await listAdminOrderOptionsService(full, {
            ...common,

            kind: 'owner',
            search: 'no-match',
            selectedId: str(emptyOwner),
          });

          assert.equal(noOrders.selected?.id, str(emptyOwner));

          const forbiddenRestore = await listAdminOrderOptionsService(
            restricted,

            {
              ...common,

              kind: 'owner',
              search: 'no-match',
              selectedId: str(emptyOwner),
            }
          );

          assert.equal(forbiddenRestore.selected, null);

          const emptyScopedWalkIn = await listAdminOrderOptionsService(full, {
            scope: 'pharmacy',
            scopeId: str(a3),
            kind: 'client',
            selectedId: str(emptyWalk),
          });

          assert.equal(emptyScopedWalkIn.total, 0);
          assert.equal(emptyScopedWalkIn.selected?.id, str(emptyWalk));

          const unrelatedClient = await listAdminOrderOptionsService(full, {
            ...productScope,

            kind: 'client',
            selectedId: str(emptyClient),
          });

          assert.equal(unrelatedClient.selected, null);
        }
      );

      await t.test(
        'real HTTP authorization, strict scope and legacy mutations',
        async () => {
          const server = app.listen(0, '127.0.0.1');

          try {
            await once(server, 'listening');

            const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

            const token = (userId: Types.ObjectId, role: UserRole = 'admin') =>
              signToken({
                userId: str(userId),
                role,
                sessionId: str(sessionIds.get(str(userId))!),
              });

            async function request(
              path: string,
              bearer?: string,
              method = 'GET'
            ) {
              const response = await fetch(url + path, {
                method,

                headers: {
                  ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),

                  ...(method !== 'GET'
                    ? {
                        Origin: env.TRUSTED_APP_ORIGINS[0]!,
                        'Content-Type': 'application/json',
                      }
                    : {}),
                },

                ...(method !== 'GET' ? { body: '{}' } : {}),
              });

              const body: unknown = await response.json();

              return { response, body };
            }

            const listPath = `/admin/orders?scope=global&orderId=${str(o1)}`;
            const optionsPath = `/admin/orders/options?scope=global&kind=order&search=${fixtureKey}`;
            const detailPath = `/admin/orders/${str(o1)}`;

            // Exercise the actual registered HTTP routes, not only the three
            // schemas. Both grouping modes must reject 367 inclusive days.
            const adminBearer = token(admin);
            const pharmacyBearer = token(b, 'pharmacy');

            // The same product is selected by both owners. Verify the explicit
            // owner/pharmacy intersection over the registered Admin read routes.
            try {
              await OwnerProductSelection.collection.insertMany(
                [a, b].map((ownerId) => ({
                  productId: product,
                  ownerId,
                  createdAt: now,
                  updatedAt: now,
                }))
              );

              const ownerOverview = await request(
                `/admin/pharmacy-owners/${str(a)}`,
                adminBearer
              );

              assert.equal(ownerOverview.response.status, 200);

              assert.deepEqual(
                (
                  ownerOverview.body as {
                    data: { overviewStatistics: unknown };
                  }
                ).data.overviewStatistics,

                {
                  pharmacies: 3,
                  clients: 3,
                  orders: { count: 1, amount: 300 },
                  products: 1,
                  productRequests: 0,
                }
              );

              for (const endpoint of [
                '/admin/products',
                '/admin/products/options',
                '/admin/products/category-options',
                '/admin/products/pharmacy-options',
                '/admin/products/statistics',
              ]) {
                const scopeQuery = (pharmacyId: Types.ObjectId) =>
                  new URLSearchParams({
                    ownerId: str(a),
                    pharmacyId: str(pharmacyId),

                    ...(endpoint === '/admin/products/statistics'
                      ? {}
                      : { productId: str(product), perPage: '20' }),
                  });

                const validPath = `${endpoint}?${scopeQuery(a1)}`;
                const foreignPath = `${endpoint}?${scopeQuery(b1)}`;
                const valid = await request(validPath, adminBearer);
                const foreign = await request(foreignPath, adminBearer);

                assert.equal(valid.response.status, 200, endpoint);
                assert.equal(foreign.response.status, 200, endpoint);

                if (endpoint === '/admin/products/statistics') {
                  assert.deepEqual((valid.body as { data: unknown }).data, {
                    total: 1,
                    new: 0,
                    active: 0,
                    blocked: 1,
                  });

                  assert.deepEqual((foreign.body as { data: unknown }).data, {
                    total: 0,
                    new: 0,
                    active: 0,
                    blocked: 0,
                  });
                } else if (endpoint === '/admin/products/category-options') {
                  assert.deepEqual(
                    (foreign.body as { data: unknown }).data,
                    []
                  );
                } else {
                  type Page = { items: { id: string }[]; total?: number };

                  const validData = (valid.body as { data: Page }).data;
                  const foreignData = (foreign.body as { data: Page }).data;

                  assert.deepEqual(foreignData.items, []);

                  if (endpoint === '/admin/products/pharmacy-options') {
                    assert.deepEqual(
                      validData.items.map((item) => item.id).sort(),
                      [a1, a2, a3].map(str).sort()
                    );
                  } else {
                    assert.equal(validData.total, 1);

                    assert.deepEqual(
                      validData.items.map((item) => item.id),
                      [str(product)]
                    );

                    assert.equal(foreignData.total, 0);
                  }
                }

                assert.equal(
                  (await request(validPath, token(limited))).response.status,
                  403,
                  endpoint
                );
              }
            } finally {
              await OwnerProductSelection.deleteMany({
                productId: product,
                ownerId: { $in: [a, b] },
              });
            }

            const salesRoutes = [
              [
                `/admin/clients/${str(c2)}/sales-statistics`,
                adminBearer,
                'dateTo',
              ],
              [
                `/admin/products/${str(product)}/sales-statistics`,
                adminBearer,
                'root',
              ],
              [
                `/admin/pharmacies/${str(b1)}/sales-statistics`,
                adminBearer,
                'dateTo',
              ],
              [
                `/admin/pharmacy-owners/${str(b)}/sales-statistics`,
                adminBearer,
                'dateTo',
              ],
              ['/orders/sales-statistics', pharmacyBearer, 'dateTo'],
              [
                `/clients/${str(walk)}/sales-statistics`,
                pharmacyBearer,
                'dateTo',
              ],
              [
                `/pharmacies/me/pharmacies/${str(b1)}/sales-statistics`,
                pharmacyBearer,
                'dateTo',
              ],
            ] as const;

            for (const [endpoint, bearer, errorField] of salesRoutes) {
              for (const groupBy of ['day', 'month'] as const) {
                const query = new URLSearchParams({
                  dateFrom: '2024-01-01',
                  dateTo: '2025-01-01',
                  groupBy,
                });

                const rejected = await request(`${endpoint}?${query}`, bearer);

                assert.equal(
                  rejected.response.status,
                  400,
                  `${endpoint}: ${groupBy}`
                );

                assert.equal(
                  (rejected.body as { status: string }).status,
                  'error'
                );

                assert.deepEqual(
                  (rejected.body as { details: Record<string, string[]> })
                    .details[errorField],
                  ['Sales period must contain at most 366 calendar days.'],
                  `${endpoint}: ${groupBy}`
                );
              }
            }

            // Real Client API reads must protect both generations of notes
            // in serialized responses and in search/count/statistics.
            const clientBearer = token(c2, 'client');
            const clientListPath = `/orders?orderId=${str(o3)}`;
            const clientDetailPath = `/orders/${str(o3)}`;
            const clientList = await request(clientListPath, clientBearer);
            const clientDetail = await request(clientDetailPath, clientBearer);

            assert.equal(clientList.response.status, 200);
            assert.equal(clientDetail.response.status, 200);

            const clientListData = (
              clientList.body as { data: OrdersResponseDto }
            ).data;

            assert.deepEqual(
              clientListData.items.map((entry) => entry.id),
              [str(o3)]
            );

            assert.equal(clientListData.total, 1);
            assert.equal(clientListData.totalPages, 1);

            assert.deepEqual(clientListData.statistics, {
              new: { count: 0, amount: 0 },
              in_progress: { count: 0, amount: 0 },
              successful: { count: 1, amount: 300 },
              rejected: { count: 0, amount: 0 },
            });

            const clientDetailData = (
              clientDetail.body as { data: { order: OrderResponseDto } }
            ).data.order;

            assert.equal(clientDetailData.id, str(o3));
            assert.equal(clientDetailData.totalPrice, 300);

            for (const order of [clientListData.items[0]!, clientDetailData]) {
              assert.equal('managerComment' in order, false);
              assert.equal('managerComments' in order, false);
              assert.equal(order.managerCommentsCount, 0);
            }

            const adminDetail = await request(
              `/admin/orders/${str(o3)}`,
              token(admin)
            );

            assert.equal(adminDetail.response.status, 200);

            const adminList = await request(
              `/admin/orders?scope=global&orderId=${str(o3)}`,
              token(admin)
            );

            assert.equal(adminList.response.status, 200);

            for (const body of [
              clientList.body,
              clientDetail.body,
              adminDetail.body,
              adminList.body,
            ]) {
              const serialized = JSON.stringify(body);

              for (const secret of [
                managerSecret,
                privateComment.text,
                privateComment.authorDisplayName,
                str(privateComment._id),
              ]) {
                assert.ok(!serialized.includes(secret));
              }
            }

            for (const comment of [managerSecret, privateComment.text]) {
              const query = new URLSearchParams({ orderId: str(o3), comment });
              const hidden = await request(`/orders?${query}`, clientBearer);

              assert.equal(hidden.response.status, 200);

              const data = (hidden.body as { data: OrdersResponseDto }).data;

              assert.deepEqual(data.items, []);
              assert.equal(data.total, 0);
              assert.equal(data.totalPages, 0);

              assert.deepEqual(data.statistics, {
                new: { count: 0, amount: 0 },
                in_progress: { count: 0, amount: 0 },
                successful: { count: 0, amount: 0 },
                rejected: { count: 0, amount: 0 },
              });
            }

            assert.equal(
              (await request(`/orders/${str(o1)}`, clientBearer)).response
                .status,
              404
            );

            for (const endpoint of [
              listPath,
              optionsPath,
              detailPath,
              detailPath + '/delivery',
              detailPath + '/payment',
            ]) {
              assert.equal((await request(endpoint)).response.status, 401);

              assert.equal(
                (await request(endpoint, token(c2, 'client'))).response.status,
                403
              );

              assert.equal(
                (await request(endpoint, token(b, 'pharmacy'))).response.status,
                403
              );

              assert.equal(
                (await request(endpoint, token(denied))).response.status,
                403
              );

              const allowed = await request(endpoint, token(limited));

              assert.equal(allowed.response.status, 200);

              assert.equal(
                allowed.response.headers.get('cache-control'),
                'no-store'
              );

              assert.equal(
                (allowed.body as { status: string }).status,
                'success'
              );

              assert.ok(!JSON.stringify(allowed.body).includes(managerSecret));
              assert.ok(!JSON.stringify(allowed.body).includes(clientSecret));
            }

            const detailResponse = await request(detailPath, token(limited));

            const detail = (
              detailResponse.body as {
                data: Awaited<ReturnType<typeof getAdminOrderDetailService>>;
              }
            ).data;

            assert.equal(detail.id, str(o1));
            assert.equal(detail.clientComment, publicComment);
            assert.equal(detail.items.length, 2);
            assert.equal(detail.items[0]?.name, 'Historical product');
            assert.equal(detail.items[0]?.unitPrice, 100);
            assert.equal(detail.items[0]?.rating, 0);
            assert.equal(detail.items[0]?.reviewsCount, 0);
            assert.equal(detail.items[1]?.rating, 4.6);
            assert.equal(detail.items[1]?.reviewsCount, 12);
            assert.equal(detail.items[0]?.canOpen, false);
            assert.equal(detail.client.canOpen, false);
            assert.equal(detail.pharmacy.canOpen, false);
            assert.equal(detail.owner?.canOpen, false);

            const unrestricted = (await request(detailPath, token(admin)))
              .body as {
              data: Awaited<ReturnType<typeof getAdminOrderDetailService>>;
            };

            assert.equal(unrestricted.data.items[0]?.canOpen, true);

            assert.equal(
              (await request('/admin/orders/bad', token(admin))).response
                .status,
              400
            );

            assert.equal(
              (await request(`/admin/orders/${str(id())}`, token(admin)))
                .response.status,
              404
            );

            assert.equal(
              (await request(detailPath + '?ownerId=' + str(a), token(admin)))
                .response.status,
              400
            );

            assert.equal(
              (await request(detailPath, token(admin), 'PATCH')).response
                .status,
              404
            );

            const postal = await request(
              `/admin/orders/${str(o3)}/delivery`,
              token(limited)
            );

            assert.equal(postal.response.status, 200);

            assert.deepEqual((postal.body as { data: unknown }).data, {
              id: str(o3),
              method: 'postal_delivery',

              recipient: {
                name: 'Recorded recipient',
                phone: '+380000000001',
                address: 'Recorded delivery address',
              },
            });

            const paymentPath = `/admin/orders/${str(o3)}/payment`;
            const restricted = await request(paymentPath, token(limited));

            assert.deepEqual((restricted.body as { data: unknown }).data, {
              id: str(o3),
              method: 'bank_transfer',
              bankDetailsState: 'restricted',
            });

            assert.ok(!JSON.stringify(restricted.body).includes(managerSecret));

            const bank = await request(paymentPath, token(admin));

            assert.deepEqual((bank.body as { data: unknown }).data, {
              id: str(o3),
              method: 'bank_transfer',
              bankDetailsState: 'available',
              bankDetails: { iban: managerSecret },
            });

            for (const suffix of ['delivery', 'payment']) {
              const endpoint = detailPath + '/' + suffix;

              assert.equal(
                (await request(endpoint + '?ownerId=forged', token(admin)))
                  .response.status,
                400
              );

              assert.equal(
                (await request(`/admin/orders/bad/${suffix}`, token(admin)))
                  .response.status,
                400
              );

              assert.equal(
                (
                  await request(
                    `/admin/orders/${str(id())}/${suffix}`,
                    token(admin)
                  )
                ).response.status,
                404
              );

              assert.equal(
                (await request(endpoint, token(admin), 'PATCH')).response
                  .status,
                404
              );
            }

            // Existing shared audit endpoints enforce both permissions and exact order scope.
            const historyPath = `/admin/audit?orderId=${str(o1)}`;
            const actorPath = `/admin/audit/actors?orderId=${str(o1)}`;
            const changePath = `/admin/audit/${str(auditIds[0]!)}?orderId=${str(o1)}`;

            for (const endpoint of [historyPath, actorPath, changePath]) {
              for (const actor of [limited, auditOnly, denied]) {
                assert.equal(
                  (await request(endpoint, token(actor))).response.status,
                  403
                );
              }

              const allowed = await request(endpoint, token(orderAuditor));

              assert.equal(allowed.response.status, 200);

              assert.equal(
                allowed.response.headers.get('cache-control'),
                'no-store'
              );

              assert.ok(!JSON.stringify(allowed.body).includes(managerSecret));
            }

            const readHistory = async (path: string, actor = orderAuditor) => {
              const result = await request(path, token(actor));

              assert.equal(result.response.status, 200);
              assert.ok(!JSON.stringify(result.body).includes(managerSecret));

              return (result.body as { data: AdminAuditListResponseDto }).data;
            };

            const history = await readHistory(historyPath);

            assert.equal(history.total, 1);
            assert.equal(history.totalPages, 1);

            assert.deepEqual(
              history.items.map((entry) => entry.id),
              [str(auditIds[0]!)]
            );

            assert.deepEqual(history.availableActions, [
              'order.status.changed',
            ]);

            assert.deepEqual(history.availableSections, ['orders']);

            assert.equal(
              history.earliestCreatedAt,
              getBusinessCalendarDate(now)
            );

            const filteredHistory = await readHistory(
              historyPath +
                '&section=orders&action=order.status.changed&perPage=50'
            );

            assert.equal(filteredHistory.total, 1);

            const nextPage = await readHistory(historyPath + '&page=2');

            assert.equal(nextPage.total, 1);
            assert.equal(nextPage.totalPages, 1);
            assert.deepEqual(nextPage.items, []);

            const globalOrderPath = `/admin/audit?section=orders&entityType=order&entityId=${str(o1)}`;
            const globalHistory = await readHistory(globalOrderPath);

            assert.equal(globalHistory.total, 1);

            assert.deepEqual(
              globalHistory.items.map((entry) => entry.id),
              [str(auditIds[0]!)]
            );

            const authors = (await request(actorPath, token(orderAuditor)))
              .body as { data: AdminAuditActorsResponseDto };

            assert.deepEqual(
              authors.data.items.map((actor) => actor.id),
              [str(a)]
            );

            assert.deepEqual(authors.data.historicalActors ?? [], []);

            const globalAuthors = (
              await request('/admin/audit/actors', token(orderAuditor))
            ).body as { data: AdminAuditActorsResponseDto };

            assert.ok(
              ![
                ...globalAuthors.data.items,
                ...(globalAuthors.data.historicalActors ?? []),
              ].some((actor) => actor.id === str(privateAuthor))
            );

            const privateOwnerOptions = await request(
              `/admin/audit/actors?ownerOptions=true&actorUserId=${str(privateAuthor)}`,
              token(orderAuditor)
            );

            assert.equal(privateOwnerOptions.response.status, 200);

            assert.deepEqual(
              (privateOwnerOptions.body as { data: { items: unknown[] } }).data
                .items,
              []
            );

            for (const [action, auditId] of [
              ['order.comment.created', auditIds[1]!],
              ['order.comment.deleted', auditIds[3]!],
            ] as const) {
              assert.ok(!globalHistory.availableActions.includes(action));

              // A manually supplied private action must not override visibility,
              // even for the platform owner or outside the exact order scope.
              for (const actor of [orderAuditor, admin]) {
                for (const path of [
                  historyPath,
                  globalOrderPath,
                  `/admin/audit?requestId=${str(auditId)}`,
                ]) {
                  const result = await readHistory(
                    path + `&action=${action}`,
                    actor
                  );

                  assert.equal(result.total, 0);
                  assert.equal(result.totalPages, 0);
                  assert.deepEqual(result.items, []);
                  assert.ok(!result.availableActions.includes(action));
                }

                for (const suffix of ['', `?orderId=${str(o1)}`]) {
                  const detail = await request(
                    `/admin/audit/${str(auditId)}${suffix}`,
                    token(actor)
                  );

                  assert.equal(detail.response.status, 404);
                  assert.ok(
                    !JSON.stringify(detail.body).includes(managerSecret)
                  );
                }
              }
            }

            const privateOnlyHistory = await readHistory(
              `/admin/audit?orderId=${str(o3)}`
            );

            assert.equal(privateOnlyHistory.total, 0);
            assert.equal(privateOnlyHistory.totalPages, 0);
            assert.deepEqual(privateOnlyHistory.items, []);
            assert.deepEqual(privateOnlyHistory.availableActions, []);
            assert.deepEqual(privateOnlyHistory.availableSections, []);
            assert.equal(privateOnlyHistory.earliestCreatedAt, null);

            const privateOnlyAuthors = (
              await request(
                `/admin/audit/actors?orderId=${str(o3)}`,
                token(orderAuditor)
              )
            ).body as { data: AdminAuditActorsResponseDto };

            assert.deepEqual(privateOnlyAuthors.data.items, []);
            assert.deepEqual(
              privateOnlyAuthors.data.historicalActors ?? [],
              []
            );

            assert.equal(
              (
                await request(
                  `/admin/audit/${str(auditIds[2]!)}?orderId=${str(o1)}`,
                  token(orderAuditor)
                )
              ).response.status,
              404
            );

            assert.equal(
              (
                await request(
                  actorPath + '&ownerOptions=true',
                  token(orderAuditor)
                )
              ).response.status,
              400
            );

            const hidden = await request(
              '/admin/audit?section=orders',
              token(auditOnly)
            );

            assert.equal(
              (hidden.body as { data: { total: number } }).data.total,
              0
            );

            assert.equal(
              (
                await request(
                  `/admin/audit/${str(auditIds[0]!)}`,
                  token(auditOnly)
                )
              ).response.status,
              404
            );

            const minimal = await request(listPath, token(limited));

            const body = minimal.body as {
              data: Awaited<ReturnType<typeof listAdminOrdersService>>;
            };

            assert.equal(body.data.items[0]?.owner?.canOpen, false);
            assert.equal(body.data.items[0]?.pharmacy.canOpen, false);
            assert.equal(body.data.items[0]?.client.canOpen, false);

            for (const scope of [
              { name: 'owner', parent: a },
              { name: 'pharmacy', parent: a1 },
              { name: 'product', parent: product },
              { name: 'client', parent: c1 },
            ]) {
              for (const [path, extra] of [
                ['/admin/orders', ''],
                ['/admin/orders/options', '&kind=order'],
              ]) {
                const endpoint = `${path}?scope=${scope.name}&scopeId=${str(scope.parent)}${extra}`;

                assert.equal(
                  (await request(endpoint, token(limited))).response.status,
                  403
                );

                assert.equal(
                  (await request(endpoint, token(admin))).response.status,
                  200
                );
              }
            }

            const fixedClientPath = `/admin/orders?scope=client&scopeId=${str(c1)}`;
            const clientResponse = await request(fixedClientPath, token(admin));

            assert.equal(clientResponse.response.status, 200);

            const clientData = (
              clientResponse.body as {
                data: Awaited<ReturnType<typeof listAdminOrdersService>>;
              }
            ).data;

            assert.equal(clientData.total, 3);

            assert.ok(
              clientData.items.every(
                (row) =>
                  row.client.id === str(c1) && row.clientComment === undefined
              )
            );

            for (const suffix of [
              `&clientId=${str(c2)}`,
              `&scopeId=${str(c2)}`,
            ]) {
              assert.equal(
                (await request(fixedClientPath + suffix, token(admin))).response
                  .status,
                400
              );
            }

            assert.equal(
              (
                await request(
                  '/admin/orders?scope=global&scope=owner',
                  token(admin)
                )
              ).response.status,
              400
            );

            assert.equal(
              (
                await request(
                  '/admin/orders?scope=global&orderId=bad',
                  token(admin)
                )
              ).response.status,
              400
            );

            assert.equal(
              (
                await request(
                  `/admin/orders?scope=owner&scopeId=${str(c2)}`,
                  token(admin)
                )
              ).response.status,
              404
            );

            const forged = `scope=global&ownerId=${str(a)}&pharmacyId=${str(b1)}`;

            assert.equal(
              (await request('/admin/orders?' + forged, token(admin))).response
                .status,
              403
            );

            assert.equal(
              (
                await request(
                  '/admin/orders/options?' + forged + '&kind=order',
                  token(admin)
                )
              ).response.status,
              403
            );

            const fixedProductQuery = `scope=product&scopeId=${str(product)}`;

            for (const [path, extra] of [
              ['/admin/orders', ''],
              ['/admin/orders/options', '&kind=order'],
            ]) {
              const endpoint = `${path}?${fixedProductQuery}${extra}`;

              assert.equal(
                (
                  await request(
                    `${endpoint}&ownerId=${str(a)}&pharmacyId=${str(b1)}`,
                    token(admin)
                  )
                ).response.status,
                403
              );

              assert.equal(
                (
                  await request(
                    `${endpoint}&productId=${str(otherProduct)}`,
                    token(admin)
                  )
                ).response.status,
                400
              );

              assert.equal(
                (
                  await request(
                    `${endpoint}&scopeId=${str(otherProduct)}`,
                    token(admin)
                  )
                ).response.status,
                400
              );
            }

            const fixedPharmacyQuery = `scope=pharmacy&scopeId=${str(a1)}`;

            // A caller cannot override the embedded pharmacy via list or
            // options query parameters, even with full Admin permissions.
            for (const endpoint of [
              '/admin/orders?' + fixedPharmacyQuery,
              '/admin/orders/options?' + fixedPharmacyQuery + '&kind=order',
            ]) {
              for (const override of [
                `&pharmacyId=${str(a2)}`,
                `&ownerId=${str(b)}`,
                `&scopeId=${str(b1)}`,
              ]) {
                assert.equal(
                  (await request(endpoint + override, token(admin))).response
                    .status,
                  400
                );
              }
            }

            // Exercise validated HTTP queries as well as the service calls
            // above: foreign selections from either owner remain out of scope.
            for (const foreignOrder of [o3, o4]) {
              const foreignList = await request(
                `/admin/orders?${fixedPharmacyQuery}&orderId=${str(foreignOrder)}`,
                token(admin)
              );

              assert.equal(foreignList.response.status, 200);

              const { data: foreignData } = foreignList.body as {
                data: Awaited<ReturnType<typeof listAdminOrdersService>>;
              };

              assert.equal(foreignData.total, 0);
              assert.deepEqual(foreignData.items, []);

              const foreignOptions = await request(
                `/admin/orders/options?${fixedPharmacyQuery}&kind=order&selectedId=${str(foreignOrder)}`,
                token(admin)
              );

              assert.equal(foreignOptions.response.status, 200);

              const { data: optionsData } = foreignOptions.body as {
                data: Awaited<ReturnType<typeof listAdminOrderOptionsService>>;
              };

              assert.equal(optionsData.selected, null);
              assert.equal(optionsData.total, 2);

              assert.deepEqual(
                optionsData.items.map((entry) => entry.id),
                [str(o2), str(o1)]
              );
            }

            const before = await Order.collection
              .find({ _id: { $in: orderIds } })
              .sort({ _id: 1 })
              .toArray();

            for (const [method, path] of [
              ['GET', '/orders'],
              ['POST', '/orders'],
              ['POST', '/orders/checkout'],
              ['PATCH', `/orders/${str(o1)}`],
              ['PATCH', `/orders/${str(o1)}/status`],
              ['POST', `/orders/${str(o1)}/cancel`],
              ['POST', `/orders/${str(o1)}/comments`],
              ['DELETE', `/orders/${str(o1)}/comments/${str(id())}`],
            ]) {
              assert.equal(
                (await request(path, token(admin), method)).response.status,
                403
              );
            }

            assert.equal(
              (await request('/admin/orders', token(admin), 'POST')).response
                .status,
              404
            );

            assert.deepEqual(
              await Order.collection
                .find({ _id: { $in: orderIds } })
                .sort({ _id: 1 })
                .toArray(),
              before
            );

            // A still-active Admin session must immediately lose access after
            // the individual permission is removed, not only after account
            // or session revocation. Reuse the same bearer throughout.
            const limitedBearer = token(limited);

            await AdminAccess.updateOne(
              { userId: limited },
              { $set: { permissions: [] } }
            );

            for (const endpoint of [listPath, optionsPath, detailPath]) {
              assert.equal(
                (await request(endpoint, limitedBearer)).response.status,
                403
              );
            }

            await AdminAccess.updateOne(
              { userId: limited },
              { $set: { permissions: [ADMIN_PERMISSIONS.orders.view] } }
            );

            assert.equal(
              (await request(listPath, limitedBearer)).response.status,
              200
            );

            await AdminAccess.updateOne(
              { userId: limited },
              { $set: { status: 'revoked' } }
            );

            assert.equal(
              (await request(listPath, token(limited))).response.status,
              403
            );

            await Session.updateOne(
              { _id: sessionIds.get(str(admin)) },
              { $set: { revokedAt: new Date() } }
            );

            assert.equal(
              (await request(optionsPath, token(admin))).response.status,
              401
            );
          } finally {
            await new Promise<void>((resolve, reject) =>
              server.close((error) => (error ? reject(error) : resolve()))
            );
          }
        }
      );

      await t.test(
        'diagnostic executionStats on actual indexes (no synthetic latency threshold)',
        async (subtest) => {
          const scope = await resolveAdminOrderListScope(full, {
            ...productScope,
            ownerId: str(a),
            pharmacyId: str(a1),
          });

          const matches = await buildAdminOrderListMatches(scope);

          const plans = {
            rows: buildAdminOrderRowsPipeline(
              matches.rowsMatch,
              1,
              20,
              matches.productId
            ),

            statistics: buildAdminOrderStatisticsPipeline(
              matches.statisticsMatch,
              matches.productId
            ),

            dates: buildAdminOrderDatesPipeline(matches.datesMatch),

            options: buildAdminOrderOptionPage(
              buildAdminOrderOptionCandidates(
                'client',
                matches.datesMatch,
                str(a),
                'Historical',
                true
              ),
              'client',
              1,
              50
            ),

            productRows: buildAdminOrderRowsPipeline(
              { 'items.productId': product },
              1,
              20,
              product
            ),

            productStatistics: buildAdminOrderStatisticsPipeline(
              { 'items.productId': product },
              product
            ),

            globalRows: buildAdminOrderRowsPipeline({}, 1, 20),
            globalStatistics: buildAdminOrderStatisticsPipeline({}),
            globalDates: buildAdminOrderDatesPipeline({}),

            globalOwnerOptions: buildAdminOrderOptionPage(
              buildAdminOrderOptionCandidates(
                'owner',
                {},
                undefined,
                undefined,
                false
              ),
              'owner',
              1,
              50
            ),
          };

          const indexes = await Order.collection.indexes();

          subtest.diagnostic(
            `Order indexes: ${JSON.stringify(indexes.map(({ name, key }) => ({ name, key })))}`
          );

          for (const [name, pipeline] of Object.entries(plans)) {
            const explain: unknown =
              await Order.aggregate(pipeline).explain('executionStats');

            assert.ok(explain && typeof explain === 'object');

            const summary = summarizeExplain(explain);

            assert.ok(summary.length, `Missing explain diagnostics: ${name}`);
            subtest.diagnostic(`${name}: ${JSON.stringify(summary)}`);
          }
        }
      );
    } finally {
      try {
        if (safeToClean) {
          await Promise.all([
            Order.deleteMany({ _id: { $in: orderIds } }),
            AdminAuditLog.deleteMany({ _id: { $in: auditIds } }),

            Session.deleteMany({
              _id: { $in: Array.from(sessionIds.values()) },
            }),

            AdminAccess.deleteMany({ userId: { $in: adminIds } }),
            Product.deleteMany({ _id: { $in: productIds } }),
            Pharmacy.deleteMany({ _id: { $in: pharmacyIds } }),
            User.deleteMany({ _id: { $in: userIds } }),
          ]);
        }
      } finally {
        await mongoose.disconnect();
      }
    }
  }
);
