import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '@e-pharmacy/api-client/transport';

import { normalizeOrderSalesStatistics } from './order-sales-statistics-parsers';

//===================================================================

function isInvalidResponse(error: unknown): boolean {
  return (
    error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );
}

//===================================================================

function validStatistics() {
  return {
    currency: '₴',
    groupBy: 'month',

    categories: [
      {
        id: '507f1f77bcf86cd799439099',
        name: 'Veterinary care',
        slug: 'veterinary_care',
        color: '#123456',
        icon: 'paw-print',
      },
    ],

    points: [
      {
        key: '2026-08',
        label: 'Aug 2026',
        values: {
          veterinary_care: { quantity: 2, amount: 200 },
        },
      },
    ],
  };
}

//===================================================================

test('sales statistics parser rejects malformed values instead of returning zero defaults', () => {
  const valid = validStatistics();
  const normalized = normalizeOrderSalesStatistics(valid);

  assert.equal(normalized.points.length, 1);
  assert.deepEqual(normalized.categories, valid.categories);

  // Older responses without optional visual metadata are still supported.
  const categoryWithoutIcon = {
    id: valid.categories[0]!.id,
    name: valid.categories[0]!.name,
    slug: valid.categories[0]!.slug,
  };

  assert.deepEqual(
    normalizeOrderSalesStatistics({
      ...valid,
      categories: [categoryWithoutIcon],
    }).categories,
    [categoryWithoutIcon]
  );

  for (const invalid of [
    null,
    { ...validStatistics(), currency: 'USD' },
    { ...validStatistics(), groupBy: 'week' },
    {
      ...validStatistics(),

      categories: [
        {
          id: '507f1f77bcf86cd799439099',
          name: 'Broken category',
          slug: 'broken-category',
        },
      ],
    },
    {
      ...valid,
      categories: [{ ...valid.categories[0], icon: 123 }],
    },
    { ...validStatistics(), points: undefined },
    {
      ...validStatistics(),

      points: [
        {
          key: '2026-08',
          label: 'Aug 2026',
          values: { veterinary_care: { quantity: -1, amount: 200 } },
        },
      ],
    },
    {
      ...validStatistics(),

      points: [
        {
          key: '2026-08',
          label: 'Aug 2026',
          values: {},
        },
      ],
    },
  ]) {
    assert.throws(
      () => normalizeOrderSalesStatistics(invalid),
      isInvalidResponse
    );
  }
});
