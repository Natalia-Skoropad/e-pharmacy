import assert from 'node:assert/strict';
import test from 'node:test';

import {
  OWNED_PHARMACIES_LIST_URL_DEFAULTS,
  buildOwnedPharmaciesListApiParams,
  buildOwnedPharmaciesListUrl,
  buildOwnedPharmacyDetailUrl,
  parseOwnedPharmaciesListSegments,
  resolveOwnedPharmaciesRoute,
} from './owned-pharmacy-url';

//===================================================================

const ID = '507f1f77bcf86cd799439011';

//===================================================================

test('Pharmacy registry URL round trips filters and excludes owner selectors', () => {
  const state = {
    ...OWNED_PHARMACIES_LIST_URL_DEFAULTS,

    pharmacyId: ID,
    status: 'on_verification' as const,
    region: 'Odesa Oblast',
    settlement: 'Odesa',
    rating: '4-5' as const,
    createdFrom: '2026-10-01',
    createdTo: '2026-10-21',
    sort: 'created_asc' as const,
    perPage: 50 as const,
    page: 2,
  };

  const url = buildOwnedPharmaciesListUrl(state);

  assert.equal(url.includes('owner-id-'), false);
  assert.equal(url.includes('/status-on-verification'), true);

  const segments = url.replace('/pharmacy/pharmacies/', '').split('/');

  assert.equal(
    buildOwnedPharmaciesListUrl(parseOwnedPharmaciesListSegments(segments)),
    url
  );

  const params = buildOwnedPharmaciesListApiParams(state);

  assert.equal('ownerId' in params, false);
  assert.equal(params.pharmacyId, ID);
});

//===================================================================

test('Pharmacy registry disambiguates ObjectId detail routes from filters', () => {
  assert.equal(buildOwnedPharmacyDetailUrl(ID), `/pharmacy/pharmacies/${ID}`);

  assert.deepEqual(resolveOwnedPharmaciesRoute([ID]), {
    kind: 'detail',
    pharmacyId: ID,
    tab: 'information',
    clientSegments: [],
    orderSegments: [],
    productSegments: [],
    salesSegments: [],
  });

  assert.deepEqual(resolveOwnedPharmaciesRoute([ID, 'orders']), {
    kind: 'detail',
    pharmacyId: ID,
    tab: 'orders',
    clientSegments: [],
    orderSegments: [],
    productSegments: [],
    salesSegments: [],
  });

  assert.equal(
    buildOwnedPharmacyDetailUrl(ID, 'payment'),
    `/pharmacy/pharmacies/${ID}/payment`
  );

  assert.deepEqual(resolveOwnedPharmaciesRoute([ID, 'unsupported-tab']), {
    kind: 'invalid',
  });

  assert.deepEqual(resolveOwnedPharmaciesRoute(['owner-id-' + ID]), {
    kind: 'invalid',
  });

  assert.deepEqual(resolveOwnedPharmaciesRoute(['status-active']), {
    kind: 'list',
    filters: ['status-active'],
  });

  assert.throws(() => buildOwnedPharmacyDetailUrl('bad-id'), TypeError);
});

//===================================================================

// Detail tabs use scoped URL-driven filters.
test('pharmacy Clients accepts nested filters and paging; product requests tab is removed', () => {
  assert.deepEqual(
    resolveOwnedPharmaciesRoute([
      ID,
      'clients',
      'client-id-507f1f77bcf86cd799439012',
      'status-active',
      'successful-orders-repeat',
      'per-page-50',
      'page-2',
    ]),
    {
      kind: 'detail',
      pharmacyId: ID,
      tab: 'clients',

      clientSegments: [
        'client-id-507f1f77bcf86cd799439012',
        'status-active',
        'successful-orders-repeat',
        'per-page-50',
        'page-2',
      ],

      orderSegments: [],
      productSegments: [],
      salesSegments: [],
    }
  );

  assert.deepEqual(resolveOwnedPharmaciesRoute([ID, 'product-requests']), {
    kind: 'invalid',
  });

  assert.deepEqual(
    resolveOwnedPharmaciesRoute([
      ID,
      'orders',
      'status-in-progress',
      'per-page-50',
      'page-2',
    ]),
    {
      kind: 'detail',
      pharmacyId: ID,
      tab: 'orders',
      clientSegments: [],
      orderSegments: ['status-in-progress', 'per-page-50', 'page-2'],
      productSegments: [],
      salesSegments: [],
    }
  );

  assert.deepEqual(
    resolveOwnedPharmaciesRoute([ID, 'orders', `pharmacy-id-${ID}`]),
    {
      kind: 'invalid',
    }
  );

  assert.deepEqual(resolveOwnedPharmaciesRoute([ID, 'clients', 'unknown-2']), {
    kind: 'invalid',
  });
});

//===================================================================

test('pharmacy statistics resolves canonical and legacy periods, but not another pharmacy', () => {
  const segments = ['year-2025', 'month-01'];
  const route = resolveOwnedPharmaciesRoute([ID, 'statistics', ...segments]);

  assert.equal(route.kind, 'detail');

  if (route.kind !== 'detail') throw new Error('Missing detail');

  assert.equal(route.tab, 'statistics');
  assert.deepEqual(route.salesSegments, segments);
  assert.deepEqual(resolveOwnedPharmaciesRoute([ID, ...segments]), route);

  assert.deepEqual(
    resolveOwnedPharmaciesRoute([ID, 'information', ...segments]),
    route
  );

  assert.equal(
    buildOwnedPharmacyDetailUrl(ID, 'statistics'),
    `/pharmacy/pharmacies/${ID}/statistics`
  );

  assert.equal(
    resolveOwnedPharmaciesRoute([ID, 'statistics', `pharmacy-id-${ID}`]).kind,
    'invalid'
  );

  assert.equal(
    resolveOwnedPharmaciesRoute([ID, 'statistics', 'month-13']).kind,
    'invalid'
  );
});

//===================================================================

test('scoped pharmacy activity accepts canonical filters but rejects scope injection', () => {
  const result = resolveOwnedPharmaciesRoute([
    ID,
    'activity',
    'section-pharmacies',
    'change-type-pharmacy-status-changed',
    'page-2',
  ]);

  assert.equal(result.kind, 'detail');

  if (result.kind === 'detail') assert.equal(result.tab, 'activity');

  assert.equal(
    resolveOwnedPharmaciesRoute([ID, 'activity', `pharmacy-id-${ID}`]).kind,
    'invalid'
  );

  assert.equal(
    resolveOwnedPharmaciesRoute([ID, 'activity', `owner-id-${ID}`]).kind,
    'invalid'
  );
});
