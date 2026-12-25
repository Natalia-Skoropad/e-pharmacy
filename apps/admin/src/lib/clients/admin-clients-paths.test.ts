import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

import {
  buildSalesChartPath,
  parseSalesChartSegments,
} from '../pharmacy-owners/owner-sales-chart-paths';

import {
  buildAdminClientsPath,
  buildAdminOwnerClientsPath,
  buildAdminPharmacyClientsPath,
  resolveAdminPharmacyClientsPath,
  resolveAdminOwnerClientsPath,
  buildAdminClientActivityPath,
  parseAdminClientActivitySegments,
  buildAdminClientDetailPath,
  resolveAdminClientsPath,
} from './admin-clients-paths';

import {
  buildAdminClientPharmaciesPath,
  parseAdminClientPharmaciesSegments,
} from './admin-client-pharmacies-path';

import {
  buildAdminClientProductsPath,
  changeAdminClientProductsOwner,
  parseAdminClientProductsSegments,
} from './admin-client-products-path';

import { canReuseAdminClientRegistryMetadata } from './admin-client-registry-paths';

import {
  buildAdminClientCommentsPath,
  parseAdminClientCommentsSegments,
} from './admin-client-comments-path';

//===================================================================

const ownerId = 'a'.repeat(24);
const pharmacyId = 'b'.repeat(24);
const clientId = 'c'.repeat(24);

//===================================================================

const base = '/admin/clients';

//===================================================================

test('Admin Clients list round-trips owner-first exact identity, status, successful order, date and paging segments', () => {
  assert.equal(buildAdminClientsPath(), base);

  const path = buildAdminClientsPath({
    ownerId: ownerId.toUpperCase(),
    pharmacyId,
    clientId,
    status: 'active',
    successfulOrders: 'other',
    createdFrom: '2026-01-01',
    createdTo: '2026-02-01',
    perPage: 50,
    page: 2,
  });

  assert.equal(
    path,
    `${base}/owner-id-${ownerId}/pharmacy-id-${pharmacyId}/client-id-${clientId}/status-active/successful-orders-other/date-from-2026-01-01/date-to-2026-02-01/per-page-50/page-2`
  );

  const parsed = resolveAdminClientsPath(
    path.slice(base.length + 1).split('/')
  );

  assert.equal(parsed.kind, 'registry');

  if (parsed.kind !== 'registry') return;

  assert.equal(parsed.canonicalPath, path);
  assert.equal(buildAdminClientsPath(parsed.filters), path);
  assert.equal(parsed.filters.createdFrom, '2026-01-01');
  assert.equal(parsed.filters.successfulOrders, 'other');
  assert.equal(parsed.filters.page, 2);
});

//===================================================================

test('Admin Clients detail route cannot be mistaken for selected-client filter or unknown tab', () => {
  assert.deepEqual(resolveAdminClientsPath([clientId]), {
    kind: 'detail',
    clientId,
    tab: null,
    filters: [],
  });

  assert.equal(
    resolveAdminClientsPath([`client-id-${clientId}`]).kind,
    'registry'
  );

  for (const tab of [
    'statistics',
    'orders',
    'pharmacies',
    'products',
    'comments',
    'activity',
  ] as const) {
    assert.equal(
      buildAdminClientDetailPath(clientId, tab),
      `${base}/${clientId}/${tab}`
    );

    assert.deepEqual(resolveAdminClientsPath([clientId, tab]), {
      kind: 'detail',
      clientId,
      tab,
      filters: [],
    });
  }

  assert.equal(resolveAdminClientsPath([clientId, 'unknown']).kind, 'invalid');

  assert.equal(
    resolveAdminClientsPath([clientId, 'orders', 'extra']).kind,
    'invalid'
  );

  for (const filter of [
    'page-2',
    'per-page-50',
    'status-successful',
    `owner-id-${ownerId}`,
  ]) {
    assert.deepEqual(resolveAdminClientsPath([clientId, 'orders', filter]), {
      kind: 'detail',
      clientId,
      tab: 'orders',
      filters: [filter],
    });
  }

  const scoped = [`owner-id-${ownerId}`, `pharmacy-id-${pharmacyId}`, 'page-2'];

  assert.deepEqual(resolveAdminClientsPath([clientId, 'orders', ...scoped]), {
    kind: 'detail',
    clientId,
    tab: 'orders',
    filters: scoped,
  });

  for (const filters of [
    [`pharmacy-id-${pharmacyId}`],
    [`client-id-${clientId}`],
    ['page-2', 'page-3'],
    ['status-successful', 'status-new'],
  ]) {
    assert.equal(
      resolveAdminClientsPath([clientId, 'orders', ...filters]).kind,
      'invalid'
    );
  }
});

//===================================================================

test('Admin Clients canonical paths reject ambiguous, PII and invalid dependent scope segments', () => {
  for (const segments of [
    ['email-client@example.com'],
    ['unknown'],
    ['status-active', 'status-blocked'],
    [`pharmacy-id-${pharmacyId}`],
    ['owner-id-bad'],
    ['client-id-invalid'],
    ['owner-id-'],
    ['client-id-'],
    [`owner-id-${ownerId}`, 'pharmacy-id-'],
  ])
    assert.equal(resolveAdminClientsPath(segments).kind, 'invalid');

  assert.throws(() => buildAdminClientsPath({ pharmacyId }));
  assert.throws(() => buildAdminClientDetailPath('invalid'));

  const normalized = resolveAdminClientsPath([
    'page-1',
    'per-page-20',
    'date-from-2026-02-02',
    'date-to-2026-02-01',
  ]);

  assert.equal(normalized.kind, 'registry');

  if (normalized.kind === 'registry')
    assert.equal(normalized.canonicalPath, base);
});

//===================================================================

test('Admin client statistics accept owner-first canonical sales periods and reject invalid segments', () => {
  const options = { allowOwner: true, allowPharmacy: true };

  const filters = [
    `owner-id-${ownerId}`,
    `pharmacy-id-${pharmacyId}`,
    'year-2025',
    'month-01',
  ];

  const result = resolveAdminClientsPath([clientId, 'statistics', ...filters]);

  assert.equal(result.kind, 'detail');

  const period = parseSalesChartSegments(filters, options);

  assert.equal(
    buildSalesChartPath(`${base}/${clientId}/statistics`, period, options),
    `${base}/${clientId}/statistics/${filters.join('/')}`
  );

  for (const bad of [
    [`pharmacy-id-${pharmacyId}`],
    ['year-2025', 'month-13'],
    ['year-2025', 'year-2026'],
    ['owner-id-invalid'],
    ['page-2'],
  ])
    assert.equal(
      resolveAdminClientsPath([clientId, 'statistics', ...bad]).kind,
      'invalid'
    );

  assert.throws(() => parseSalesChartSegments([`owner-id-${ownerId}`]));
});

//===================================================================

test('Client pharmacy filters require an owner before selecting a pharmacy', () => {
  const filters = [
    `owner-id-${ownerId}`,
    `pharmacy-id-${pharmacyId}`,
    'region-odesa%20region',
    'status-active',
    'per-page-50',
    'page-2',
  ];

  const result = resolveAdminClientsPath([clientId, 'pharmacies', ...filters]);

  assert.equal(result.kind, 'detail');

  const parsed = parseAdminClientPharmaciesSegments(filters);

  assert.equal(parsed.pharmacyId, pharmacyId);
  assert.equal(parsed.region, 'odesa region');
  assert.equal(parsed.page, 2);

  assert.equal(
    buildAdminClientPharmaciesPath(clientId, parsed),
    `${base}/${clientId}/pharmacies/${filters.join('/')}`
  );

  assert.equal(
    resolveAdminClientsPath([clientId, 'pharmacies', 'rating-4-5']).kind,
    'invalid'
  );

  assert.equal(
    resolveAdminClientsPath([clientId, 'pharmacies', 'pharmacy-id-invalid'])
      .kind,
    'invalid'
  );

  assert.equal(
    resolveAdminClientsPath([clientId, 'pharmacies', 'page-2', 'page-3']).kind,
    'invalid'
  );

  assert.equal(
    resolveAdminClientsPath([`pharmacy-id-${pharmacyId}`]).kind,
    'invalid'
  );

  assert.equal(
    resolveAdminClientsPath([
      clientId,
      'pharmacies',
      `pharmacy-id-${pharmacyId}`,
    ]).kind,
    'invalid'
  );

  assert.equal(
    buildAdminClientPharmaciesPath(clientId, {
      ...parsed,
      ownerId: '',
    }).includes('pharmacy-id-'),
    false
  );
});

//===================================================================

test('Client purchased products round-trip global and owner-scoped filters and reject malformed routes', () => {
  const filters = [
    `owner-id-${ownerId}`,
    `product-id-${pharmacyId}`,
    'category-medical_devices',
    'status-blocked',
    'date-from-2026-01-01',
    'date-to-2026-12-31',
    'per-page-50',
    'page-2',
  ];

  const state = parseAdminClientProductsSegments(filters);

  assert.equal(
    buildAdminClientProductsPath(clientId, state),
    `${base}/${clientId}/products/${filters.join('/')}`
  );

  assert.equal(
    resolveAdminClientsPath([clientId, 'products', ...filters]).kind,
    'detail'
  );

  assert.equal(
    resolveAdminClientsPath([clientId, 'products', `product-id-${pharmacyId}`])
      .kind,
    'detail'
  );

  for (const invalid of [
    ['status-new'],
    ['category-'],
    ['date-from-2026-02-30'],
    ['date-from-2026-03-01', 'date-to-2026-01-01'],
    ['owner-id-invalid'],
    ['page-0'],
    ['per-page-25'],
    ['page-2', 'page-3'],
    [`pharmacy-id-${pharmacyId}`],
    ['rating-5'],
  ]) {
    assert.equal(
      resolveAdminClientsPath([clientId, 'products', ...invalid]).kind,
      'invalid'
    );
  }
});

//===================================================================

test('Client comments pagination round-trips and rejects unrelated filters', () => {
  const segments = ['per-page-50', 'page-2'];

  assert.equal(
    buildAdminClientCommentsPath(
      clientId,
      parseAdminClientCommentsSegments(segments)
    ),
    `${base}/${clientId}/comments/per-page-50/page-2`
  );

  assert.equal(
    buildAdminClientCommentsPath(
      clientId,
      parseAdminClientCommentsSegments(['page-1', 'per-page-20'])
    ),
    `${base}/${clientId}/comments`
  );

  assert.equal(
    resolveAdminClientsPath([clientId, 'comments', ...segments]).kind,
    'detail'
  );

  for (const invalid of [
    ['page-0'],
    ['page-1000001'],
    ['per-page-25'],
    ['page-2', 'page-3'],
    ['status-active'],
  ]) {
    assert.equal(
      resolveAdminClientsPath([clientId, 'comments', ...invalid]).kind,
      'invalid'
    );
  }
});

//===================================================================

test('Client activity URL supports only Admin client actions and scoped filters', () => {
  const segments = [
    'date-from-2026-01-01',
    'date-to-2026-12-31',
    'section-clients',
    'change-type-client-admin-comment-created',
    'changed-by-admin-employee',
    `actor-id-${ownerId}`,
    'page-2',
    'per-page-50',
  ];

  const state = parseAdminClientActivitySegments(segments);

  assert.equal(state.action, 'client.adminComment.created');
  assert.equal(state.section, 'clients');
  assert.equal(state.actorType, 'employee');
  assert.equal(state.ownerUserId, '');

  assert.equal(
    buildAdminClientActivityPath(clientId, state),
    `${base}/${clientId}/activity/${segments.join('/')}`
  );

  assert.equal(
    resolveAdminClientsPath([clientId, 'activity', ...segments]).kind,
    'detail'
  );

  assert.equal(
    parseAdminClientActivitySegments(['changed-by-client']).actorType,
    'client'
  );

  assert.equal(
    buildAdminClientActivityPath(
      clientId,
      parseAdminClientActivitySegments(['page-1', 'per-page-20'])
    ),
    `${base}/${clientId}/activity`
  );

  const legacy = parseAdminClientActivitySegments([
    'change-type-client-admin-comment-created',
  ]);

  assert.equal(legacy.section, 'clients');
  assert.equal(legacy.action, 'client.adminComment.created');

  assert.equal(
    buildAdminClientActivityPath(clientId, legacy),
    `${base}/${clientId}/activity/section-clients/change-type-client-admin-comment-created`
  );

  assert.equal(
    parseAdminClientActivitySegments(['section-clients']).section,
    'clients'
  );

  for (const invalid of [
    ['section-clients', 'section-clients'],
    ['section-pharmacies', 'change-type-client-admin-comment-created'],
    ['change-type-client-comment-created'],
    ['change-type-pharmacy-created'],
    ['changed-by-pharmacy-employee'],
    [`owner-id-${ownerId}`],
    ['section-pharmacies'],
    ['page-10001'],
    ['page-0'],
    ['page-1', 'page-2'],
    ['date-from-2026-02-30'],
    ['date-from-2026-12-31', 'date-to-2026-01-01'],
    ['per-page-25'],
    ['actor-id-invalid'],
    ['unknown'],
  ]) {
    assert.equal(
      resolveAdminClientsPath([clientId, 'activity', ...invalid]).kind,
      'invalid'
    );
  }
});

//===================================================================

test('owner Clients route preserves fixed scope across filters, paging and reset', () => {
  const base = `/admin/pharmacy-owners/${ownerId}/clients`;

  assert.equal(buildAdminOwnerClientsPath(ownerId.toUpperCase()), base);

  const filters = {
    pharmacyId,
    clientId,
    status: 'blocked',
    perPage: 50,
    page: 2,
  } as const;

  const path = buildAdminOwnerClientsPath(ownerId, filters);

  assert.equal(
    path,
    `${base}/pharmacy-id-${pharmacyId}/client-id-${clientId}/status-blocked/per-page-50/page-2`
  );

  const parsed = resolveAdminOwnerClientsPath(
    ownerId,
    path.slice(base.length + 1).split('/')
  );

  assert.equal(parsed.kind, 'registry');

  if (parsed.kind !== 'registry') return;

  assert.equal(parsed.filters.ownerId, ownerId);
  assert.equal(parsed.filters.pharmacyId, pharmacyId);
  assert.equal(parsed.canonicalPath, path);

  assert.equal(
    buildAdminOwnerClientsPath(ownerId, { perPage: 50 }),
    `${base}/per-page-50`
  );

  assert.throws(() =>
    buildAdminOwnerClientsPath(ownerId, { ownerId: pharmacyId })
  );

  for (const segments of [
    [`owner-id-${pharmacyId}`],
    [`owner-id-${ownerId}`],
    ['unknown'],
    ['page-2', 'page-3'],
    ['pharmacy-id-invalid'],
  ]) {
    assert.equal(
      resolveAdminOwnerClientsPath(ownerId, segments).kind,
      'invalid'
    );
  }

  assert.equal(resolveAdminOwnerClientsPath('invalid').kind, 'invalid');
});

//===================================================================

test('pharmacy Clients paths preserve the fixed scope and canonicalize all registry filters', () => {
  const base = `/admin/pharmacies/${pharmacyId}/clients`;

  const filters = {
    ownerId,
    pharmacyId,
    clientId,
    status: 'blocked',
    successfulOrders: 'successful',
    createdFrom: '2026-01-01',
    createdTo: '2026-12-31',
    perPage: 50,
    page: 2,
  } as const;

  const path = buildAdminPharmacyClientsPath(pharmacyId.toUpperCase(), filters);

  assert.equal(
    path,
    `${base}/client-id-${clientId}/status-blocked/successful-orders-successful/date-from-2026-01-01/date-to-2026-12-31/per-page-50/page-2`
  );

  const parsed = resolveAdminPharmacyClientsPath(
    pharmacyId,
    path.slice(base.length + 1).split('/')
  );

  assert.equal(parsed.kind, 'registry');

  if (parsed.kind !== 'registry') throw new Error('Expected pharmacy registry');

  assert.deepEqual(parsed.filters, { ...filters, ownerId: undefined });
  assert.equal(parsed.canonicalPath, path);

  assert.equal(
    buildAdminPharmacyClientsPath(pharmacyId, {
      ownerId,
      pharmacyId,
      perPage: 50,
      page: 1,
    }),
    `${base}/per-page-50`
  );

  assert.deepEqual(
    resolveAdminPharmacyClientsPath(pharmacyId, ['page-1', 'per-page-20']),
    resolveAdminPharmacyClientsPath(pharmacyId)
  );
});

//===================================================================

test('pharmacy Clients URLs reject foreign or redundant scopes and non-registry segments', () => {
  for (const segments of [
    [`owner-id-${ownerId}`],
    [`pharmacy-id-${pharmacyId}`],
    [`pharmacy-id-${ownerId}`],
    [`owner-id-${ownerId}`, `pharmacy-id-${pharmacyId}`],
    [`client-id-${clientId}`, `client-id-${ownerId}`],
    [clientId, 'activity'],
    ['unknown'],
    ['page-2', 'page-3'],
    ['client-id-invalid'],
  ]) {
    assert.equal(
      resolveAdminPharmacyClientsPath(pharmacyId, segments).kind,
      'invalid'
    );
  }

  assert.equal(resolveAdminPharmacyClientsPath('invalid').kind, 'invalid');

  assert.throws(() =>
    buildAdminPharmacyClientsPath(pharmacyId, { pharmacyId: ownerId })
  );

  assert.throws(() => buildAdminPharmacyClientsPath('invalid'));
});

//===================================================================

test('registry metadata is reusable only when row filters do not narrow date facets', () => {
  for (const filters of [
    {},
    { ownerId, pharmacyId },
    { page: 7, perPage: 50 as const },
    {
      ownerId,
      pharmacyId,
      createdFrom: '2026-01-01',
      createdTo: '2026-12-31',
    },
  ]) {
    assert.equal(canReuseAdminClientRegistryMetadata(filters), true);
  }

  for (const filters of [
    { clientId },
    { status: 'blocked' as const },
    { successfulOrders: 'successful' as const },
    { successfulOrders: 'repeat' as const },
    { successfulOrders: 'other' as const },
    { ownerId, pharmacyId, clientId, page: 2 },
  ]) {
    assert.equal(canReuseAdminClientRegistryMetadata(filters), false);
  }
});

//===================================================================

test('changing purchased-product owner clears dependent product and page but retains other filters', () => {
  const state = parseAdminClientProductsSegments([
    `owner-id-${ownerId}`,
    `product-id-${pharmacyId}`,
    'category-medical_devices',
    'status-active',
    'date-from-2026-01-01',
    'per-page-50',
    'page-3',
  ]);

  for (const nextOwner of ['', clientId]) {
    const next = changeAdminClientProductsOwner(state, nextOwner);

    assert.deepEqual(next, {
      ...state,
      ownerId: nextOwner,
      productId: '',
      page: 1,
    });

    assert.doesNotMatch(
      buildAdminClientProductsPath(clientId, next),
      /product-id-|page-3/
    );
  }

  assert.deepEqual(
    changeAdminClientProductsOwner(state, ownerId.toUpperCase()),
    {
      ...state,
      page: 1,
    }
  );
});

//===================================================================

test('Admin registry reuses scope metadata and nested client tabs avoid duplicate history entries', async () => {
  const read = (path: string) =>
    readFile(new URL(path, import.meta.url), 'utf8');

  const [registry, products, pharmacies, registryCss, detailCss] =
    await Promise.all([
      read('../../components/clients/AdminClientsList/AdminClientsList.tsx'),

      read(
        '../../components/clients/AdminClientProductsTab/AdminClientProductsTab.tsx'
      ),

      read(
        '../../components/clients/AdminClientPharmaciesTab/AdminClientPharmaciesTab.tsx'
      ),

      read(
        '../../components/clients/AdminClientsList/AdminClientsList.module.css'
      ),

      read(
        '../../components/clients/AdminClientPharmaciesTab/AdminClientPharmaciesTab.module.css'
      ),
    ]);

  assert.match(
    registry,
    /if \(listStatisticsKey !== null\) return;[\s\S]*?getAdminClients\(scopeQuery,/
  );

  assert.match(registry, /key: listStatisticsKey,\s*data: response/);
  assert.match(registry, /key: listStatisticsKey,\s*data: null,\s*error:/);
  assert.match(registry, /if \(listStatisticsKey !== null\) \{\s*setListRetry/);

  assert.match(
    products,
    /navigate\(changeAdminClientProductsOwner\(state, ownerId\)\)/
  );

  assert.match(
    products,
    /disabled=\{!data\?\.availableFirstOrderDates.length\}/
  );

  assert.match(
    products,
    /maxDate=\{data\?\.availableFirstOrderDates.at\(-1\)\}/
  );

  for (const tab of [products, pharmacies]) {
    assert.match(tab, /if \(path !== pathname\) window.history.pushState/);
  }

  for (const css of [registryCss, detailCss]) {
    assert.match(css, /grid-template-columns: minmax\(0, 1fr\);/);
  }
});
