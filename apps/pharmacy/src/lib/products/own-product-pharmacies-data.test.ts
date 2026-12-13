import assert from 'node:assert/strict';
import test from 'node:test';

import type { ProductDetails, ProductOffer } from '@e-pharmacy/types/products';
import type { OwnedPharmacyListItem } from '@e-pharmacy/types/pharmacies';

import { isISODateTimeString } from '@e-pharmacy/validation/dates';

import {
  getProductPharmacyRows,
  hasMissingOwnerProductOffers,
  getProductPharmacyStatistics,
  filterProductPharmacyRows,
  productPharmacyAddedDates,
} from './own-product-pharmacies-data';

import { DEFAULT_OWN_PRODUCT_PHARMACIES_ROUTE } from './own-product-pharmacies-paths';

//===================================================================

const a = '6ac75e170642845c5d27fd6c';
const b = '6ac75e170642845c5d27fd6d';
const foreign = '6ac75e170642845c5d27fd6e';

//===================================================================

function fixtureDate(value: string) {
  const normalized = new Date(value).toISOString();

  assert.ok(isISODateTimeString(normalized));

  return normalized;
}

//===================================================================

const offer = (
  pharmacyId: string,
  availableQuantity: number,
  createdAt: string
): ProductOffer => ({
  id: pharmacyId,
  pharmacyId,
  pharmacyName: pharmacyId,
  pharmacyRating: 0,
  pharmacyReviewsCount: 0,
  pharmacyIsFavorite: false,
  price: 100,
  totalQuantity: availableQuantity,
  availableQuantity,
  reservedQuantity: 0,
  inStock: availableQuantity > 0,
  createdAt: fixtureDate(createdAt),
  updatedAt: fixtureDate(createdAt),
});

//===================================================================

const pharmacy = (
  id: string,
  status: OwnedPharmacyListItem['status']
): OwnedPharmacyListItem => ({
  id,
  name: id,
  status,
  membershipRole: 'owner' as const,
  createdAt: fixtureDate('2026-05-01T12:00:00Z'),
  rating: 0,
  reviewsCount: 0,
});

//===================================================================

test('one row per owned pharmacy, including blocked stock; never includes foreign pharmacies', () => {
  // This test deliberately supplies only the fields used by the row selector.
  const product = {
    status: 'active',
    offers: [
      offer(a, 9, '2026-07-01T12:00:00Z'),
      offer(b, 0, '2026-07-02T12:00:00Z'),
      offer(foreign, 6, '2026-07-03T12:00:00Z'),
    ],
  } as unknown as ProductDetails;

  const rows = getProductPharmacyRows(
    product,
    [pharmacy(a, 'active'), pharmacy(b, 'blocked')],
    true
  );

  assert.equal(rows.length, 2);

  assert.equal(
    rows.find((row) => row.pharmacy.id === a)?.availability,
    'available'
  );

  assert.equal(
    rows.find((row) => row.pharmacy.id === b)?.availability,
    'unavailable'
  );

  assert.deepEqual(getProductPharmacyStatistics(rows), {
    total: 2,
    available: 1,
    unavailable: 1,
  });

  assert.equal(
    filterProductPharmacyRows(rows, {
      ...DEFAULT_OWN_PRODUCT_PHARMACIES_ROUTE,
      status: 'active',
    }).length,
    1
  );

  assert.deepEqual(productPharmacyAddedDates(rows), [
    '2026-07-01',
    '2026-07-02',
  ]);
});

//===================================================================

test('inherited offers remain visible in every pharmacy status, but selling requires an Active owner and product', () => {
  const statuses = [
    'new',
    'on_verification',
    'active',
    'on_moderation',
    'blocked',
    'on_reactivation',
  ] as const;

  const pharmacies = statuses.map((status, index) =>
    pharmacy(String(index), status)
  );

  const product = {
    status: 'active',
    offers: pharmacies.map((item) => offer(item.id, 9, '2026-07-01T12:00:00Z')),
  } as unknown as ProductDetails;

  const rows = getProductPharmacyRows(product, pharmacies, true);

  assert.equal(rows.length, 6);

  assert.equal(
    rows.filter((row) => row.availability === 'available').length,
    2
  );

  assert.ok(
    getProductPharmacyRows(product, pharmacies, false).every(
      (row) => row.availability === 'unavailable'
    )
  );

  assert.ok(
    getProductPharmacyRows(
      { ...product, status: 'blocked' },
      pharmacies,
      true
    ).every((row) => row.availability === 'unavailable')
  );

  assert.equal(hasMissingOwnerProductOffers(product, pharmacies), false);

  assert.equal(
    hasMissingOwnerProductOffers(
      { ...product, offers: product.offers.slice(1) },
      pharmacies
    ),
    true
  );

  assert.equal(
    hasMissingOwnerProductOffers({ ...product, offers: [] }, []),
    false
  );

  const managed = {
    ...pharmacies[0]!,
    id: foreign,
    membershipRole: 'manager' as const,
  };

  assert.equal(
    hasMissingOwnerProductOffers(product, [...pharmacies, managed]),
    false
  );

  assert.equal(
    getProductPharmacyRows(
      {
        ...product,
        offers: [...product.offers, offer(foreign, 5, '2026-07-01T12:00:00Z')],
      },
      [...pharmacies, managed],
      true
    ).length,
    6
  );

  const empty = {
    ...product,
    offers: [{ ...offer(a, 0, '2026-07-01T12:00:00Z'), price: 0 }],
  };

  assert.equal(
    getProductPharmacyRows(empty, [pharmacy(a, 'active')], true)[0]
      ?.availability,
    'out-of-stock'
  );

  assert.equal(
    getProductPharmacyRows(empty, [pharmacy(a, 'new')], true)[0]?.availability,
    'unavailable'
  );

  const invalidPrice = {
    ...product,
    offers: product.offers.map((item) => ({ ...item, price: 0 })),
  };

  assert.ok(
    getProductPharmacyRows(invalidPrice, pharmacies, true).every(
      (row) => row.availability === 'unavailable'
    )
  );
});

//===================================================================

test('date filters use inclusive Kyiv calendar dates and exclude invalid dates only when a range is selected', () => {
  const product = {
    status: 'active',
    offers: [
      offer(a, 9, '2026-07-01T21:30:00Z'),
      offer(b, 9, '2026-07-03T12:00:00Z'),
      offer(foreign, 9, '2026-07-01T12:00:00Z'),
    ],
  } as unknown as ProductDetails;

  const rows = getProductPharmacyRows(
    product,
    [pharmacy(a, 'active'), pharmacy(b, 'active'), pharmacy(foreign, 'active')],
    true
  );

  // Deliberately simulate a malformed legacy timestamp at the filtering boundary.
  const invalidRows = rows.map((row) =>
    row.pharmacy.id === foreign
      ? {
          ...row,
          offer: {
            ...row.offer,
            createdAt: 'invalid' as ProductOffer['createdAt'],
          },
        }
      : row
  );

  const filter = (from: string, to: string) =>
    filterProductPharmacyRows(invalidRows, {
      ...DEFAULT_OWN_PRODUCT_PHARMACIES_ROUTE,
      date: { from, to },
    }).map((row) => row.pharmacy.id);

  assert.deepEqual(filter('', ''), [b, a, foreign]);
  assert.deepEqual(filter('', '2026-07-02'), [a]);
  assert.deepEqual(filter('2026-07-02', ''), [b, a]);
  assert.deepEqual(filter('2026-07-02', '2026-07-02'), [a]);
  assert.deepEqual(filter('', '2026-07-01'), []);
  assert.deepEqual(filter('2026-07-04', ''), []);
});
