import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '../transport/api-error';

import { parseApiResponseData } from './api-response';

import {
  parseAdminOrderListResponse,
  parseAdminOrderOptionsResponse,
} from './admin-order-read-parsers';

//===================================================================

const id = 'a'.repeat(24);
const otherId = 'b'.repeat(24);

//===================================================================

const relation = {
  id: otherId,
  name: 'Historical pharmacy',
  exists: false,
  canOpen: false,
};

//===================================================================

const row = {
  id,
  orderNumber: 'ORD-123',
  createdAt: '2026-12-18T20:00:00.000Z',
  status: 'new',
  createdByType: 'client',
  deliveryMethod: 'pickup',
  paymentMethod: 'cash',
  totalItems: 2,
  totalPrice: 30,
  currency: '₴',
  owner: null,
  pharmacy: relation,
  client: { ...relation, name: 'Walk-in client' },
};

//===================================================================

const statistics = {
  new: { count: 1, amount: 30 },
  in_progress: { count: 2, amount: 10 },
  successful: { count: 0, amount: 0 },
  rejected: { count: 0, amount: 0 },
};

//===================================================================

const list = {
  items: [row],
  page: 1,
  perPage: 20,
  totalPages: 1,
  total: 1,
  statistics,
  earliestCreatedAt: '2026-12-18',
  availableOrderDates: ['2026-12-18', '2026-12-19'],
};

//===================================================================

const option = { id, label: 'ORD-123' };

//===================================================================

const options = {
  items: [option],
  page: 1,
  perPage: 50,
  total: 1,
  totalPages: 1,
  selected: null,
};

//===================================================================

const invalid = (error: unknown) =>
  error instanceof ApiError &&
  error.transportCode === 'INVALID_RESPONSE' &&
  error.payload === undefined;

//===================================================================

test('Admin order rows keep historical identities and strip fields outside the minimal DTO', () => {
  assert.deepEqual(
    parseApiResponseData(
      {
        status: 'success',
        data: {
          ...list,

          items: [
            {
              ...row,
              managerComments: ['internal'],
              pharmacy: { ...relation, iban: 'private' },
              client: { ...row.client, email: 'private' },
            },
          ],
          privateField: true,
        },
      },
      parseAdminOrderListResponse
    ),
    list
  );

  const owner = { ...relation, exists: true, name: 'Owner' };

  const active = {
    ...row,

    owner,
    pharmacy: { ...relation, exists: true, canOpen: true },
    clientComment: 'Customer comment',
    rejectedByType: 'manager',
  };

  assert.deepEqual(
    parseAdminOrderListResponse({ ...list, items: [active] }).items,
    [active]
  );
});

//===================================================================

test('Admin list supports canonical empty pages and independent calendar/statistics', () => {
  const empty = { ...list, items: [], total: 0, totalPages: 0 };

  assert.deepEqual(parseAdminOrderListResponse(empty), empty);

  const noOrders = {
    ...empty,

    statistics: Object.fromEntries(
      Object.keys(statistics).map((status) => [status, { count: 0, amount: 0 }])
    ),

    earliestCreatedAt: null,
    availableOrderDates: [],
  };

  assert.deepEqual(parseAdminOrderListResponse(noOrders), noOrders);
});

//===================================================================

test('Admin product selection preserves historical quantities and mixed unit prices', () => {
  for (const productSelection of [
    {
      productId: id,
      quantity: 2,
      amount: 30,
      unitPrice: 15,
      multipleUnitPrices: false,
    },
    {
      productId: id,
      quantity: 2,
      amount: 30,
      unitPrice: null,
      multipleUnitPrices: true,
    },
  ]) {
    const productRow = { ...row, productSelection };

    assert.deepEqual(
      parseAdminOrderListResponse({ ...list, items: [productRow] }).items,
      [productRow]
    );
  }
});

//===================================================================

test('Admin list rejects invalid row fields, permissions and product selections', () => {
  const productSelection = {
    productId: id,
    quantity: 2,
    amount: 30,
    unitPrice: 15,
    multipleUnitPrices: false,
  };

  for (const patch of [
    { id: 'not-an-id' },
    { orderNumber: ' ' },
    { createdAt: '2026-02-30T20:00:00.000Z' },
    { status: 'pending' },
    { createdByType: 'admin' },
    { paymentMethod: 'card' },
    { deliveryMethod: 'other' },
    { currency: 'UAH' },
    { totalItems: 1.5 },
    { totalItems: 0 },
    { totalPrice: -1 },
    { totalPrice: Infinity },
    { clientComment: null },
    { rejectedByType: 'admin' },
    { owner: undefined },
    { owner: relation },
    { pharmacy: { ...relation, canOpen: true } },
    { client: { ...relation, exists: 'false' } },
    { client: { ...relation, photoUrl: null } },
    { productSelection: { ...productSelection, quantity: 0 } },
    { productSelection: { ...productSelection, amount: -1 } },
    { productSelection: { ...productSelection, unitPrice: null } },
    { productSelection: { ...productSelection, multipleUnitPrices: true } },
  ]) {
    assert.throws(
      () =>
        parseAdminOrderListResponse({ ...list, items: [{ ...row, ...patch }] }),

      invalid,
      JSON.stringify(patch)
    );
  }
});

//===================================================================

test('Admin list rejects invalid pagination, statistics and calendar contracts', () => {
  for (const patch of [
    { items: undefined },
    { page: 2 },
    { perPage: 10 },
    { totalPages: 3 },
    { items: [row, { ...row, id: id.toUpperCase() }], total: 2 },
    { total: 4 },
    { statistics: { ...statistics, rejected: undefined } },
    { statistics: { ...statistics, new: { count: -1, amount: 0 } } },
    { statistics: { ...statistics, new: { count: 0, amount: NaN } } },
    { earliestCreatedAt: null },
    { availableOrderDates: ['2026-12-18', '2026-02-30'] },
    { availableOrderDates: ['2026-12-18', '2026-12-18'] },
    { availableOrderDates: ['2026-12-19', '2026-12-18'] },
    { earliestCreatedAt: '2026-12-17' },
    { items: [], total: 0, totalPages: 1 },
  ]) {
    assert.throws(
      () => parseAdminOrderListResponse({ ...list, ...patch }),
      invalid,
      JSON.stringify(patch)
    );
  }
});

//===================================================================

test('Admin options keep restored identities independent of results and strip private fields', () => {
  const selected = { id: otherId, label: 'Selected', photoUrl: '/photo' };

  assert.deepEqual(
    parseAdminOrderOptionsResponse({
      ...options,

      items: [{ ...option, email: 'private' }],
      selected: { ...selected, privateField: true },
    }),

    { ...options, selected }
  );

  const empty = { ...options, items: [], total: 0, totalPages: 0, selected };

  assert.deepEqual(parseAdminOrderOptionsResponse(empty), empty);

  assert.deepEqual(
    parseAdminOrderOptionsResponse({ ...options, selected: option }),
    { ...options, selected: option }
  );
});

//===================================================================

test('Admin options reject malformed candidates, selected identity and paging', () => {
  for (const patch of [
    { perPage: 51 },
    { perPage: 0 },
    { selected: undefined },
    { selected: { ...option, id: 'bad' } },
    { selected: { ...option, label: '' } },
    { items: [{ ...option, photoUrl: 1 }] },
    { items: [{ ...option, photoUrl: 'x'.repeat(4097) }] },
    { items: [option, { ...option, id: id.toUpperCase() }], total: 2 },
    { items: [], total: 0, totalPages: 1 },
  ]) {
    assert.throws(
      () => parseAdminOrderOptionsResponse({ ...options, ...patch }),

      invalid,
      JSON.stringify(patch)
    );
  }
});
