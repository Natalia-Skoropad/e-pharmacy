import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';

import type { HttpError } from '../../types/http/errors';
import { Order } from '../../models/orders/order.model';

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

import { getOrderSalesStatisticsService } from './order-sales-statistics.service';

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
