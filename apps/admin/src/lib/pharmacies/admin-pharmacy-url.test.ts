import assert from 'node:assert/strict';
import test from 'node:test';

import { buildSalesChartPath } from '../pharmacy-owners/owner-sales-chart-paths';

import {
  ADMIN_PHARMACIES_LIST_URL_DEFAULTS,
  buildAdminPharmaciesListApiParams,
  buildAdminPharmaciesListUrl,
  buildAdminPharmacyDetailUrl,
  parseAdminPharmaciesListSearchParams,
  parseAdminPharmaciesListSegments,
  resolveAdminPharmaciesRoute,
} from './admin-pharmacy-url';

//===================================================================

const PHARMACY_ID = '64b64b64b64b64b64b64b64b';
const OWNER_ID = '64a64a64a64a64a64a64a64a';
const ROOT = '/admin/pharmacies';

//===================================================================

function parseUrl(url: string) {
  assert.ok(url.startsWith(ROOT));

  const segments = url.slice(ROOT.length).split('/').filter(Boolean);
  const route = resolveAdminPharmaciesRoute(segments);

  if (route.kind !== 'list') throw new TypeError('Expected a registry route.');

  return parseAdminPharmaciesListSegments(route.filters);
}

//===================================================================

test('canonical URL round trip preserves combined pharmacy registry filters', () => {
  const selected = {
    pharmacyId: PHARMACY_ID,
    ownerId: OWNER_ID,
    settlement: '',
    region: '',
    status: 'on_verification' as const,
    createdFrom: '2026-09-01',
    createdTo: '2026-10-12',
    rating: '4-5' as const,
    sort: 'created_asc' as const,
    page: 3,
    perPage: 100 as const,
  };

  const url = buildAdminPharmaciesListUrl(selected);

  assert.equal(
    url,
    `${ROOT}/pharmacy-id-${PHARMACY_ID}/owner-id-${OWNER_ID}/status-on-verification/created-from-2026-09-01/created-to-2026-10-12/rating-4-5/sort-created-asc/page-3/per-page-100`
  );

  assert.deepEqual(parseUrl(url), selected);
  assert.equal(buildAdminPharmaciesListUrl(parseUrl(url)), url);

  assert.deepEqual(buildAdminPharmaciesListApiParams(parseUrl(url)), {
    pharmacyId: PHARMACY_ID,
    ownerId: OWNER_ID,
    settlement: undefined,
    region: undefined,
    status: 'on_verification',
    createdFrom: '2026-09-01',
    createdTo: '2026-10-12',
    rating: '4-5',
    sort: 'created_asc',
    page: 3,
    perPage: 100,
  });
});

//===================================================================

test('default and alias states always resolve to the canonical URL', () => {
  assert.deepEqual(parseUrl(ROOT), ADMIN_PHARMACIES_LIST_URL_DEFAULTS);

  assert.equal(
    buildAdminPharmaciesListUrl(ADMIN_PHARMACIES_LIST_URL_DEFAULTS),
    ROOT
  );

  assert.deepEqual(parseAdminPharmaciesListSegments(['status-on_moderation']), {
    ...ADMIN_PHARMACIES_LIST_URL_DEFAULTS,
    status: 'on_moderation',
  });

  assert.equal(
    buildAdminPharmaciesListUrl(parseUrl(`${ROOT}/status-on-moderation`)),
    `${ROOT}/status-on-moderation`
  );

  assert.deepEqual(
    parseAdminPharmaciesListSearchParams({
      status: 'on-verification',
      page: '0',
      perPage: '77',
      createdFrom: '2026-10-12',
      createdTo: '2026-10-01',
      pharmacyId: 'not-an-id',
      ownerId: ['duplicated', 'owner'],
    }),

    { ...ADMIN_PHARMACIES_LIST_URL_DEFAULTS, status: 'on_verification' }
  );
});

//===================================================================

test('detail tabs do not conflict with list filters or collection options', () => {
  assert.deepEqual(resolveAdminPharmaciesRoute([PHARMACY_ID]), {
    kind: 'detail',
    pharmacyId: PHARMACY_ID,
    tab: 'information',
  });

  assert.deepEqual(resolveAdminPharmaciesRoute([PHARMACY_ID, 'activity']), {
    kind: 'detail',
    pharmacyId: PHARMACY_ID,
    tab: 'activity',
  });

  assert.equal(
    buildAdminPharmacyDetailUrl(PHARMACY_ID, 'activity'),
    `${ROOT}/${PHARMACY_ID}/activity`
  );

  assert.equal(
    buildAdminPharmacyDetailUrl(PHARMACY_ID),
    `${ROOT}/${PHARMACY_ID}`
  );

  // Since Stage 14.16, Activity deliberately supports nested URL filters.
  assert.deepEqual(
    resolveAdminPharmaciesRoute([PHARMACY_ID, 'activity', 'page-2']),

    {
      kind: 'detail',
      pharmacyId: PHARMACY_ID,
      tab: 'activity',
      activitySegments: ['page-2'],
    }
  );

  for (const bad of [
    [PHARMACY_ID, 'status-active'],
    [PHARMACY_ID, 'documents', 'page-2'],
    ['unrecognized-filter'],
    ['status-active', 'status-blocked'],
    ['options'],
    ['summary'],
  ]) {
    assert.deepEqual(resolveAdminPharmaciesRoute(bad), { kind: 'invalid' });
  }

  assert.throws(() => buildAdminPharmacyDetailUrl('bad-id'));

  assert.throws(() =>
    buildAdminPharmacyDetailUrl(PHARMACY_ID, 'oops' as 'activity')
  );
});

//===================================================================

test('reload and back/forward reproduce the URL state without mutable shared state', () => {
  const history = [
    ROOT,
    `${ROOT}/status-active`,
    `${ROOT}/status-active/rating-4-5/page-2`,
    `${ROOT}/status-blocked/per-page-50`,
  ];

  const snapshots = history.map(parseUrl);
  const back = [3, 2, 1, 0].map((index) => parseUrl(history[index]));
  const forward = history.map(parseUrl);

  assert.deepEqual(back, [...snapshots].reverse());
  assert.deepEqual(forward, snapshots);
  assert.equal(snapshots[0].status, 'all');
  assert.equal(snapshots[3].status, 'blocked');
});

//===================================================================

test('no free-text search or private owner data gets serialized in list URL', () => {
  const fromSearch = parseAdminPharmaciesListSearchParams({
    pharmacySearch: 'private@example.com',
    ownerSearch: '+380500000000',
    ownerId: OWNER_ID,
  });

  const url = buildAdminPharmaciesListUrl(fromSearch);

  assert.equal(url, `${ROOT}/owner-id-${OWNER_ID}`);
  assert.ok(!url.includes('example.com'));
});

//===================================================================

test('settlement and region survive canonical URL and server query round trips', () => {
  const url = buildAdminPharmaciesListUrl({
    ...ADMIN_PHARMACIES_LIST_URL_DEFAULTS,
    settlement: 'Dnipro',
    region: 'Dnipropetrovsk Oblast',
  });

  const parsed = parseUrl(url);

  assert.equal(parsed.settlement, 'dnipro');
  assert.equal(parsed.region, 'dnipropetrovsk oblast');
  assert.equal(buildAdminPharmaciesListUrl(parsed), url);
  assert.equal(buildAdminPharmaciesListApiParams(parsed).settlement, 'dnipro');

  assert.equal(
    buildAdminPharmaciesListApiParams(parsed).region,
    'dnipropetrovsk oblast'
  );
});

//===================================================================

test('geographic registry paths preserve compound names, matching the owner tab', () => {
  for (const [settlement, region] of [
    ['Nova Odesa', 'Kyiv City'],
    ['Nova-Odesa', 'Ivano-Frankivsk Region'],
    ['Ivano Frankivsk', 'Ivano Frankivsk Oblast'],
    ['Ivano-Frankivsk', 'North-region'],
  ]) {
    const url = buildAdminPharmaciesListUrl({
      ...ADMIN_PHARMACIES_LIST_URL_DEFAULTS,
      settlement,
      region,
    });

    const restored = parseUrl(url);

    assert.equal(restored.settlement, settlement.toLowerCase());
    assert.equal(restored.region, region.toLowerCase());
    assert.equal(buildAdminPharmaciesListUrl(restored), url);
  }
});

//===================================================================

test('pharmacy sales chart deep links round trip and removed request tab is invalid', () => {
  const base = buildAdminPharmacyDetailUrl(PHARMACY_ID, 'statistics');

  const route = resolveAdminPharmaciesRoute([
    PHARMACY_ID,
    'year-2025',
    'month-01',
  ]);

  assert.equal(route.kind, 'detail');

  if (route.kind !== 'detail' || !route.salesPeriod)
    throw new Error('Missing sales period');

  assert.equal(route.tab, 'statistics');

  assert.deepEqual(
    resolveAdminPharmaciesRoute([
      PHARMACY_ID,
      'statistics',
      'year-2025',
      'month-01',
    ]),
    route
  );

  assert.deepEqual(route.salesPeriod, { year: '2025', month: '1' });

  assert.equal(
    buildSalesChartPath(base, route.salesPeriod),
    `${base}/year-2025/month-01`
  );

  assert.equal(buildSalesChartPath(base, { year: '', month: 'all' }), base);

  for (const segments of [
    ['product-requests'],
    ['year-2025', 'month-13'],
    ['year-2025', 'year-2026'],
    ['year-2025', 'documents'],
    ['documents', 'month-01'],
    ['statistics', `pharmacy-id-${PHARMACY_ID}`],
    ['statistics', 'month-13'],
  ]) {
    assert.deepEqual(resolveAdminPharmaciesRoute([PHARMACY_ID, ...segments]), {
      kind: 'invalid',
    });
  }
});

//===================================================================

test('pharmacy registry dependent filter cannot survive without an owner', () => {
  assert.equal(
    parseAdminPharmaciesListSegments([`pharmacy-id-${PHARMACY_ID}`]).pharmacyId,
    ''
  );

  assert.equal(
    buildAdminPharmaciesListUrl({
      ...ADMIN_PHARMACIES_LIST_URL_DEFAULTS,
      pharmacyId: PHARMACY_ID,
    }),
    ROOT
  );

  assert.equal(
    parseAdminPharmaciesListSearchParams({ pharmacyId: PHARMACY_ID })
      .pharmacyId,
    ''
  );

  assert.equal(
    parseAdminPharmaciesListSearchParams({
      ownerId: OWNER_ID,
      pharmacyId: PHARMACY_ID,
    }).pharmacyId,

    PHARMACY_ID
  );
});

//===================================================================

test('pharmacy Products nested paths preserve the detail tab and reject unknown segments', () => {
  assert.deepEqual(
    resolveAdminPharmaciesRoute([
      PHARMACY_ID,
      'products',
      'status-active',
      'page-2',
    ]),

    {
      kind: 'detail',
      pharmacyId: PHARMACY_ID,
      tab: 'products',
      productSegments: ['status-active', 'page-2'],
    }
  );

  assert.deepEqual(
    resolveAdminPharmaciesRoute([PHARMACY_ID, 'products', 'unknown']),
    { kind: 'invalid' }
  );
});

//===================================================================

test('pharmacy Orders nested routes preserve fixed scope', () => {
  assert.deepEqual(
    resolveAdminPharmaciesRoute([
      PHARMACY_ID,
      'orders',
      'delivery-pickup',
      'page-2',
    ]),

    {
      kind: 'detail',
      pharmacyId: PHARMACY_ID,
      tab: 'orders',
      orderSegments: ['delivery-pickup', 'page-2'],
    }
  );

  for (const segments of [
    [`owner-id-${OWNER_ID}`],
    [`pharmacy-id-${PHARMACY_ID}`],
    ['unknown'],
    ['page-2', 'page-3'],
  ]) {
    assert.deepEqual(
      resolveAdminPharmaciesRoute([PHARMACY_ID, 'orders', ...segments]),
      { kind: 'invalid' }
    );
  }
});

//===================================================================

test('pharmacy Clients nested routes preserve their tab and reject scope overrides', () => {
  assert.deepEqual(
    resolveAdminPharmaciesRoute([
      PHARMACY_ID,
      'clients',
      'status-active',
      'page-2',
    ]),

    {
      kind: 'detail',
      pharmacyId: PHARMACY_ID,
      tab: 'clients',
      clientSegments: ['status-active', 'page-2'],
    }
  );

  for (const segments of [
    [`owner-id-${OWNER_ID}`],
    [`pharmacy-id-${PHARMACY_ID}`],
    ['unknown'],
    ['page-2', 'page-3'],
  ]) {
    assert.deepEqual(
      resolveAdminPharmaciesRoute([PHARMACY_ID, 'clients', ...segments]),
      { kind: 'invalid' }
    );
  }
});
