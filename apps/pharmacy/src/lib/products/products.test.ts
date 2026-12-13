import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '@e-pharmacy/api-client/transport';

import {
  normalizeAllProductStatisticsResponse,
  normalizePharmacyProductsResponse,
} from './products';

//===================================================================

const PHARMACY_ID = '507f1f77bcf86cd799439014';

//===================================================================

function isInvalidResponse(error: unknown): boolean {
  return (
    error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );
}

//===================================================================

function validProduct() {
  return {
    id: '507f1f77bcf86cd799439013',
    name: 'Aspirin',
    publicSlugId: 'aspirin-pr507f1f77bcf86cd799439013',
    article: 'ASP-100',

    category: {
      id: '507f1f77bcf86cd799439099',
      name: 'Medicine',
      slug: 'medicine',
    },

    status: 'active',
    price: 100,
    foundInPharmaciesCount: 1,
    availableInPharmaciesCount: 1,
    inStock: true,
    rating: 0,
    reviewsCount: 0,
    isFavorite: false,
    createdAt: '2026-08-10T10:00:00.000Z',
    updatedAt: '2026-08-12T10:00:00.000Z',

    offers: [
      {
        id: '507f1f77bcf86cd799439012',
        pharmacyId: PHARMACY_ID,
        pharmacyName: 'Health Pharmacy',
        pharmacyRating: 0,
        pharmacyReviewsCount: 0,
        pharmacyIsFavorite: false,
        price: 100,
        totalQuantity: 10,
        availableQuantity: 8,
        reservedQuantity: 2,
        inStock: true,
        hasRelatedOrders: true,
        createdAt: '2026-08-10T10:00:00.000Z',
        updatedAt: '2026-08-12T10:00:00.000Z',
      },
    ],
  };
}

//===================================================================

function validResponse() {
  return {
    items: [validProduct()],
    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    earliestCreatedAt: '2026-08-10',

    ownProductStatistics: {
      inStock: { quantity: 10, amount: 1000 },
      reserved: { quantity: 2, amount: 200 },
      available: { quantity: 8, amount: 800 },
      outOfStock: { quantity: 0 },
    },
  };
}

//===================================================================

test('own product response preserves canonical stock and price values', () => {
  const response = normalizePharmacyProductsResponse(
    validResponse(),
    PHARMACY_ID
  );

  assert.equal(response.items[0]?.stockQuantity, 10);
  assert.equal(response.items[0]?.reservedQuantity, 2);
  assert.equal(response.items[0]?.availableQuantity, 8);
  assert.equal(response.items[0]?.currentPrice, 100);

  for (const flag of [true, false]) {
    const input = {
      ...validResponse(),

      items: [
        {
          ...validProduct(),
          ownerAddedAt: '2026-08-01T10:00:00.000Z',
          hasUnpublishedChanges: flag,
        },
      ],
    };

    assert.equal(
      normalizePharmacyProductsResponse(input, PHARMACY_ID).items[0]
        ?.hasUnpublishedChanges,
      flag
    );

    assert.equal(
      normalizePharmacyProductsResponse(input, undefined, true).items[0]
        ?.hasUnpublishedChanges,
      flag
    );
  }
});

//===================================================================

test('own product response rejects malformed authoritative fields', () => {
  const base = validResponse();
  const product = validProduct();
  const offer = product.offers[0];

  for (const invalid of [
    { ...base, items: [{ ...product, name: '' }] },
    { ...base, items: [{ ...product, status: 'new' }] },
    {
      ...base,
      items: [
        {
          ...product,
          offers: [{ ...offer, price: undefined }],
        },
      ],
    },
    {
      ...base,
      items: [
        {
          ...product,
          offers: [
            {
              ...offer,
              availableQuantity: 7,
              reservedQuantity: 2,
              totalQuantity: 10,
            },
          ],
        },
      ],
    },
    {
      ...base,
      items: [
        {
          ...product,
          offers: [{ ...offer, createdAt: '2026-08-10' }],
        },
      ],
    },
    { ...base, ownProductStatistics: undefined },
    {
      ...base,
      ownProductStatistics: {
        ...base.ownProductStatistics,
        available: { quantity: 8 },
      },
    },
  ]) {
    assert.throws(
      () => normalizePharmacyProductsResponse(invalid, PHARMACY_ID),
      isInvalidResponse
    );
  }
});

//===================================================================

test('all product statistics require canonical non-negative integer counts', () => {
  const valid = {
    active: 10,
    blocked: 2,
    addedToPharmacy: 4,
    notAddedToPharmacy: 8,
  };

  assert.deepEqual(normalizeAllProductStatisticsResponse(valid), valid);

  for (const invalid of [
    { ...valid, active: -1 },
    { ...valid, blocked: 1.5 },
    { ...valid, addedToPharmacy: undefined },
  ]) {
    assert.throws(
      () => normalizeAllProductStatisticsResponse(invalid),
      isInvalidResponse
    );
  }
});

//===================================================================

test('owner selection without pharmacies is a valid zero-inventory row and preserves its added date', () => {
  const selected = {
    ...validProduct(),
    offers: [],
    ownerAddedAt: '2026-08-01T10:00:00.000Z',
  };

  const payload = { ...validResponse(), items: [selected] };

  const row = normalizePharmacyProductsResponse(payload, undefined, true)
    .items[0]!;

  assert.equal(row.addedAt, selected.ownerAddedAt);
  assert.equal(row.stockQuantity, 0);
  assert.equal(row.availableQuantity, 0);
  assert.equal(row.currentPrice, 0);
  assert.equal(row.hasOperationalHistory, false);

  assert.throws(
    () =>
      normalizePharmacyProductsResponse(
        { ...payload, items: [{ ...selected, ownerAddedAt: undefined }] },
        undefined,
        true
      ),
    isInvalidResponse
  );

  const offered = normalizePharmacyProductsResponse(
    {
      ...payload,
      items: [{ ...validProduct(), ownerAddedAt: selected.ownerAddedAt }],
    },
    undefined,
    true
  ).items[0]!;

  assert.equal(offered.addedAt, selected.ownerAddedAt);
  assert.equal(offered.stockQuantity, 10);
});

//===================================================================

test('owner-wide inventory never derives the catalog membership date from an offer', () => {
  assert.throws(
    () => normalizePharmacyProductsResponse(validResponse(), undefined, true),
    isInvalidResponse
  );

  assert.equal(
    normalizePharmacyProductsResponse(validResponse(), PHARMACY_ID).items[0]
      ?.addedAt,
    validProduct().offers[0]?.createdAt
  );
});

//===================================================================

test('unpriced inherited offers do not dilute the owner average price', () => {
  const product = validProduct();

  const emptyOffer = {
    ...product.offers[0],
    id: '507f1f77bcf86cd799439015',
    pharmacyId: '507f1f77bcf86cd799439016',
    price: 0,
    totalQuantity: 0,
    reservedQuantity: 0,
    availableQuantity: 0,
    inStock: false,
    hasRelatedOrders: false,
  };

  const payload = {
    ...validResponse(),

    items: [
      {
        ...product,
        ownerAddedAt: '2026-08-01T10:00:00.000Z',
        offers: [...product.offers, emptyOffer],
      },
    ],
  };

  assert.equal(
    normalizePharmacyProductsResponse(payload, undefined, true).items[0]
      ?.currentPrice,
    100
  );

  assert.equal(
    normalizePharmacyProductsResponse(payload, emptyOffer.pharmacyId).items[0]
      ?.currentPrice,
    0
  );
});
