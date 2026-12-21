import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_ACTIVITY_URL_STATE } from '@e-pharmacy/validation/audit';
import type { AdminOrderListQuery } from '@e-pharmacy/types/admin';

import {
  buildAdminOrderDrawerPath,
  buildAdminOrdersResetPath,
  countAdminOrderActiveFilters,
  getAdminOrderDrawerFilters,
} from './admin-orders-drawer-filters';

import {
  buildAdminOrderStatusPath,
  buildAdminOrderDetailPath,
  buildAdminOrderHistoryPath,
  resolveAdminOrderLegacyHistoryPath,
  resolveAdminOrderDetailPath,
  resolveAdminOrderDetailPathname,
  buildAdminOrdersPagePath,
  buildAdminOrdersPerPagePath,
  buildAdminOrdersPath,
  resolveAdminOrdersPath,
  resolveAdminOrdersRegistryPathname,
} from './admin-orders-paths';

import { buildAdminOrderScopeChangePath } from './admin-order-scope-options';

//===================================================================

const ownerId = '6a4e711a797ba960bd1f4535';
const pharmacyId = '6ac75e170642845c5d27fd6c';
const clientId = '6b212c670b3e85206bfd380c';
const orderId = '6b229c9571cccf0100f912f2';
const productId = '6b1a81e293202fe388fff7b5';

//===================================================================

const globalContext = { scope: 'global' } as const;

//===================================================================

const combinedQuery = {
  ...globalContext,
  ownerId,
  pharmacyId,
  clientId,
  orderId,
  deliveryMethod: 'postal_delivery',
  paymentMethod: 'bank_transfer',
  status: 'in_progress',
  createdByType: 'manager',
  dateFrom: '2026-12-12',
  dateTo: '2026-12-16',
  perPage: 50,
  page: 2,
} as const satisfies AdminOrderListQuery;

//===================================================================

const combinedSegments = [
  `owner-id-${ownerId}`,
  `pharmacy-id-${pharmacyId}`,
  `client-id-${clientId}`,
  `order-id-${orderId}`,
  'delivery-postal-delivery',
  'payment-bank-transfer',
  'status-in-progress',
  'created-by-manager',
  'date-from-2026-12-12',
  'date-to-2026-12-16',
  'per-page-50',
  'page-2',
];

//===================================================================

test('registry filters and pagination round-trip in the approved canonical order', () => {
  const canonicalPath = ['/admin/orders', ...combinedSegments].join('/');

  assert.equal(buildAdminOrdersPath(combinedQuery), canonicalPath);

  for (const segments of [combinedSegments, [...combinedSegments].reverse()]) {
    assert.deepEqual(resolveAdminOrdersPath(segments), {
      kind: 'registry',
      query: combinedQuery,
      canonicalPath,
    });
  }
});

//===================================================================

test('root defaults and equivalent noncanonical paths resolve to one URL', () => {
  const defaults = {
    kind: 'registry',
    query: { ...globalContext, page: 1, perPage: 20 },
    canonicalPath: '/admin/orders',
  };

  assert.deepEqual(resolveAdminOrdersPath([]), defaults);
  assert.deepEqual(resolveAdminOrdersPath(['page-1', 'per-page-20']), defaults);
  assert.equal(buildAdminOrdersPath(globalContext), '/admin/orders');

  assert.deepEqual(
    resolveAdminOrdersPath([
      'status-in_progress',
      `owner-id-${ownerId.toUpperCase()}`,
    ]),
    {
      kind: 'registry',

      query: {
        ...globalContext,
        ownerId,
        status: 'in_progress',
        page: 1,
        perPage: 20,
      },

      canonicalPath: `/admin/orders/owner-id-${ownerId}/status-in-progress`,
    }
  );
});

//===================================================================

test('each supported URL filter has a stable deep link', () => {
  for (const segments of [
    [`owner-id-${ownerId}`],
    [`owner-id-${ownerId}`, `pharmacy-id-${pharmacyId}`],
    [`client-id-${clientId}`],
    [`client-id-${clientId}`, `order-id-${orderId}`],
    ['order-number-EP-2026-123'],
    ['status-new'],
    ['status-in-progress'],
    ['status-successful'],
    ['status-rejected'],
    ['delivery-pickup'],
    ['payment-cash'],
    ['created-by-client'],
    ['created-by-manager'],
    ['date-from-2024-02-29'],
    ['date-to-2026-12-16'],
    ['date-from-2026-12-12', 'date-to-2026-12-16'],
    ['per-page-50'],
    ['per-page-100'],
    ['page-2'],
    ['page-10000'],
  ]) {
    const result = resolveAdminOrdersPath(segments);

    assert.equal(result.kind, 'registry');

    if (result.kind === 'registry')
      assert.equal(
        buildAdminOrdersPath(result.query),
        ['/admin/orders', ...segments].join('/')
      );
  }
});

//===================================================================

test('invalid, duplicate and incompatible segments never widen the global query', () => {
  for (const segments of [
    ['unknown'],
    ['scope-global'],
    ['scopeId-' + ownerId],
    ['owner-id-'],
    ['owner-id-invalid'],
    [`owner-id-${ownerId}\n`],
    [`pharmacy-id-${pharmacyId}`],
    [`owner-id-${ownerId}`, `owner-id-${ownerId}`],
    [`order-id-${orderId}`, 'order-number-EP-2026-123'],
    ['order-number-EP/123'],
    ['order-number-EP%2F123'],
    ['order-number-EP 123'],
    ['order-number-EP.123'],
    ['order-number-' + 'A'.repeat(81)],
    ['status-all'],
    ['status-invalid'],
    ['status-new', 'status-new'],
    ['delivery-unknown'],
    ['payment-card'],
    ['created-by-admin'],
    ['date-from-2026-02-29'],
    ['date-to-2026-12-32'],
    ['date-from-2026-12-16', 'date-to-2026-12-12'],
    ['page-0'],
    ['page-01'],
    ['page-1.5'],
    ['page-10001'],
    ['page-9007199254740993'],
    ['page-1', 'page-2'],
    ['per-page-10'],
    ['per-page-050'],
    ['per-page-20', 'per-page-50'],
    ['details', `order-id-${orderId}`],
    [orderId, 'history'],
  ]) {
    assert.deepEqual(
      resolveAdminOrdersPath(segments),
      { kind: 'invalid' },
      segments.join('/')
    );
  }

  assert.throws(
    () => buildAdminOrdersPath({ ...globalContext, pharmacyId }),
    TypeError
  );

  assert.throws(
    () =>
      buildAdminOrdersPath({
        ...globalContext,
        orderId,
        orderNumber: 'EP-123',
      }),

    TypeError
  );

  assert.throws(
    () => buildAdminOrdersPath({ ...globalContext, page: 10001 }),
    TypeError
  );
});

//===================================================================

test('embedded path contracts preserve fixed parent and supported filters', () => {
  const ownerContext = { scope: 'owner', scopeId: ownerId } as const;
  const ownerBase = `/admin/pharmacy-owners/${ownerId}/orders`;

  const ownerQuery = {
    ...ownerContext,
    pharmacyId,
    clientId,
    orderId,
    status: 'in_progress',
    page: 2,
    perPage: 50,
  } as const;

  const path = buildAdminOrdersPath(ownerQuery);

  assert.deepEqual(resolveAdminOrdersRegistryPathname(path, ownerContext), {
    kind: 'registry',
    query: ownerQuery,
    canonicalPath: path,
  });

  assert.deepEqual(resolveAdminOrdersRegistryPathname(path), {
    kind: 'invalid',
  });

  assert.deepEqual(
    resolveAdminOrdersRegistryPathname(path, {
      ...ownerContext,
      scopeId: clientId,
    }),

    { kind: 'invalid' }
  );

  assert.deepEqual(
    resolveAdminOrdersRegistryPathname(
      `${ownerBase}/owner-id-${clientId}`,
      ownerContext
    ),

    { kind: 'invalid' }
  );

  assert.equal(countAdminOrderActiveFilters(ownerQuery), 4);

  assert.equal(
    buildAdminOrdersResetPath(ownerQuery),
    `${ownerBase}/per-page-50`
  );

  assert.equal(
    buildAdminOrderScopeChangePath(ownerQuery, 'pharmacy', ''),
    `${ownerBase}/status-in-progress/per-page-50`
  );

  for (const [query, segments, base] of [
    [
      { scope: 'owner', scopeId: ownerId, pharmacyId },
      [`pharmacy-id-${pharmacyId}`],
      `/admin/pharmacy-owners/${ownerId}/orders`,
    ],
    [
      { scope: 'pharmacy', scopeId: pharmacyId, clientId },
      [`client-id-${clientId}`],
      `/admin/pharmacies/${pharmacyId}/orders`,
    ],
    [
      { scope: 'product', scopeId: productId, ownerId, pharmacyId },
      [`owner-id-${ownerId}`, `pharmacy-id-${pharmacyId}`],
      `/admin/products/${productId}/related-orders`,
    ],
    [
      { scope: 'client', scopeId: clientId, ownerId, pharmacyId },
      [`owner-id-${ownerId}`, `pharmacy-id-${pharmacyId}`],
      `/admin/clients/${clientId}/orders`,
    ],
  ] as const) {
    const state = {
      ...query,
      status: 'successful',
      page: 2,
      perPage: 20,
    } as const;

    const filters = [...segments, 'status-successful', 'page-2'];
    const canonicalPath = [base, ...filters].join('/');

    assert.equal(buildAdminOrdersPath(state), canonicalPath);

    assert.deepEqual(
      resolveAdminOrdersPath(filters, {
        scope: query.scope,
        scopeId: query.scopeId.toUpperCase(),
      }),

      { kind: 'registry', query: state, canonicalPath }
    );
  }
});

//===================================================================

test('embedded routes reject attempts to override a fixed or restricted scope', () => {
  for (const [segments, context] of [
    [[`owner-id-${ownerId}`], { scope: 'owner', scopeId: ownerId }],
    [[`pharmacy-id-${pharmacyId}`], { scope: 'pharmacy', scopeId: pharmacyId }],
    [[`owner-id-${ownerId}`], { scope: 'pharmacy', scopeId: pharmacyId }],
    [[`client-id-${clientId}`], { scope: 'client', scopeId: clientId }],
    [[`pharmacy-id-${pharmacyId}`], { scope: 'client', scopeId: clientId }],
    [[`pharmacy-id-${pharmacyId}`], { scope: 'product', scopeId: productId }],
    [['payment-cash'], { scope: 'product', scopeId: productId }],
    [['delivery-pickup'], { scope: 'product', scopeId: productId }],
    [['created-by-manager'], { scope: 'product', scopeId: productId }],
    [[], { scope: 'owner' }],
    [[], { scope: 'owner', scopeId: 'invalid' }],
    [[], { scope: 'global', scopeId: ownerId }],
  ] as const) {
    assert.deepEqual(resolveAdminOrdersPath(segments, context), {
      kind: 'invalid',
    });
  }
});

//===================================================================

test('status cards toggle only the status and reset pagination', () => {
  const selected = buildAdminOrderStatusPath(combinedQuery, 'successful');

  assert.equal(
    selected,
    buildAdminOrdersPath({ ...combinedQuery, status: 'successful', page: 1 })
  );

  const cleared = buildAdminOrderStatusPath(combinedQuery, 'in_progress');

  assert.equal(
    cleared,
    buildAdminOrdersPath({ ...combinedQuery, status: undefined, page: 1 })
  );

  assert.equal(
    buildAdminOrderStatusPath(globalContext, 'in_progress'),
    '/admin/orders/status-in-progress'
  );
});

//===================================================================

test('client registry does not read noncanonical or non-registry destinations', () => {
  const path = buildAdminOrdersPath(combinedQuery);

  for (const candidate of ['/admin/orders', path]) {
    const resolution = resolveAdminOrdersRegistryPathname(candidate);

    assert.equal(resolution.kind, 'registry');

    if (resolution.kind === 'registry')
      assert.equal(resolution.canonicalPath, candidate);
  }

  for (const candidate of [
    '/admin/orders/page-1',
    '/admin/orders/page-2/status-new',
    '/admin/orders/status-bad',
    `/admin/orders/pharmacy-id-${pharmacyId}`,
    `/admin/orders/details/order-id-${orderId}`,
    `/admin/orders/${orderId}/history`,
    '/admin/orders-unrelated',
    '/admin/clients',
  ]) {
    assert.deepEqual(resolveAdminOrdersRegistryPathname(candidate), {
      kind: 'invalid',
    });
  }
});

//===================================================================

test('drawer values map URL defaults to All and exact canonical segments', () => {
  const defaults = getAdminOrderDrawerFilters(globalContext);

  assert.deepEqual(defaults, {
    date: { from: '', to: '' },
    deliveryMethod: 'all',
    paymentMethod: 'all',
    status: 'all',
    createdByType: 'all',
  });

  for (const [filters, segment] of [
    [{ ...defaults, deliveryMethod: 'pickup' }, 'delivery-pickup'],
    [{ ...defaults, paymentMethod: 'cash' }, 'payment-cash'],
    [{ ...defaults, status: 'in_progress' }, 'status-in-progress'],
    [{ ...defaults, createdByType: 'manager' }, 'created-by-manager'],
    [
      { ...defaults, date: { from: '2026-12-12', to: '2026-12-16' } },
      'date-from-2026-12-12/date-to-2026-12-16',
    ],
    [
      { ...defaults, date: { from: '', to: '2026-12-16' } },
      'date-to-2026-12-16',
    ],
  ] as const) {
    const path = buildAdminOrderDrawerPath(globalContext, filters);

    assert.equal(path, `/admin/orders/${segment}`);

    const resolved = resolveAdminOrdersRegistryPathname(path);

    assert.equal(resolved.kind, 'registry');

    if (resolved.kind === 'registry')
      assert.deepEqual(getAdminOrderDrawerFilters(resolved.query), filters);
  }
});

//===================================================================

test('drawer changes preserve scopes, exact order and page size, reset only page on change', () => {
  const selected = getAdminOrderDrawerFilters(combinedQuery);

  assert.equal(
    buildAdminOrderDrawerPath(combinedQuery, selected),
    buildAdminOrdersPath(combinedQuery)
  );

  const changed = {
    ...selected,
    deliveryMethod: 'all',
    status: 'successful',
    date: { from: '', to: '' },
  } as const;

  assert.equal(
    buildAdminOrderDrawerPath(combinedQuery, changed),

    buildAdminOrdersPath({
      ...combinedQuery,
      deliveryMethod: undefined,
      status: 'successful',
      dateFrom: undefined,
      dateTo: undefined,
      page: 1,
    })
  );

  const legacy = {
    ...combinedQuery,
    orderId: undefined,
    orderNumber: 'EP-123',
  };

  assert.equal(
    buildAdminOrderDrawerPath(legacy, changed),

    buildAdminOrdersPath({
      ...legacy,
      deliveryMethod: undefined,
      status: 'successful',
      dateFrom: undefined,
      dateTo: undefined,
      page: 1,
    })
  );

  assert.throws(
    () =>
      buildAdminOrderDrawerPath(combinedQuery, {
        ...selected,
        date: { from: '2026-12-16', to: '2026-12-12' },
      }),
    TypeError
  );
});

//===================================================================

test('product drawer preserves fixed product and rejects unsupported method filters', () => {
  const fixed = {
    scope: 'product',
    scopeId: productId,
    ownerId,
    pharmacyId,
    clientId,
    perPage: 50,
    page: 2,
  } as const;

  const filters = getAdminOrderDrawerFilters(fixed);

  assert.equal(
    buildAdminOrderDrawerPath(fixed, { ...filters, status: 'new' }),
    buildAdminOrdersPath({ ...fixed, status: 'new', page: 1 })
  );

  assert.throws(
    () =>
      buildAdminOrderDrawerPath(fixed, { ...filters, paymentMethod: 'cash' }),
    TypeError
  );
});

//===================================================================

test('drawer active count and Reset include upstream selections, date range once, and legacy order number once', () => {
  assert.equal(countAdminOrderActiveFilters(combinedQuery), 9);

  assert.equal(
    countAdminOrderActiveFilters({
      ...combinedQuery,
      orderId: undefined,
      orderNumber: 'EP-123',
    }),
    9
  );

  assert.equal(
    countAdminOrderActiveFilters({ ...globalContext, dateTo: '2026-12-16' }),
    1
  );

  assert.equal(
    countAdminOrderActiveFilters({ ...globalContext, page: 2, perPage: 50 }),
    0
  );

  assert.equal(
    buildAdminOrdersResetPath(combinedQuery),
    '/admin/orders/per-page-50'
  );

  for (const [scope, scopeId] of [
    ['owner', ownerId],
    ['pharmacy', pharmacyId],
    ['client', clientId],
    ['product', productId],
  ] as const) {
    const fixed = { scope, scopeId, perPage: 100, page: 3 } as const;

    assert.equal(countAdminOrderActiveFilters(fixed), 0);

    assert.equal(
      buildAdminOrdersResetPath({ ...fixed, orderId, status: 'in_progress' }),
      buildAdminOrdersPath({ scope, scopeId, perPage: 100, page: 1 })
    );
  }
});

//===================================================================

test('full registry filter lifecycle counts each group, preserves page size and replays canonical URLs', () => {
  const history: string[] = [];

  const initial = resolveAdminOrdersRegistryPathname(
    '/admin/orders/per-page-50/page-2'
  );

  assert.equal(initial.kind, 'registry');

  if (initial.kind !== 'registry') assert.fail('Expected registry');

  let query = initial.query;

  const apply = (path: string, count: number) => {
    const resolved = resolveAdminOrdersRegistryPathname(path);

    assert.equal(resolved.kind, 'registry');

    if (resolved.kind !== 'registry') assert.fail('Expected registry');

    assert.equal(resolved.query.perPage, 50);
    assert.equal(resolved.query.page, 1);
    assert.equal(countAdminOrderActiveFilters(resolved.query), count);
    assert.equal(buildAdminOrdersPath(resolved.query), path);
    history.push(path);
    query = resolved.query;
  };

  apply(buildAdminOrderScopeChangePath(query, 'owner', ownerId), 1);
  apply(buildAdminOrderScopeChangePath(query, 'pharmacy', pharmacyId), 2);
  apply(buildAdminOrderScopeChangePath(query, 'client', clientId), 3);
  apply(buildAdminOrderScopeChangePath(query, 'order', orderId), 4);

  apply(
    buildAdminOrderDrawerPath(query, {
      ...getAdminOrderDrawerFilters(query),
      deliveryMethod: 'pickup',
    }),
    5
  );

  apply(
    buildAdminOrderDrawerPath(query, {
      ...getAdminOrderDrawerFilters(query),
      paymentMethod: 'cash',
    }),
    6
  );

  apply(buildAdminOrderStatusPath(query, 'in_progress'), 7);
  assert.equal(getAdminOrderDrawerFilters(query).status, 'in_progress');

  apply(
    buildAdminOrderDrawerPath(query, {
      ...getAdminOrderDrawerFilters(query),
      createdByType: 'manager',
    }),
    8
  );

  apply(
    buildAdminOrderDrawerPath(query, {
      ...getAdminOrderDrawerFilters(query),
      date: { from: '2026-12-12', to: '2026-12-16' },
    }),
    9
  );

  const all = history.at(-1)!;

  assert.equal(query.ownerId, ownerId);
  assert.equal(query.pharmacyId, pharmacyId);
  assert.equal(query.clientId, clientId);
  assert.equal(query.orderId, orderId);

  // Independent filter clear/toggle, then upstream clearing.
  apply(
    buildAdminOrderDrawerPath(query, {
      ...getAdminOrderDrawerFilters(query),
      date: { from: '', to: '' },
    }),
    8
  );

  apply(buildAdminOrderStatusPath(query, 'in_progress'), 7);
  assert.equal(getAdminOrderDrawerFilters(query).status, 'all');
  apply(buildAdminOrderScopeChangePath(query, 'pharmacy', ''), 4);
  assert.equal(query.ownerId, ownerId);
  assert.equal(query.pharmacyId, undefined);
  assert.equal(query.clientId, undefined);
  assert.equal(query.orderId, undefined);
  assert.equal(query.deliveryMethod, 'pickup');
  assert.equal(query.paymentMethod, 'cash');
  assert.equal(query.createdByType, 'manager');
  apply(buildAdminOrdersResetPath(query), 0);
  assert.equal(history.at(-1), '/admin/orders/per-page-50');

  // Back/Forward/reload are URL-derived, never cached selected values.
  for (const path of [...history].reverse().concat(history)) {
    const restored = resolveAdminOrdersRegistryPathname(path);

    assert.equal(restored.kind, 'registry');

    if (restored.kind === 'registry')
      assert.equal(buildAdminOrdersPath(restored.query), path);
  }

  const restoredAll = resolveAdminOrdersRegistryPathname(all);

  assert.equal(restoredAll.kind, 'registry');

  if (restoredAll.kind === 'registry')
    assert.equal(countAdminOrderActiveFilters(restoredAll.query), 9);
});

//===================================================================

test('every single filter counts once and Reset removes it, including partial dates and exact legacy number', () => {
  for (const optional of [
    { ownerId },
    { ownerId, pharmacyId },
    { clientId },
    { orderId },
    { orderNumber: 'EP-123' },
    { dateFrom: '2026-12-12' },
    { dateTo: '2026-12-16' },
    { dateFrom: '2026-12-12', dateTo: '2026-12-16' },
    { deliveryMethod: 'postal_delivery' },
    { paymentMethod: 'bank_transfer' },
    { status: 'successful' },
    { createdByType: 'client' },
  ] as const) {
    const selected = {
      ...globalContext,
      ...optional,
      page: 2,
      perPage: 100,
    } as const;

    assert.equal(
      countAdminOrderActiveFilters(selected),
      'pharmacyId' in optional ? 2 : 1
    );

    assert.equal(
      buildAdminOrdersResetPath(selected),
      '/admin/orders/per-page-100'
    );

    assert.equal(
      buildAdminOrderDrawerPath(selected, getAdminOrderDrawerFilters(selected)),
      buildAdminOrdersPath(selected)
    );
  }
});

//===================================================================

test('page size and page navigation preserve all filters and fixed scope', () => {
  const path = buildAdminOrdersPagePath(combinedQuery, 3);

  assert.equal(path, buildAdminOrdersPath({ ...combinedQuery, page: 3 }));

  const resized = buildAdminOrdersPerPagePath(combinedQuery, 100);

  assert.equal(
    resized,
    buildAdminOrdersPath({ ...combinedQuery, perPage: 100, page: 1 })
  );

  assert.equal(
    buildAdminOrdersPerPagePath(combinedQuery, 50),
    buildAdminOrdersPath(combinedQuery)
  );

  assert.equal(
    buildAdminOrdersPagePath(combinedQuery, 2),
    buildAdminOrdersPath(combinedQuery)
  );

  assert.equal(
    buildAdminOrdersPerPagePath({ ...globalContext, page: 2, perPage: 20 }, 50),
    '/admin/orders/per-page-50'
  );

  assert.equal(
    buildAdminOrdersPagePath({ ...globalContext, page: 1, perPage: 20 }, 2),
    '/admin/orders/page-2'
  );

  const fixed = {
    scope: 'owner',
    scopeId: ownerId,
    pharmacyId,
    page: 2,
    perPage: 50,
  } as const;

  assert.equal(
    buildAdminOrdersPagePath(fixed, 3),
    `/admin/pharmacy-owners/${ownerId}/orders/pharmacy-id-${pharmacyId}/per-page-50/page-3`
  );

  assert.equal(
    buildAdminOrdersPerPagePath(fixed, 20),
    `/admin/pharmacy-owners/${ownerId}/orders/pharmacy-id-${pharmacyId}`
  );

  assert.equal(
    buildAdminOrderDetailPath(orderId.toUpperCase()),
    `/admin/orders/details/order-id-${orderId}`
  );

  assert.throws(() => buildAdminOrderDetailPath('bad'));
  assert.throws(() => buildAdminOrdersPagePath(combinedQuery, 10001));
});

//===================================================================

test('order details and four canonical tabs are independent of global filters and legacy history', () => {
  const base = `/admin/orders/details/order-id-${orderId}`;

  for (const tab of [
    'products',
    'delivery-method',
    'payment-method',
    'history',
  ] as const) {
    const path = tab === 'products' ? base : `${base}/${tab}`;

    assert.equal(buildAdminOrderDetailPath(orderId.toUpperCase(), tab), path);

    assert.deepEqual(resolveAdminOrderDetailPathname(path), {
      orderId,
      tab,

      ...(tab === 'history'
        ? { historyState: DEFAULT_ACTIVITY_URL_STATE }
        : {}),

      canonicalPath: path,
    });
  }

  assert.deepEqual(
    resolveAdminOrderDetailPath([
      `ORDER-ID-${orderId.toUpperCase()}`,
      'products',
    ]),
    { orderId, tab: 'products', canonicalPath: base }
  );

  assert.equal(
    resolveAdminOrderDetailPathname(`/admin/orders/${orderId}/history`),
    null
  );

  for (const segments of [
    [],
    [orderId],
    ['order-id-invalid'],
    [`order-id-${orderId}`, 'comments'],
    [`order-id-${orderId}`, 'status-new'],
    [`order-id-${orderId}`, 'delivery-method', 'page-2'],
    [`order-id-${orderId}`, 'constructor'],
    [`order-id-${orderId}`, ''],
    [`order-id-${orderId}?scope=global`],
  ]) {
    assert.equal(resolveAdminOrderDetailPath(segments), null);
  }

  assert.equal(
    resolveAdminOrdersPath(['details', `order-id-${orderId}`]).kind,
    'invalid'
  );

  assert.equal(
    resolveAdminOrderDetailPathname(`${base}?pharmacyId=${pharmacyId}`),
    null
  );
});

//===================================================================

test('history path restores scoped filters and pagination, normalizes legacy links without changing the order', () => {
  const state = {
    ...DEFAULT_ACTIVITY_URL_STATE,
    section: 'orders',
    action: 'order.status.changed',
    employeeUserId: clientId,
    dateFrom: '2026-12-12',
    dateTo: '2026-12-16',
    page: 2,
    perPage: 50,
  } as const;

  const base = buildAdminOrderDetailPath(orderId, 'history');

  const suffix = [
    'date-from-2026-12-12',
    'date-to-2026-12-16',
    'section-orders',
    'change-type-order-status-changed',
    `actor-id-${clientId}`,
    'page-2',
    'per-page-50',
  ];

  assert.equal(
    buildAdminOrderHistoryPath(orderId, state),
    [base, ...suffix].join('/')
  );

  assert.deepEqual(
    resolveAdminOrderDetailPathname([base, ...suffix].join('/')),
    {
      orderId,
      tab: 'history',
      historyState: state,
      canonicalPath: [base, ...suffix].join('/'),
    }
  );

  assert.equal(
    resolveAdminOrderLegacyHistoryPath(orderId.toUpperCase(), suffix),
    [base, ...suffix].join('/')
  );

  for (const slug of ['comment-created', 'comment-deleted']) {
    const privateSuffix = suffix.map((segment) =>
      segment === 'change-type-order-status-changed'
        ? `change-type-order-${slug}`
        : segment
    );

    const canonicalPath = [
      base,
      ...suffix.filter((segment) => !segment.startsWith('change-type-')),
    ].join('/');

    assert.deepEqual(
      resolveAdminOrderDetailPathname([base, ...privateSuffix].join('/')),
      {
        orderId,
        tab: 'history',
        historyState: { ...state, action: '' },
        canonicalPath,
      }
    );
  }

  assert.equal(resolveAdminOrderLegacyHistoryPath('invalid', suffix), null);

  assert.equal(
    resolveAdminOrderLegacyHistoryPath(orderId, [
      'change-type-order-updated',
      `owner-id-${ownerId}`,
      'page-10001',
      'changed-by-admin-employee',
    ]),
    base + '/section-orders/change-type-order-updated'
  );

  assert.equal(
    resolveAdminOrderLegacyHistoryPath(orderId, [
      'section-products',
      'change-type-product-updated',
    ]),
    base
  );

  assert.equal(
    resolveAdminOrderDetailPath([
      `order-id-${orderId}`,
      'history',
      `order-id-${ownerId}`,
    ])?.orderId,
    orderId
  );
});
