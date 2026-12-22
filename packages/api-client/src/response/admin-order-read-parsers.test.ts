import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '../transport/api-error';

import { parseApiResponseData } from './api-response';

import {
  parseAdminOrderDetailResponse,
  parseAdminOrderDeliveryResponse,
  parseAdminOrderPaymentResponse,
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
    {
      productSelection,
      clientComment: 'Unexpected product registry comment',
    },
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

//===================================================================

const detailLine = {
  id: 'c'.repeat(24),
  productId: otherId,
  name: 'Historical product',
  article: 'OLD-ARTICLE',
  imageUrl: '/old-photo',
  rating: 4.5,
  reviewsCount: 2,
  category: { name: 'Old category', slug: 'old-category', icon: 'pill' },
  quantity: 2,
  unitPrice: 11,
  totalPrice: 21,
  exists: false,
  canOpen: false,
};

const detail = {
  ...row,
  items: [detailLine],
};

//===================================================================

test('Admin detail keeps historical snapshots, duplicate products and legacy line keys; strips private fields at every level', () => {
  const legacy = {
    ...detailLine,
    id: `${id}-line-2`,
    rating: 0,
    reviewsCount: 0,
    exists: true,
    canOpen: true,
  };

  const rejected = {
    ...detail,
    status: 'rejected',
    rejectedByType: 'manager',
    rejectionReason: 'Historical reason',
    rejectionReasonCode: 'other',
    rejectedAt: '2026-12-19T00:00:00.000Z',
    items: [detailLine, legacy],
  };

  assert.deepEqual(
    parseAdminOrderDetailResponse({
      ...rejected,

      id: id.toUpperCase(),
      productSelection: null,
      managerComment: 'private',
      bankDetails: { private: true },
      delivery: { phone: 'private' },
      client: { ...row.client, email: 'private' },

      items: [
        {
          ...detailLine,
          id: detailLine.id.toUpperCase(),
          productId: detailLine.productId.toUpperCase(),
          category: { ...detailLine.category, internal: 'private' },
          productOfferId: id,
          stock: 99,
          currentPrice: 999,
        },
        legacy,
      ],
    }),
    rejected
  );

  const legacyLine = {
    ...detailLine,
    category: undefined,
    rating: undefined,
    reviewsCount: undefined,
  };

  const parsedLegacy = parseAdminOrderDetailResponse({
    ...detail,
    items: [legacyLine],
  }).items[0];

  assert.equal(parsedLegacy?.category, undefined);
  assert.equal(parsedLegacy?.rating, undefined);
  assert.equal(parsedLegacy?.reviewsCount, undefined);
});

//===================================================================

test('Admin detail fails closed on invalid lines, permissions, rejection metadata and duplicate keys', () => {
  for (const patch of [
    { items: null },
    { items: [] },
    { items: [detailLine, { ...detailLine, id: detailLine.id.toUpperCase() }] },
    { id: 'invalid' },
    { rejectionReason: 'unexpected' },
    { status: 'rejected', rejectionReasonCode: 42 },
    { status: 'rejected', rejectedAt: 'invalid' },
    { pharmacy: { ...relation, canOpen: true } },
  ]) {
    assert.throws(
      () => parseAdminOrderDetailResponse({ ...detail, ...patch }),
      invalid
    );
  }

  for (const patch of [
    { id: `${otherId}-line-1` },
    { id: `${id}-line-2` },
    { productId: 'invalid' },
    { name: '' },
    { article: null },
    { imageUrl: 42 },
    { rating: -1 },
    { rating: 5.1 },
    { rating: NaN },
    { rating: '4.5' },
    { reviewsCount: -1 },
    { reviewsCount: 1.5 },
    { reviewsCount: Infinity },
    { reviewsCount: '2' },
    { quantity: 0 },
    { quantity: 1.5 },
    { unitPrice: -1 },
    { totalPrice: Infinity },
    { exists: false, canOpen: true },
    { canOpen: 'true' },
    { category: { name: 'No slug' } },
    { category: { ...detailLine.category, id: 'invalid' } },
    { category: { ...detailLine.category, icon: 1 } },
  ]) {
    assert.throws(
      () =>
        parseAdminOrderDetailResponse({
          ...detail,
          items: [{ ...detailLine, ...patch }],
        }),
      invalid
    );
  }
});

//===================================================================

test('Admin method parsers preserve only applicable snapshot fields and reject invalid states', () => {
  assert.deepEqual(
    parseAdminOrderDeliveryResponse({
      id,
      method: 'postal_delivery',

      recipient: {
        name: 'Saved name',
        address: 'Saved address',
        private: 'SECRET',
      },

      private: 'SECRET',
    }),
    {
      id,
      method: 'postal_delivery',
      recipient: { name: 'Saved name', address: 'Saved address' },
    }
  );

  assert.deepEqual(
    parseAdminOrderDeliveryResponse({ id, method: 'pickup', pickup: {} }),
    { id, method: 'pickup', pickup: {} }
  );

  for (const value of [
    { id, method: 'pickup', recipient: {}, pickup: {} },
    { id, method: 'postal_delivery', recipient: { phone: 123 } },
    { id, method: 'postal_delivery', recipient: {}, pickup: {} },
    { id, method: 'postal_delivery' },
  ])
    assert.throws(() => parseAdminOrderDeliveryResponse(value), ApiError);

  const bank = {
    id,
    method: 'bank_transfer',
    bankDetailsState: 'available',
    bankDetails: { iban: 'SAVED', private: 'SECRET' },
  };

  assert.deepEqual(parseAdminOrderPaymentResponse(bank), {
    ...bank,
    bankDetails: { iban: 'SAVED' },
  });

  for (const bankDetailsState of ['restricted', 'unavailable'])
    assert.deepEqual(
      parseAdminOrderPaymentResponse({
        id,
        method: 'bank_transfer',
        bankDetailsState,
      }),

      { id, method: 'bank_transfer', bankDetailsState }
    );

  assert.deepEqual(
    parseAdminOrderPaymentResponse({
      id,
      method: 'cash',
      bankDetailsState: 'not_applicable',
    }),

    { id, method: 'cash', bankDetailsState: 'not_applicable' }
  );

  for (const invalid of [
    { ...bank, bankDetailsState: 'restricted' },
    { ...bank, method: 'cash' },
    { ...bank, bankDetails: {} },
    { ...bank, bankDetails: { iban: 42 } },
    { id, method: 'cash', bankDetailsState: 'restricted' },
    { id, method: 'bank_transfer', bankDetailsState: 'available' },
    { id, method: 'bank_transfer', bankDetailsState: 'not_applicable' },
  ])
    assert.throws(() => parseAdminOrderPaymentResponse(invalid), ApiError);
});
