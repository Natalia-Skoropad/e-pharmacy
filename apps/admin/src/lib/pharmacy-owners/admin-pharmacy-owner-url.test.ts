import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildProductRequestsPath,
  parseProductRequestsSegments,
  parseProductRequestsPaginationSegments,
} from '../product-requests/admin-product-request-paths';

import {
  buildAdminPharmacyOwnerDetailUrl,
  buildAdminPharmacyOwnerListApiParams,
  buildAdminPharmacyOwnerPharmaciesApiParams,
  buildAdminPharmacyOwnerPharmaciesUrl,
  parseAdminPharmacyOwnerPharmaciesSegments,
  buildAdminPharmacyOwnersListUrl,
  parseAdminPharmacyOwnerDetailSearchParams,
  parseAdminPharmacyOwnerPharmaciesSearchParams,
  parseAdminPharmacyOwnersListSearchParams,
  parseAdminPharmacyOwnersListSegments,
  resolveAdminPharmacyOwnersRoute,
} from './admin-pharmacy-owner-url';

import {
  buildSalesChartPath,
  parseSalesChartSegments,
} from './owner-sales-chart-paths';

import {
  getOwnerRegistryPageCorrection,
  reconcileOwnerRegistryNavigation,
  updateOwnerRegistryNavigation,
} from './owner-registry-navigation';

//===================================================================

const OWNER_ID = '64b64b64b64b64b64b64b64b';

//===================================================================

test('normalizes invalid owner list query values safely', () => {
  assert.deepEqual(
    parseAdminPharmacyOwnersListSearchParams({
      search: ['first', 'second'],
      status: 'pending',
      registeredFrom: '2026-10-30',
      registeredTo: '2026-10-01',
      page: '-2',
      perPage: '25',
    }),

    {
      search: '',
      status: 'all',
      registeredFrom: '',
      registeredTo: '',
      page: 1,
      perPage: 20,
    }
  );
});

//===================================================================

test('builds canonical owner list paths without query noise or search PII', () => {
  assert.equal(
    buildAdminPharmacyOwnersListUrl({
      search: 'nata@example.com',
      status: 'new',
      registeredFrom: '2026-09-01',
      registeredTo: '2026-10-02',
      page: 2,
      perPage: 50,
    }),
    '/admin/pharmacy-owners/status-new/registered-from-2026-09-01/registered-to-2026-10-02/page-2/per-page-50'
  );

  assert.equal(
    buildAdminPharmacyOwnersListUrl({
      search: 'nata@example.com',
      status: 'all',
      registeredFrom: '',
      registeredTo: '',
      page: 1,
      perPage: 20,
    }),
    '/admin/pharmacy-owners'
  );

  assert.equal(
    buildAdminPharmacyOwnersListUrl({
      search: OWNER_ID,
      status: 'active',
      registeredFrom: '',
      registeredTo: '',
      page: 1,
      perPage: 20,
    }),
    `/admin/pharmacy-owners/owner-id-${OWNER_ID}/status-active`
  );
});

//===================================================================

test('resolves and parses canonical owner filter path segments', () => {
  const filters = [
    `owner-id-${OWNER_ID}`,
    'status-active',
    'registered-from-2026-09-01',
    'registered-to-2026-10-02',
    'page-3',
    'per-page-100',
  ];

  assert.deepEqual(resolveAdminPharmacyOwnersRoute(filters), {
    kind: 'filters',
    filters,
  });

  assert.deepEqual(parseAdminPharmacyOwnersListSegments({ filters }), {
    search: OWNER_ID,
    status: 'active',
    registeredFrom: '2026-09-01',
    registeredTo: '2026-10-02',
    page: 3,
    perPage: 100,
  });

  assert.deepEqual(resolveAdminPharmacyOwnersRoute([OWNER_ID]), {
    kind: 'detail',
    ownerId: OWNER_ID,
  });

  assert.deepEqual(resolveAdminPharmacyOwnersRoute(['unknown-segment']), {
    kind: 'invalid',
  });
});

//===================================================================

test('normalizes detail tabs and validates owner ids in builders', () => {
  assert.deepEqual(parseAdminPharmacyOwnerDetailSearchParams({ tab: 'wat' }), {
    tab: 'personal',
  });

  assert.equal(
    buildAdminPharmacyOwnerDetailUrl(OWNER_ID, { tab: 'comments' }),
    `/admin/pharmacy-owners/${OWNER_ID}/comments`
  );

  assert.throws(() => buildAdminPharmacyOwnerDetailUrl('bad-id'));
});

//===================================================================

test('parses and builds namespaced pharmacy-tab filters', () => {
  const state = parseAdminPharmacyOwnerPharmaciesSearchParams({
    pharmacySearch: 'Bolhrad Medical Lane',
    pharmacyStatus: 'active',
    pharmacyCreatedFrom: '2026-09-01',
    pharmacyCreatedTo: '2026-10-02',
    pharmacyRating: '4-5',
    pharmacyPage: '2',
    pharmacyPerPage: '100',
  });

  assert.equal(state.rating, '4-5');
  assert.equal(state.search, '');

  assert.equal(
    buildAdminPharmacyOwnerPharmaciesApiParams(state).pharmacyId,
    undefined
  );

  const url = buildAdminPharmacyOwnerPharmaciesUrl(OWNER_ID, state);

  assert.equal(
    url,
    `/admin/pharmacy-owners/${OWNER_ID}/pharmacies/status-active/created-from-2026-09-01/created-to-2026-10-02/rating-4-5/page-2/per-page-100`
  );

  assert.ok(!url.includes('Bolhrad'));

  const exactState = { ...state, search: '507f1f77bcf86cd799439011' };
  const exactUrl = buildAdminPharmacyOwnerPharmaciesUrl(OWNER_ID, exactState);

  assert.equal(
    exactUrl,
    `/admin/pharmacy-owners/${OWNER_ID}/pharmacies/pharmacy-id-507f1f77bcf86cd799439011/status-active/created-from-2026-09-01/created-to-2026-10-02/rating-4-5/page-2/per-page-100`
  );

  assert.deepEqual(
    parseAdminPharmacyOwnerPharmaciesSegments(exactUrl.split('/').slice(5)),
    exactState
  );
});

//===================================================================

test('linked-pharmacy location filters round-trip in the owner URL', () => {
  const original = parseAdminPharmacyOwnerPharmaciesSearchParams({
    settlement: 'Dnipro',
    region: 'Dnipropetrovsk Oblast',
  });

  const url = buildAdminPharmacyOwnerPharmaciesUrl(OWNER_ID, original);

  const restored = parseAdminPharmacyOwnerPharmaciesSegments(
    url.split('/').slice(5)
  );

  assert.equal(restored.settlement, original.settlement.toLowerCase());
  assert.equal(restored.region, original.region.toLowerCase());
});

//===================================================================

test('owner and linked pharmacy selections send exact IDs, not suggestion text', () => {
  const owner = parseAdminPharmacyOwnersListSearchParams({
    search: OWNER_ID.toUpperCase(),
  });

  assert.equal(owner.search, OWNER_ID);

  assert.deepEqual(buildAdminPharmacyOwnerListApiParams(owner), {
    ownerId: OWNER_ID,
    status: undefined,
    registeredFrom: undefined,
    registeredTo: undefined,
    page: 1,
    perPage: 20,
  });

  const pharmacy = parseAdminPharmacyOwnerPharmaciesSegments([
    `pharmacy-id-${OWNER_ID.toUpperCase()}`,
    'status-on-reactivation',
    'page-2',
    'per-page-50',
  ]);

  const params = buildAdminPharmacyOwnerPharmaciesApiParams(pharmacy);

  assert.equal(params.pharmacyId, OWNER_ID);
  assert.equal(params.status, 'on_reactivation');
  assert.equal(params.page, 2);
  assert.equal(params.perPage, 50);
  assert.equal('search' in params, false);
});

//===================================================================

test('linked pharmacy settlement is never an active filter without a region', () => {
  const legacy = parseAdminPharmacyOwnerPharmaciesSearchParams({
    settlement: 'Nova Odesa',
    region: '   ',
  });

  assert.equal(legacy.settlement, '');

  assert.equal(
    parseAdminPharmacyOwnerPharmaciesSegments(['settlement-nova%20odesa'])
      .settlement,
    ''
  );

  const orphan = { ...legacy, settlement: 'Nova Odesa' };

  assert.equal(
    buildAdminPharmacyOwnerPharmaciesUrl(OWNER_ID, orphan),
    `/admin/pharmacy-owners/${OWNER_ID}/pharmacies`
  );

  assert.equal(
    buildAdminPharmacyOwnerPharmaciesApiParams(orphan).settlement,
    undefined
  );

  const restored = parseAdminPharmacyOwnerPharmaciesSegments(
    ['region-odesa-region'],
    {
      settlement: 'Nova Odesa',
    }
  );

  assert.equal(restored.settlement, 'Nova Odesa');
  assert.equal(restored.region, 'odesa region');

  assert.equal(
    buildAdminPharmacyOwnerPharmaciesApiParams(restored).settlement,
    'Nova Odesa'
  );

  const changedRegion = parseAdminPharmacyOwnerPharmaciesSegments(
    ['region-kyiv-city'],
    {
      region: 'Odesa Region',
      settlement: 'Nova Odesa',
    }
  );

  assert.equal(changedRegion.region, 'kyiv city');
  assert.equal(changedRegion.settlement, '');
});

//===================================================================

test('legacy linked pharmacy query filters become a canonical path without losing selected values', () => {
  const base = `/admin/pharmacy-owners/${OWNER_ID}/pharmacies`;

  const parsed = parseAdminPharmacyOwnerPharmaciesSegments(
    ['status-active', 'page-2'],
    {
      pharmacySearch: OWNER_ID,
      pharmacyStatus: 'blocked',
      pharmacyPage: '3',
      pharmacyPerPage: '100',
      pharmacyRating: '4-5',
      pharmacyCreatedFrom: '2026-03-29',
      pharmacyCreatedTo: '2026-03-29',
      region: 'Kyiv City',
      settlement: 'Nova Odesa',
      unrelated: 'remove',
    }
  );

  const url = buildAdminPharmacyOwnerPharmaciesUrl(OWNER_ID, parsed);

  assert.equal(
    url,
    `${base}/pharmacy-id-${OWNER_ID}/settlement-nova%20odesa/region-kyiv-city/status-active/created-from-2026-03-29/created-to-2026-03-29/rating-4-5/page-2/per-page-100`
  );

  const segments = url.slice(base.length + 1).split('/');

  const restored = parseAdminPharmacyOwnerPharmaciesSegments(
    segments.map(decodeURIComponent)
  );

  assert.equal(restored.search, OWNER_ID);
  assert.equal(restored.region, 'kyiv city');
  assert.equal(restored.settlement, 'nova odesa');
  assert.equal(restored.status, 'active');
  assert.equal(restored.page, 2);
  assert.equal(restored.perPage, 100);
  assert.equal(buildAdminPharmacyOwnerPharmaciesUrl(OWNER_ID, restored), url);

  // Next passes decoded route segments. Re-encoding them matches the canonical path.
  assert.equal(
    segments.map(decodeURIComponent).map(encodeURIComponent).join('/'),
    segments.join('/')
  );
});

//===================================================================

test('linked geographic filters distinguish spaces and literal hyphens', () => {
  for (const [settlement, region] of [
    ['Ivano-Frankivsk', 'Ivano-Frankivsk Region'],
    ['Ivano Frankivsk', 'Ivano Frankivsk Oblast'],
    ['Nova Odesa', 'Kyiv City'],
    ['Nova-Odesa', 'North-region'],
  ]) {
    const state = parseAdminPharmacyOwnerPharmaciesSearchParams({
      settlement,
      region,
    });

    const url = buildAdminPharmacyOwnerPharmaciesUrl(OWNER_ID, state);

    const restored = parseAdminPharmacyOwnerPharmaciesSegments(
      url.split('/').slice(5)
    );

    assert.equal(restored.settlement, settlement.toLowerCase());
    assert.equal(restored.region, region.toLowerCase());
    assert.equal(buildAdminPharmacyOwnerPharmaciesUrl(OWNER_ID, restored), url);
  }
});

//===================================================================

test('owner tabs and sales period paths keep the owner identity', () => {
  const base = `/admin/pharmacy-owners/${OWNER_ID}`;

  assert.equal(
    buildAdminPharmacyOwnerDetailUrl(OWNER_ID, { tab: 'orders' }),
    `${base}/orders`
  );

  assert.equal(
    buildAdminPharmacyOwnerDetailUrl(OWNER_ID, { tab: 'products' }),
    `${base}/products`
  );

  assert.equal(
    buildAdminPharmacyOwnerDetailUrl(OWNER_ID, { tab: 'product-requests' }),
    `${base}/product-requests`
  );

  const period = parseSalesChartSegments(['year-2025', 'month-02']);

  assert.equal(buildSalesChartPath(base, period), `${base}/year-2025/month-02`);
  assert.equal(buildSalesChartPath(base, parseSalesChartSegments([])), base);
  assert.throws(() => parseSalesChartSegments(['month-13']));
  assert.throws(() => parseSalesChartSegments(['year-2025', 'year-2026']));
});

//===================================================================

test('scoped request filter URL excludes any separately supplied owner ID', () => {
  const segments = [
    'owner-id-507f1f77bcf86cd799439011',
    'request-id-507f1f77bcf86cd799439012',
    'category-medicine',
    'status-on-moderation',
    'date-from-2026-11-01',
    'date-to-2026-11-26',
    'page-2',
    'per-page-50',
  ];

  const filters = parseProductRequestsSegments({ filters: segments });

  const pagination = parseProductRequestsPaginationSegments({
    filters: segments,
  });

  const base = `/admin/pharmacy-owners/${OWNER_ID}/product-requests`;

  assert.equal(
    buildProductRequestsPath(filters, pagination, OWNER_ID),
    `${base}/${segments.slice(1).join('/')}`
  );

  assert.equal(
    buildProductRequestsPath(
      parseProductRequestsSegments(),
      undefined,
      OWNER_ID
    ),
    base
  );
});

//===================================================================

test('owner statistics supports owner-only pharmacy and date segments, without allowing a pharmacy filter in single-pharmacy charts', () => {
  const base = buildAdminPharmacyOwnerDetailUrl(OWNER_ID, {
    tab: 'statistics',
  });

  const segments = [`pharmacy-id-${OWNER_ID}`, 'year-2025', 'month-01'];
  const period = parseSalesChartSegments(segments, { allowPharmacy: true });

  assert.equal(period.pharmacyId, OWNER_ID);

  assert.equal(
    buildSalesChartPath(base, period, { allowPharmacy: true }),
    `${base}/${segments.join('/')}`
  );

  assert.equal(
    buildSalesChartPath(base, parseSalesChartSegments([]), {
      allowPharmacy: true,
    }),
    base
  );

  assert.throws(() => parseSalesChartSegments(segments));

  assert.throws(() =>
    parseSalesChartSegments([segments[0], segments[0]], { allowPharmacy: true })
  );

  assert.throws(() =>
    parseSalesChartSegments(['pharmacy-id-invalid'], { allowPharmacy: true })
  );
});

//===================================================================

test('owner registry reconciles optimistic navigation once, preserves state identity and honors Back/Forward', () => {
  const first = parseAdminPharmacyOwnersListSegments();
  const second = { ...first, page: 2, perPage: 50 as const };
  const firstUrl = buildAdminPharmacyOwnersListUrl(first);
  const secondUrl = buildAdminPharmacyOwnersListUrl(second);
  const initial = { committedUrl: firstUrl, url: firstUrl, state: first };

  const pending = updateOwnerRegistryNavigation(initial, secondUrl, second);

  assert.equal(pending.committedUrl, firstUrl);
  assert.equal(pending.url, secondUrl);
  assert.equal(pending.state, second);

  assert.equal(
    reconcileOwnerRegistryNavigation(pending, firstUrl, { ...first }),
    pending
  );

  const committed = reconcileOwnerRegistryNavigation(pending, secondUrl, {
    ...second,
  });

  assert.equal(committed.committedUrl, secondUrl);
  assert.equal(committed.url, secondUrl);

  assert.equal(
    committed.state,
    second,
    'URL confirmation keeps request state stable'
  );

  assert.equal(
    reconcileOwnerRegistryNavigation(committed, secondUrl, { ...second }),
    committed
  );

  const freshFirst = { ...first };

  const back = reconcileOwnerRegistryNavigation(
    committed,
    firstUrl,
    freshFirst
  );

  assert.equal(back.state, freshFirst);
  assert.equal(back.url, firstUrl);
  assert.equal(back.committedUrl, firstUrl);

  const freshSecond = { ...second };

  const forward = reconcileOwnerRegistryNavigation(
    back,
    secondUrl,
    freshSecond
  );

  assert.equal(forward.state, freshSecond);

  assert.notEqual(
    forward.state,
    second,
    'Do not resurrect earlier optimistic state'
  );

  assert.equal(
    updateOwnerRegistryNavigation(forward, secondUrl, { ...freshSecond }),
    forward,
    'Equivalent navigation must not restart the request'
  );
});

//===================================================================

test('linked pharmacy registry reconciles owner scope changes even with identical filters', () => {
  const first = parseAdminPharmacyOwnerPharmaciesSegments(['page-2']);
  const otherOwnerId = 'f'.repeat(24);
  const firstUrl = buildAdminPharmacyOwnerPharmaciesUrl(OWNER_ID, first);
  const pendingState = { ...first, page: 3 };

  const pending = updateOwnerRegistryNavigation(
    { committedUrl: firstUrl, url: firstUrl, state: first },

    buildAdminPharmacyOwnerPharmaciesUrl(OWNER_ID, pendingState),
    pendingState
  );

  const otherState = { ...first };

  const otherUrl = buildAdminPharmacyOwnerPharmaciesUrl(
    otherOwnerId,
    otherState
  );

  const changedOwner = reconcileOwnerRegistryNavigation(
    pending,
    otherUrl,
    otherState
  );

  assert.equal(changedOwner.committedUrl, otherUrl);
  assert.equal(changedOwner.url, otherUrl);
  assert.equal(changedOwner.state, otherState);
  assert.equal(changedOwner.state.page, 2);
  assert.notEqual(changedOwner.state, pendingState);
});

//===================================================================

test('registry page correction keeps filters and rows per page, including when the list becomes empty', () => {
  const state = parseAdminPharmacyOwnersListSegments({
    filters: ['status-active', 'page-5', 'per-page-100'],
  });

  assert.equal(getOwnerRegistryPageCorrection(state, 5), null);
  assert.equal(getOwnerRegistryPageCorrection(state, 6), null);

  assert.deepEqual(getOwnerRegistryPageCorrection(state, 2), {
    ...state,
    page: 2,
  });

  assert.deepEqual(getOwnerRegistryPageCorrection(state, 0), {
    ...state,
    page: 1,
  });

  assert.equal(getOwnerRegistryPageCorrection({ ...state, page: 1 }, 0), null);
});
