import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '@e-pharmacy/api-client/transport';

import {
  DEFAULT_ACTIVITY_URL_STATE,
  getAdminAuditChangeTone,
  getAuditOrderStatusPresentation,
} from '@e-pharmacy/validation/audit';

import {
  getOrderActivityRecords,
  filterOrderActivityRecords,
} from './order-activity-history';

import {
  getOrderProductSelection,
  normalizePharmacyOrder,
  normalizePharmacyOrderDetails,
  normalizePharmacyOrderManagerCommentsResponse,
  normalizePharmacyOrdersResponse,
} from './orders';

//===================================================================

function validOrder() {
  return {
    id: '507f1f77bcf86cd799439011',
    orderNumber: 'ORD-1001',
    createdAt: '2026-08-12T10:00:00.000Z',
    pharmacyId: '507f1f77bcf86cd799439014',
    pharmacyName: 'Health Pharmacy',
    clientId: '507f1f77bcf86cd799439015',
    clientName: 'Natalia',
    paymentMethod: 'cash',
    delivery: { method: 'pickup' },
    status: 'new',
    createdByType: 'client',
    totalItems: 2,
    totalPrice: 200,
    managerCommentsCount: 0,

    items: [
      {
        id: '507f1f77bcf86cd799439016',
        productId: '507f1f77bcf86cd799439013',
        productOfferId: '507f1f77bcf86cd799439012',
        name: 'Aspirin',
        article: 'ASP-100',

        category: {
          id: '507f1f77bcf86cd799439099',
          name: 'Medicine',
          slug: 'medicine',
        },

        quantity: 2,
        unitPrice: 100,
        totalPrice: 200,
        availableQuantity: 5,
      },
    ],

    statusHistory: [
      {
        status: 'new',
        changedAt: '2026-08-12T10:00:00.000Z',
        changedBy: '507f1f77bcf86cd799439015',
      },
    ],
    activityHistory: [],
  };
}

//===================================================================

function isInvalidResponse(error: unknown): boolean {
  return (
    error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );
}

//===================================================================

test('pharmacy order parser rejects invalid transactional defaults', () => {
  const order = validOrder();
  assert.equal(normalizePharmacyOrder(order).paymentMethod, 'cash');

  for (const invalid of [
    { ...order, paymentMethod: 'unknown' },
    { ...order, status: 'unknown' },
    { ...order, id: 'bad-id' },
    { ...order, createdAt: '2026-08-12' },
    { ...order, totalItems: 1 },
    { ...order, totalPrice: 199 },
    { ...order, items: [{ ...order.items[0], quantity: 1.5 }] },
    { ...order, items: [{ ...order.items[0], quantity: -1 }] },
    { ...order, items: [{ ...order.items[0], totalPrice: 0 }] },
  ]) {
    assert.throws(() => normalizePharmacyOrder(invalid), isInvalidResponse);
  }
});

//===================================================================

test('related order rows sum every historical line of the selected product', () => {
  const order = normalizePharmacyOrder(validOrder());
  const first = order.items[0]!;
  const second = { ...first, quantity: 3, unitPrice: 40, totalPrice: 120 };

  const other = {
    ...first,
    productId: '507f1f77bcf86cd799439099',
    quantity: 1,
    unitPrice: 50,
    totalPrice: 50,
  };

  const items = [first, second, other];

  assert.deepEqual(getOrderProductSelection(items, first.productId), {
    unitPrice: null,
    quantity: 5,
    amount: 320,
  });

  assert.deepEqual(getOrderProductSelection(items, other.productId), {
    unitPrice: 50,
    quantity: 1,
    amount: 50,
  });

  assert.deepEqual(
    getOrderProductSelection(
      [first, { ...first, quantity: 3, totalPrice: 300 }, other],
      first.productId
    ),
    { unitPrice: 100, quantity: 5, amount: 500 }
  );

  assert.equal(getOrderProductSelection(items, order.id), undefined);
  assert.equal(getOrderProductSelection([], first.productId), undefined);
});

//===================================================================

test('pharmacy order details reject malformed nested history and bank data', () => {
  const order = validOrder();
  assert.equal(normalizePharmacyOrderDetails(order)?.status, 'new');

  assert.throws(
    () =>
      normalizePharmacyOrderDetails({
        ...order,
        statusHistory: [{ ...order.statusHistory[0], changedAt: 'invalid' }],
      }),
    isInvalidResponse
  );

  assert.throws(
    () =>
      normalizePharmacyOrderDetails({
        ...order,
        bankDetails: { iban: 'UA00' },
      }),
    isInvalidResponse
  );
});

//===================================================================

test('pharmacy orders response rejects malformed statistics instead of using zero defaults', () => {
  const statistics = {
    new: { count: 1, amount: 200 },
    in_progress: { count: 0, amount: 0 },
    successful: { count: 0, amount: 0 },
    rejected: { count: 0, amount: 0 },
  };

  const response = {
    items: [validOrder()],
    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    statistics,
    earliestCreatedAt: '2026-08-12',
  };

  assert.equal(
    normalizePharmacyOrdersResponse(response).statistics.new.count,
    1
  );

  assert.throws(
    () =>
      normalizePharmacyOrdersResponse({
        ...response,
        statistics: { ...statistics, successful: undefined },
      }),
    isInvalidResponse
  );

  assert.throws(
    () =>
      normalizePharmacyOrdersResponse({
        ...response,
        statistics: {
          ...statistics,
          successful: { count: -1, amount: 0 },
        },
      }),
    isInvalidResponse
  );

  for (const earliestCreatedAt of [undefined, '', '2026-99-99', 123]) {
    assert.throws(
      () =>
        normalizePharmacyOrdersResponse({
          ...response,
          earliestCreatedAt,
        }),
      isInvalidResponse
    );
  }

  assert.equal(
    normalizePharmacyOrdersResponse({
      ...response,
      items: [],
      total: 0,
      totalPages: 0,
      earliestCreatedAt: null,
    }).earliestCreatedAt,
    null
  );
});

//===================================================================

test('order comment parser requires the author snapshot', () => {
  const comment = {
    id: '507f1f77bcf86cd799439017',
    text: 'Internal note',
    createdAt: '2026-08-12T10:05:00.000Z',
    createdBy: '507f1f77bcf86cd799439018',
    author: {
      userId: '507f1f77bcf86cd799439018',
      displayName: 'Manager Alice',
    },
  };

  const response = normalizePharmacyOrderManagerCommentsResponse({
    items: [comment],
    page: 1,
    perPage: 10,
    total: 1,
    totalPages: 1,
  });

  assert.equal(response.items[0]?.author.displayName, 'Manager Alice');

  assert.throws(
    () =>
      normalizePharmacyOrderManagerCommentsResponse({
        items: [{ ...comment, author: undefined }],
        page: 1,
        perPage: 10,
        total: 1,
        totalPages: 1,
      }),
    isInvalidResponse
  );
});

//===================================================================

test('existing order history projects real actors, recorded quantity and price changes, and known status transitions', () => {
  const raw = validOrder();
  const actorId = raw.clientId;

  const order = normalizePharmacyOrderDetails({
    ...raw,
    status: 'rejected',
    rejectedByType: 'client',
    rejectionReason: 'No longer needed',

    statusHistory: [
      ...raw.statusHistory,
      {
        status: 'in_progress',
        changedBy: actorId,
        changedAt: '2026-08-12T11:00:00.000Z',
      },
      {
        status: 'rejected',
        changedBy: actorId,
        changedAt: '2026-08-13T12:00:00.000Z',
      },
    ],

    activityHistory: [
      {
        type: 'quantity_increased',
        occurredAt: '2026-08-12T11:30:00.000Z',
        changedBy: actorId,
        productId: raw.items[0]!.productId,
        productOfferId: raw.items[0]!.productOfferId,
        productName: 'Aspirin',
        previousQuantity: 1,
        quantity: 2,
        quantityDelta: 1,
        previousUnitPrice: 90,
        unitPrice: 100,
      },
    ],
  });

  assert.ok(order, 'Expected the valid order fixture to produce order details');

  const records = getOrderActivityRecords(order, (id) => `Account ${id}`);

  assert.equal(records.length, 4);
  assert.equal(records[0]?.statusBefore, 'in_progress');
  assert.match(records[0]?.reason ?? '', /No longer needed/);
  assert.equal(getAdminAuditChangeTone(records[0]!), 'danger');
  assert.equal(getAdminAuditChangeTone(records[2]!), 'pending');

  // The table and Before / After badges use the same order status contract.
  for (const [status, label, tone] of [
    ['new', 'New', 'info'],
    ['in_progress', 'In progress', 'pending'],
    ['successful', 'Successful', 'success'],
    ['rejected', 'Rejected', 'danger'],
  ] as const) {
    assert.deepEqual(getAuditOrderStatusPresentation(status), { label, tone });

    assert.equal(
      getAdminAuditChangeTone({
        action: 'order.status.changed',
        statusAfter: status,
      }),
      tone
    );
  }

  assert.equal(getAuditOrderStatusPresentation('active'), null);
  assert.equal(getAuditOrderStatusPresentation('constructor'), null);
  assert.equal(records[3]?.statusBefore, undefined);
  assert.deepEqual(records[1]?.before, { quantity: 1, unitPrice: 90 });
  assert.deepEqual(records[1]?.after, { quantity: 2, unitPrice: 100 });

  assert.ok(
    records.every(
      (item) =>
        item.requestId === '' &&
        item.entityId === order.id &&
        item.actorUserId === actorId
    )
  );

  assert.equal(
    filterOrderActivityRecords(records, {
      ...DEFAULT_ACTIVITY_URL_STATE,
      dateFrom: '2026-08-13',
    }).length,
    1
  );

  assert.equal(
    filterOrderActivityRecords(records, {
      ...DEFAULT_ACTIVITY_URL_STATE,
      action: 'order.quantity.increased',
    }).length,
    1
  );

  assert.equal(
    filterOrderActivityRecords(records, {
      ...DEFAULT_ACTIVITY_URL_STATE,
      employeeUserId: raw.pharmacyId,
    }).length,
    0
  );
});
