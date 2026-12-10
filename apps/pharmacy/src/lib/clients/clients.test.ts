import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '@e-pharmacy/api-client/transport';

import {
  normalizePharmacyClient,
  normalizePharmacyClientProductsResponse,
  normalizePharmacyClientsResponse,
} from './clients';

//===================================================================

function isInvalidResponse(error: unknown): boolean {
  return (
    error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );
}

//===================================================================

function validClient() {
  return {
    id: '507f1f77bcf86cd799439011',
    photoUrl: null,
    firstOrderAt: '2026-08-12T10:00:00.000Z',
    name: 'Natalia',
    email: 'user@example.com',
    phone: '+380501234567',
    address: 'Main Street',
    successfulOrdersCount: 2,
    successfulOrdersAmount: 500,
    status: 'active',
    isDefault: false,
  };
}

//===================================================================

test('pharmacy client parser rejects missing or malformed authoritative fields', () => {
  assert.equal(normalizePharmacyClient(validClient()).status, 'active');

  for (const invalid of [
    { ...validClient(), status: undefined },
    { ...validClient(), status: 'unknown' },
    { ...validClient(), name: '' },
    { ...validClient(), firstOrderAt: '2026-08-12' },
    { ...validClient(), successfulOrdersCount: -1 },
    { ...validClient(), successfulOrdersAmount: Number.NaN },
  ]) {
    assert.throws(() => normalizePharmacyClient(invalid), isInvalidResponse);
  }
});

//===================================================================

test('pharmacy clients response rejects malformed rows and earliest date', () => {
  const response = {
    items: [validClient()],
    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    earliestCreatedAt: '2026-08-12',
    statistics: { total: 1, repeat: 1, active: 1, blocked: 0 },
  };

  assert.equal(normalizePharmacyClientsResponse(response).total, 1);

  assert.throws(
    () =>
      normalizePharmacyClientsResponse({
        ...response,
        items: [{ ...validClient(), status: undefined }],
      }),

    isInvalidResponse
  );

  assert.throws(
    () =>
      normalizePharmacyClientsResponse({
        ...response,
        earliestCreatedAt: '12/08/2026',
      }),

    isInvalidResponse
  );

  assert.throws(
    () =>
      normalizePharmacyClientsResponse({
        ...response,
        statistics: { ...response.statistics, repeat: -1 },
      }),

    isInvalidResponse
  );
});

//===================================================================

test('purchased product response rejects invalid quantities and dates', () => {
  const item = {
    id: '507f1f77bcf86cd799439013',
    firstOrderDate: '2026-08-12T10:00:00.000Z',
    productId: '507f1f77bcf86cd799439013',
    photoUrl: null,
    article: 'ASP-100',
    name: 'Aspirin',

    category: {
      id: '507f1f77bcf86cd799439099',
      name: 'Medicine',
      slug: 'medicine',
    },

    quantity: 2,
    totalAmount: 200,
    ordersCount: 2,
    currentProductExists: true,
    currentStatus: 'active',
  };

  const response = {
    items: [item],
    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    earliestCreatedAt: '2026-08-12',
    availableFirstOrderDates: ['2026-08-12'],
  };

  assert.equal(normalizePharmacyClientProductsResponse(response).total, 1);

  assert.equal(
    normalizePharmacyClientProductsResponse({
      ...response,
      items: [{ ...item, hasUnpublishedChanges: true }],
    }).items[0]?.hasUnpublishedChanges,
    true
  );

  assert.throws(
    () =>
      normalizePharmacyClientProductsResponse({
        ...response,
        items: [{ ...item, hasUnpublishedChanges: 'true' }],
      }),
    isInvalidResponse
  );

  assert.deepEqual(
    normalizePharmacyClientProductsResponse({
      ...response,
      availableFirstOrderDates: ['2026-08-12', '2026-08-10', '2026-08-12'],
    }).availableFirstOrderDates,
    ['2026-08-10', '2026-08-12']
  );

  for (const availableFirstOrderDates of [
    undefined,
    ['2026-08-12', 'not-a-calendar-date'],
    ['2026-02-31'],
  ]) {
    assert.throws(
      () =>
        normalizePharmacyClientProductsResponse({
          ...response,
          availableFirstOrderDates,
        }),

      isInvalidResponse
    );
  }

  assert.throws(
    () =>
      normalizePharmacyClientProductsResponse({
        ...response,
        items: [{ ...item, quantity: 0 }],
      }),

    isInvalidResponse
  );

  assert.throws(
    () =>
      normalizePharmacyClientProductsResponse({
        ...response,
        items: [{ ...item, ordersCount: 0 }],
      }),

    isInvalidResponse
  );

  assert.throws(
    () =>
      normalizePharmacyClientProductsResponse({
        ...response,
        items: [{ ...item, firstOrderDate: '2026-08-12' }],
      }),

    isInvalidResponse
  );

  const deletedProduct = {
    ...item,
    currentProductExists: false,
    currentStatus: null,
  };

  assert.equal(
    normalizePharmacyClientProductsResponse({
      ...response,
      items: [deletedProduct],
    }).items[0]?.currentStatus,
    null
  );

  assert.throws(
    () =>
      normalizePharmacyClientProductsResponse({
        ...response,
        items: [{ ...item, currentProductExists: false }],
      }),

    isInvalidResponse
  );
});
