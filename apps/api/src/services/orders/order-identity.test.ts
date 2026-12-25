import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose, { Types, type PipelineStage } from 'mongoose';

import type { HttpError } from '../../types/http/errors';
import { Order } from '../../models/orders/order.model';
import { User } from '../../models/accounts/user.model';
import { Product } from '../../models/catalog/product.model';

import { getAdminProductSalesService } from '../admin/catalog/admin-product-sales.service';

import { getOrderByIdService, getOrdersService } from './order-query.service';
import { checkoutOrderService } from './order-checkout.service';
import { createManagerOrderService } from './order-manager-orders.service';

import {
  updateOrderDetailsService,
  updateOrderStatusService,
} from './order-mutations.service';

import {
  getOrderManagerCommentsService,
  createOrderManagerCommentService,
  deleteOrderManagerCommentService,
} from './order-comments.service';

import {
  getOrderSalesStatisticsService,
  getOrderSalesStatisticsForPharmaciesService,
} from './order-sales-statistics.service';

//===================================================================

async function assertInvalidOrderIdIsNotFound(
  role: 'client' | 'pharmacy'
): Promise<void> {
  await assert.rejects(
    () =>
      getOrderByIdService('507f1f77bcf86cd799439011', 'not-an-order-id', role),

    (error: unknown) => {
      const httpError = error as HttpError;

      assert.equal(httpError.status, 404);
      assert.equal(httpError.message, 'Order was not found');

      return true;
    }
  );
}

//===================================================================

test('invalid client order id is rejected before any fallback lookup', async () => {
  await assertInvalidOrderIdIsNotFound('client');
});

//===================================================================

test('invalid pharmacy order id is rejected instead of resolving the latest pharmacy order', async () => {
  await assertInvalidOrderIdIsNotFound('pharmacy');
});

//===================================================================

test('invalid order IDs are rejected before comment and mutation database access', async (t) => {
  const id = '507f1f77bcf86cd799439011';
  const invalidId = 'not-an-order-id';
  const owner = { id, role: 'pharmacy' as const };
  const client = { id, role: 'client' as const };

  const session = t.mock.method(mongoose, 'startSession', () => {
    assert.fail('Invalid order ID must be rejected before database access');
  });

  const operations = [
    () =>
      updateOrderDetailsService(owner, invalidId, { paymentMethod: 'cash' }),

    () => updateOrderStatusService(owner, invalidId, { status: 'in_progress' }),
    () => updateOrderStatusService(client, invalidId, { status: 'rejected' }),

    () =>
      getOrderManagerCommentsService(owner, invalidId, { page: 1, perPage: 5 }),

    () =>
      createOrderManagerCommentService(owner, invalidId, {
        text: 'Private note',
        clientRequestId: '047f6380-56b4-4b49-b9ce-6b687559dd0b',
      }),

    () => deleteOrderManagerCommentService(owner, invalidId, id),
  ];

  for (const operation of operations) {
    await assert.rejects(operation, (error: unknown) => {
      assert.equal((error as HttpError).status, 404);

      return true;
    });
  }

  assert.equal(session.mock.callCount(), 0);
});

//===================================================================

test('Admin and missing roles cannot use legacy order services before any session or lookup', async (t) => {
  const id = '507f1f77bcf86cd799439011';
  const actor = { id, role: 'admin' as const };

  const unexpectedDatabaseAccess = (): never => {
    assert.fail('Role must be rejected before database access');
  };

  const session = t.mock.method(
    mongoose,
    'startSession',
    unexpectedDatabaseAccess
  );

  const findOne = t.mock.method(Order, 'findOne', unexpectedDatabaseAccess);
  const findById = t.mock.method(Order, 'findById', unexpectedDatabaseAccess);

  const count = t.mock.method(
    Order,
    'countDocuments',
    unexpectedDatabaseAccess
  );

  const aggregate = t.mock.method(Order, 'aggregate', unexpectedDatabaseAccess);

  const operations: Array<() => Promise<unknown>> = [
    () =>
      checkoutOrderService(actor, {
        pharmacyId: id,
        expectedCartRevision: 0,
        groupFingerprint: 'test',
        paymentMethod: 'cash',
        deliveryMethod: 'pickup',
      }),

    () =>
      createManagerOrderService(actor, {
        clientRequestId: '047f6380-56b4-4b49-b9ce-6b687559dd0b',
        clientId: id,
        items: [{ productOfferId: id, quantity: 1 }],
        paymentMethod: 'cash',
        deliveryMethod: 'pickup',
        comment: '',
      }),

    () => updateOrderDetailsService(actor, id, { paymentMethod: 'cash' }),
    () => updateOrderStatusService(actor, id, { status: 'in_progress' }),
    () => updateOrderStatusService(actor, id, { status: 'successful' }),

    () =>
      updateOrderStatusService(actor, id, {
        status: 'rejected',
        rejectionReason: 'Forbidden cancellation attempt',
      }),

    () => getOrderManagerCommentsService(actor, id, { page: 1, perPage: 5 }),

    () =>
      createOrderManagerCommentService(actor, id, {
        text: 'Forbidden comment',
        clientRequestId: '047f6380-56b4-4b49-b9ce-6b687559dd0b',
      }),

    () => deleteOrderManagerCommentService(actor, id, id),
    () => getOrdersService(id, { page: 1, perPage: 20 }, 'admin'),
    () => getOrderByIdService(id, id, 'admin'),
    () => getOrderSalesStatisticsService(id, { groupBy: 'month' }, 'admin'),
    () => getOrdersService(id, { page: 1, perPage: 20 }, undefined),
    () => getOrderByIdService(id, id, undefined),
    () => getOrderSalesStatisticsService(id, { groupBy: 'month' }, undefined),
  ];

  for (const operation of operations) {
    await assert.rejects(operation, (error: unknown) => {
      assert.equal((error as HttpError).status, 403);

      return true;
    });
  }

  for (const method of [session, findOne, findById, count, aggregate]) {
    assert.equal(method.mock.callCount(), 0);
  }
});

//===================================================================

test('client order calendar uses authenticated ObjectId and selected pharmacy, not table filters or pagination', async (t) => {
  const clientId = new Types.ObjectId();
  const pharmacyId = new Types.ObjectId();
  const dates = [{ _id: '2026-12-12' }, { _id: '2026-12-16' }];
  const dateMatches: unknown[] = [];

  t.mock.method(Order, 'aggregate', async (pipeline: PipelineStage[]) => {
    const group = pipeline.find((stage) => '$group' in stage);

    if (group && '$group' in group && typeof group.$group._id === 'object') {
      dateMatches.push(pipeline[0]);

      assert.deepEqual(group.$group._id, {
        $dateToString: {
          format: '%Y-%m-%d',
          date: '$createdAt',
          timezone: 'Europe/Kyiv',
        },
      });

      return dates;
    }

    return [];
  });

  t.mock.method(Order, 'countDocuments', () => {
    assert.fail('The grouped statistics provide the exact total');
  });

  t.mock.method(Order, 'distinct', async () => []);

  t.mock.method(Order, 'find', () => {
    assert.fail('An empty scoped result does not require a page read');
  });

  t.mock.method(User, 'find', () => {
    assert.fail('An empty page does not require client identity reads');
  });

  const result = await getOrdersService(
    clientId.toString(),

    {
      page: 3,
      perPage: 50,
      pharmacyId: pharmacyId.toString(),
      dateFrom: '2026-12-13',
      dateTo: '2026-12-14',
      status: 'successful',
      paymentMethod: 'cash',
      orderNumber: 'other',
    },
    'client'
  );

  assert.deepEqual(dateMatches, [{ $match: { userId: clientId, pharmacyId } }]);
  assert.equal(result.total, 0);
  assert.equal(result.earliestCreatedAt, '2026-12-12');
  assert.deepEqual(result.availableOrderDates, ['2026-12-12', '2026-12-16']);

  await getOrdersService(
    clientId.toString(),
    { page: 1, perPage: 20 },
    'client'
  );

  assert.deepEqual(dateMatches[1], { $match: { userId: clientId } });

  await assert.rejects(
    () =>
      getOrdersService(
        clientId.toString(),

        {
          page: 1,
          perPage: 20,
          clientId: new Types.ObjectId().toString(),
        },
        'client'
      ),

    (error: unknown) => (error as HttpError).status === 403
  );
});

//===================================================================

test('sales range protection rejects oversized requests before aggregation or zero filling', async (t) => {
  const id = '507f1f77bcf86cd799439011';

  t.mock.method(Order, 'aggregate', () => {
    assert.fail('Invalid sales periods must not reach MongoDB');
  });

  t.mock.method(Product, 'findById', () => {
    assert.fail('Invalid Admin product periods must not reach MongoDB');
  });

  for (const groupBy of ['day', 'month'] as const) {
    const query = { dateFrom: '2024-01-01', dateTo: '2025-01-01', groupBy };

    for (const scope of [[], [id], null]) {
      await assert.rejects(
        () => getOrderSalesStatisticsForPharmaciesService(scope, query, id),

        (error: unknown) => {
          const result = error as HttpError;

          assert.equal(result.status, 400);

          assert.deepEqual(result.details?.dateTo, [
            'Sales period must contain at most 366 calendar days.',
          ]);

          return true;
        }
      );
    }

    await assert.rejects(
      () => getAdminProductSalesService(id, query),
      (error: unknown) => (error as HttpError).status === 400
    );
  }

  const valid = await getOrderSalesStatisticsForPharmaciesService([], {
    dateFrom: '2024-01-01',
    dateTo: '2024-12-31',
    groupBy: 'day',
  });

  assert.equal(valid.points.length, 366);
  assert.equal(valid.points[0]?.key, '2024-01-01');
  assert.equal(valid.points[365]?.key, '2024-12-31');

  // A valid rolling 366-day interval can span 13 calendar months.
  // Keep zero-filled month grouping bounded without imposing a 12-month cap.
  const monthly = await getOrderSalesStatisticsForPharmaciesService([], {
    dateFrom: '2025-03-30',
    dateTo: '2026-03-30',
    groupBy: 'month',
  });

  assert.deepEqual(
    monthly.points.map(({ key }) => key),
    [
      '2025-03',
      '2025-04',
      '2025-05',
      '2025-06',
      '2025-07',
      '2025-08',
      '2025-09',
      '2025-10',
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
      '2026-03',
    ]
  );

  assert.deepEqual(monthly.categories, []);

  assert.ok(
    monthly.points.every(({ values }) => Object.keys(values).length === 0)
  );
});
