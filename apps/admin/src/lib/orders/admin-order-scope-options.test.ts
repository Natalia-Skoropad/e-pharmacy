import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type {
  AdminOrderListQuery,
  AdminOrderOptionsResponse,
} from '@e-pharmacy/types/admin';

import { createAdminOrderReadClient } from '@/lib/api/admin-orders-read';
import { adminApiRoutes } from '@/lib/api/routes/admin-api-routes';

import { getAdminOrderScopePresentation } from '@/components/orders/AdminOrderScopeSelect/admin-order-scope-presentation';

import { buildAdminOrdersPath } from './admin-orders-paths';

import {
  buildAdminOrderScopeChangePath,
  buildAdminOrderScopeOptionsQuery,
  getAdminOrderScopeOptionContext,
  loadAdminOrderScopeOptionPage,
  mergeAdminOrderOptionPage,
  sanitizeAdminOrderOptionSearch,
} from './admin-order-scope-options';

//===================================================================

const ownerId = 'a'.repeat(24);
const pharmacyId = 'b'.repeat(24);
const clientId = 'c'.repeat(24);
const orderId = 'd'.repeat(24);
const otherOwnerId = 'e'.repeat(24);
const otherPharmacyId = 'f'.repeat(24);

//===================================================================

const globalQuery = { scope: 'global' } as const;

//===================================================================

const fullQuery = {
  ...globalQuery,
  ownerId,
  pharmacyId,
  clientId,
  orderId,
  deliveryMethod: 'pickup',
  paymentMethod: 'cash',
  status: 'in_progress',
  createdByType: 'manager',
  dateFrom: '2026-12-12',
  dateTo: '2026-12-16',
  page: 3,
  perPage: 50,
} as const satisfies AdminOrderListQuery;

//===================================================================

const ownerContext = getAdminOrderScopeOptionContext(globalQuery, 'owner')!;

//===================================================================

const emptyResponse: AdminOrderOptionsResponse = {
  items: [],
  selected: null,
  total: 0,
  totalPages: 0,
  page: 1,
  perPage: 50,
};

//===================================================================

test('owner and pharmacy candidates omit own/downstream filters, status and pagination', () => {
  assert.deepEqual(getAdminOrderScopeOptionContext(fullQuery, 'owner'), {
    scope: 'global',
    kind: 'owner',
  });

  assert.deepEqual(getAdminOrderScopeOptionContext(fullQuery, 'pharmacy'), {
    scope: 'global',
    kind: 'pharmacy',
    ownerId,
  });

  assert.equal(getAdminOrderScopeOptionContext(globalQuery, 'pharmacy'), null);

  assert.deepEqual(
    buildAdminOrderScopeOptionsQuery(ownerContext, ownerId, '  Owner  ', 2),
    {
      scope: 'global',
      kind: 'owner',
      selectedId: ownerId,
      search: 'Owner',
      page: 2,
      perPage: 50,
    }
  );

  assert.deepEqual(
    buildAdminOrderScopeOptionsQuery(ownerContext, '', '   ', 1),
    { scope: 'global', kind: 'owner', page: 1, perPage: 50 }
  );
});

//===================================================================

test('fixed parent scope is retained and cannot be overridden', () => {
  const fixedOwner = { scope: 'owner', scopeId: ownerId } as const;
  const fixedPharmacy = { scope: 'pharmacy', scopeId: pharmacyId } as const;
  const fixedClient = { scope: 'client', scopeId: clientId } as const;

  assert.equal(getAdminOrderScopeOptionContext(fixedOwner, 'owner'), null);

  assert.deepEqual(getAdminOrderScopeOptionContext(fixedOwner, 'pharmacy'), {
    ...fixedOwner,
    kind: 'pharmacy',
  });

  assert.equal(
    getAdminOrderScopeOptionContext(fixedPharmacy, 'pharmacy'),
    null
  );

  assert.equal(getAdminOrderScopeOptionContext(fixedPharmacy, 'owner'), null);
  assert.equal(getAdminOrderScopeOptionContext(fixedClient, 'pharmacy'), null);

  assert.deepEqual(
    getAdminOrderScopeOptionContext({ ...fixedClient, ownerId }, 'pharmacy'),
    { ...fixedClient, kind: 'pharmacy', ownerId }
  );

  const fixedProduct = { scope: 'product', scopeId: '1'.repeat(24) } as const;

  const productQuery = {
    ...fixedProduct,
    ownerId,
    pharmacyId,
    clientId,
    orderId,
    status: 'in_progress',
    page: 3,
    perPage: 50,
  } as const;

  assert.deepEqual(getAdminOrderScopeOptionContext(productQuery, 'owner'), {
    ...fixedProduct,
    kind: 'owner',
  });

  assert.equal(getAdminOrderScopeOptionContext(fixedProduct, 'pharmacy'), null);

  assert.deepEqual(getAdminOrderScopeOptionContext(productQuery, 'pharmacy'), {
    ...fixedProduct,
    kind: 'pharmacy',
    ownerId,
  });

  const base = `/admin/products/${fixedProduct.scopeId}/related-orders`;

  assert.equal(
    buildAdminOrderScopeChangePath(productQuery, 'owner', ''),
    `${base}/status-in-progress/per-page-50`
  );

  assert.equal(
    buildAdminOrderScopeChangePath(productQuery, 'owner', otherOwnerId),
    `${base}/owner-id-${otherOwnerId}/status-in-progress/per-page-50`
  );

  assert.equal(
    buildAdminOrderScopeChangePath(productQuery, 'pharmacy', ''),
    `${base}/owner-id-${ownerId}/status-in-progress/per-page-50`
  );

  assert.throws(
    () => buildAdminOrderScopeChangePath(fixedOwner, 'owner', otherOwnerId),
    TypeError
  );

  assert.throws(
    () => buildAdminOrderScopeChangePath(globalQuery, 'pharmacy', pharmacyId),
    TypeError
  );
});

//===================================================================

test('owner changes clear dependent filters but preserve independent state', () => {
  const expected = {
    ...fullQuery,
    ownerId: otherOwnerId,
    pharmacyId: undefined,
    clientId: undefined,
    orderId: undefined,
    page: 1,
  };

  assert.equal(
    buildAdminOrderScopeChangePath(fullQuery, 'owner', otherOwnerId),
    buildAdminOrdersPath(expected)
  );

  assert.equal(
    buildAdminOrderScopeChangePath(fullQuery, 'owner', ''),
    buildAdminOrdersPath({ ...expected, ownerId: undefined })
  );

  assert.equal(
    buildAdminOrderScopeChangePath(fullQuery, 'owner', ownerId),
    buildAdminOrdersPath(fullQuery)
  );
});

//===================================================================

test('pharmacy changes retain owner, clear client and both forms of order selection', () => {
  const query = { ...fullQuery, orderId: undefined, orderNumber: 'EP-123' };

  const expected = {
    ...query,
    pharmacyId: otherPharmacyId,
    clientId: undefined,
    orderNumber: undefined,
    page: 1,
  };

  assert.equal(
    buildAdminOrderScopeChangePath(query, 'pharmacy', otherPharmacyId),
    buildAdminOrdersPath(expected)
  );

  assert.equal(
    buildAdminOrderScopeChangePath(query, 'pharmacy', ''),
    buildAdminOrdersPath({ ...expected, pharmacyId: undefined })
  );

  assert.equal(
    buildAdminOrderScopeChangePath(query, 'pharmacy', pharmacyId),
    buildAdminOrdersPath(query)
  );

  assert.throws(
    () => buildAdminOrderScopeChangePath(query, 'pharmacy', 'invalid'),
    TypeError
  );
});

//===================================================================

test('options request uses exact selected identity independently of the text page and preserves abort signal', async () => {
  const selected = {
    id: pharmacyId,
    label: 'Selected pharmacy beyond first page',
  };

  const payload = { ...emptyResponse, selected };
  const context = getAdminOrderScopeOptionContext(fullQuery, 'pharmacy')!;
  const { signal } = new AbortController();

  let calls = 0;

  const client = createAdminOrderReadClient(async (path, options) => {
    calls++;

    const url = new URL(path, 'https://example.invalid');

    assert.equal(url.pathname, '/api/admin/orders/options');
    assert.equal(options.method, 'GET');
    assert.equal(options.signal, signal);

    assert.deepEqual(Object.fromEntries(url.searchParams), {
      scope: 'global',
      kind: 'pharmacy',
      ownerId,
      selectedId: pharmacyId,
      search: 'different search',
      page: '1',
      perPage: '50',
    });

    return { status: 'success', data: payload };
  }, adminApiRoutes.orders);

  assert.deepEqual(
    await loadAdminOrderScopeOptionPage(
      context,
      pharmacyId,
      'different search',
      1,
      signal,
      client.getAdminOrderOptions
    ),
    { kind: 'success', data: payload }
  );

  assert.equal(calls, 1);

  const missing = await loadAdminOrderScopeOptionPage(
    context,
    pharmacyId,
    '',
    1,
    signal,
    async () => emptyResponse
  );

  assert.deepEqual(missing, { kind: 'success', data: emptyResponse });
});

//===================================================================

test('pagination merges unique identities and restarts when the backend clamps a page', async () => {
  const first = { id: ownerId, label: 'Owner' };
  const second = { id: otherOwnerId, label: 'Other owner' };
  const updated = { ...first, label: 'Updated owner' };
  const result = { ...emptyResponse, items: [updated, second], page: 2 };

  assert.deepEqual(mergeAdminOrderOptionPage([first], result), [
    updated,
    second,
  ]);

  assert.deepEqual(
    mergeAdminOrderOptionPage([first], { ...result, page: 1, items: [second] }),
    [second]
  );

  assert.deepEqual(
    mergeAdminOrderOptionPage([first], { ...result, items: [second] }, ownerId),
    [second]
  );

  assert.deepEqual(
    mergeAdminOrderOptionPage(
      [first],
      { ...result, items: [second], selected: updated },
      ownerId
    ),
    [updated, second]
  );

  const { signal } = new AbortController();

  assert.deepEqual(
    await loadAdminOrderScopeOptionPage(
      ownerContext,
      '',
      '',
      3,
      signal,
      async () => emptyResponse
    ),
    { kind: 'restart' }
  );
});

//===================================================================

test('disabled, canceled and failed responses do not broaden the option scope or publish stale data', async () => {
  const controller = new AbortController();

  controller.abort();

  assert.deepEqual(
    await loadAdminOrderScopeOptionPage(
      ownerContext,
      '',
      '',
      1,
      controller.signal,

      async () => assert.fail('aborted read must not start')
    ),
    { kind: 'aborted' }
  );

  for (const reject of [true, false]) {
    const controller = new AbortController();

    let finish!: () => void;

    const pending = loadAdminOrderScopeOptionPage(
      ownerContext,
      ownerId,
      'test',
      1,
      controller.signal,

      () =>
        new Promise<AdminOrderOptionsResponse>((resolve, fail) => {
          finish = () =>
            reject
              ? fail(new Error('private upstream error'))
              : resolve(emptyResponse);
        })
    );

    controller.abort();
    finish();
    assert.deepEqual(await pending, { kind: 'aborted' });
  }

  const { signal } = new AbortController();

  assert.deepEqual(
    await loadAdminOrderScopeOptionPage(
      ownerContext,
      ownerId,
      '',
      1,
      signal,

      async () => {
        throw new Error('private upstream error');
      }
    ),
    { kind: 'error' }
  );

  assert.equal(sanitizeAdminOrderOptionSearch('A\u0000B\nC'), 'ABC');
  assert.equal(sanitizeAdminOrderOptionSearch('a'.repeat(100)).length, 80);
});

//===================================================================

test('registry selectors are outside the statistics wrapper and keep independent request identities', () => {
  const page = readFileSync(
    new URL(
      '../../components/orders/AdminOrdersPageContent/AdminOrdersPageContent.tsx',
      import.meta.url
    ),
    'utf8'
  );

  const scope = readFileSync(
    new URL(
      '../../components/orders/AdminOrdersPageContent/AdminOrdersScopeFilters.tsx',
      import.meta.url
    ),
    'utf8'
  );

  const select = readFileSync(
    new URL(
      '../../components/orders/AdminOrderScopeSelect/AdminOrderScopeSelect.tsx',
      import.meta.url
    ),
    'utf8'
  );

  const css = readFileSync(
    new URL(
      '../../components/orders/AdminOrdersPageContent/AdminOrdersPageContent.module.css',
      import.meta.url
    ),
    'utf8'
  );

  assert.match(page, /<AdminOrdersRegistry\s+key=\{actorKey\}/);

  assert.match(
    page,
    /<AdminOrdersScopeFilters[\s\S]+<AdminOrdersResource\s+query=\{query\}\s+current=\{current\}/
  );

  assert.match(scope, /kind="owner"[\s\S]+kind="pharmacy"/);
  assert.match(scope, /\[scope, scopeId, ownerId\]/);
  assert.match(select, /const disabled = context === null/);
  assert.match(select, /disabled=\{disabled \|\| isNavigating\}/);
  assert.match(scope, /isNavigating=\{isNavigating\}/);
  assert.match(scope, /onNavigate\(path\)/);
  assert.doesNotMatch(scope, /useRouter|router\.push/);
  assert.match(select, /if \(!context \|\| !ready\) return/);
  assert.match(select, /return \(\) => controller\.abort\(\)/);

  const pharmacy = getAdminOrderScopePresentation('pharmacy', false);

  assert.equal(
    getAdminOrderScopePresentation('pharmacy', false, false, true).label,
    'Pharmacy search'
  );

  assert.match(
    pharmacy.help.map((item) => item.description).join(' '),
    /Pharmacy search is disabled until you select a pharmacy owner/
  );

  assert.equal(pharmacy.unavailableLabel, 'Selected pharmacy unavailable');

  const fixedOwnerPharmacy = getAdminOrderScopePresentation(
    'pharmacy',
    true,
    true
  );

  assert.deepEqual(
    fixedOwnerPharmacy.help.map((item) => item.title),
    ['Search fields', 'Statistics scope']
  );

  assert.match(
    fixedOwnerPharmacy.help[1]!.description,
    /this owner’s pharmacies/
  );

  assert.match(css, /\.scopeGrid\s*\{\s*display:\s*grid/);
  assert.match(css, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
});

//===================================================================

test('client and order options follow only their upstream dependencies and work without an owner', () => {
  assert.deepEqual(getAdminOrderScopeOptionContext(globalQuery, 'client'), {
    scope: 'global',
    kind: 'client',
  });

  assert.deepEqual(getAdminOrderScopeOptionContext(globalQuery, 'order'), {
    scope: 'global',
    kind: 'order',
  });

  assert.deepEqual(getAdminOrderScopeOptionContext(fullQuery, 'client'), {
    scope: 'global',
    kind: 'client',
    ownerId,
    pharmacyId,
  });

  assert.deepEqual(getAdminOrderScopeOptionContext(fullQuery, 'order'), {
    scope: 'global',
    kind: 'order',
    ownerId,
    pharmacyId,
    clientId,
  });

  // The client candidate resource does not get a narrower response
  // when an order, dates or the list page change.
  const differentOrder = { ...fullQuery, orderId: otherOwnerId, page: 1 };

  assert.deepEqual(
    getAdminOrderScopeOptionContext(differentOrder, 'client'),
    getAdminOrderScopeOptionContext(fullQuery, 'client')
  );
});

//===================================================================

test('client and order options preserve fixed parent scopes, without duplicating fixed client', () => {
  const fixedClient = { scope: 'client', scopeId: clientId } as const;

  assert.equal(getAdminOrderScopeOptionContext(fixedClient, 'client'), null);

  assert.throws(
    () => buildAdminOrderScopeChangePath(fixedClient, 'client', clientId),
    TypeError
  );

  assert.deepEqual(
    getAdminOrderScopeOptionContext(
      { ...fixedClient, ownerId, pharmacyId },
      'order'
    ),
    { ...fixedClient, kind: 'order', ownerId, pharmacyId }
  );

  const selectedClientOrders = {
    ...fixedClient,
    ownerId,
    pharmacyId,
    orderId,
    page: 2,
  };

  const base = `/admin/clients/${clientId}/orders`;

  assert.equal(
    buildAdminOrderScopeChangePath(selectedClientOrders, 'owner', otherOwnerId),
    `${base}/owner-id-${otherOwnerId}`
  );

  assert.equal(
    buildAdminOrderScopeChangePath(selectedClientOrders, 'owner', ''),
    base
  );

  assert.equal(
    buildAdminOrderScopeChangePath(selectedClientOrders, 'pharmacy', ''),
    `${base}/owner-id-${ownerId}`
  );

  for (const scope of ['owner', 'pharmacy', 'product'] as const) {
    const fixed = { scope, scopeId: scope === 'owner' ? ownerId : pharmacyId };

    assert.deepEqual(getAdminOrderScopeOptionContext(fixed, 'client'), {
      ...fixed,
      kind: 'client',
    });

    assert.deepEqual(
      getAdminOrderScopeOptionContext({ ...fixed, clientId }, 'order'),
      {
        ...fixed,
        kind: 'order',
        clientId,
      }
    );

    assert.equal(
      buildAdminOrderScopeChangePath({ ...fixed, clientId }, 'order', orderId),
      buildAdminOrdersPath({ ...fixed, clientId, orderId, page: 1 })
    );
  }

  assert.equal(
    buildAdminOrderScopeChangePath(fixedClient, 'order', orderId),
    `/admin/clients/${clientId}/orders/order-id-${orderId}`
  );
});

//===================================================================

test('client and order selection produce canonical paths, clear only downstream choices and reset page', () => {
  const clientPath = `/admin/orders/client-id-${clientId}`;

  assert.equal(
    buildAdminOrderScopeChangePath(globalQuery, 'client', clientId),
    clientPath
  );

  assert.equal(
    buildAdminOrderScopeChangePath(
      { ...globalQuery, clientId },
      'order',
      orderId
    ),
    `${clientPath}/order-id-${orderId}`
  );

  assert.equal(
    buildAdminOrderScopeChangePath(fullQuery, 'client', otherOwnerId),

    buildAdminOrdersPath({
      ...fullQuery,
      clientId: otherOwnerId,
      orderId: undefined,
      page: 1,
    })
  );

  assert.equal(
    buildAdminOrderScopeChangePath(fullQuery, 'client', ''),

    buildAdminOrdersPath({
      ...fullQuery,
      clientId: undefined,
      orderId: undefined,
      page: 1,
    })
  );

  assert.equal(
    buildAdminOrderScopeChangePath(fullQuery, 'order', otherOwnerId),
    buildAdminOrdersPath({ ...fullQuery, orderId: otherOwnerId, page: 1 })
  );

  assert.equal(
    buildAdminOrderScopeChangePath(fullQuery, 'order', ''),
    buildAdminOrdersPath({ ...fullQuery, orderId: undefined, page: 1 })
  );

  assert.equal(
    buildAdminOrderScopeChangePath(fullQuery, 'client', clientId),
    buildAdminOrdersPath(fullQuery)
  );

  assert.equal(
    buildAdminOrderScopeChangePath(fullQuery, 'order', orderId),
    buildAdminOrdersPath(fullQuery)
  );

  assert.throws(
    () => buildAdminOrderScopeChangePath(fullQuery, 'order', 'not-an-id'),
    TypeError
  );
});

//===================================================================

test('legacy exact number remains a filter until order or upstream selection changes', () => {
  const legacy = { ...fullQuery, orderId: undefined, orderNumber: 'EP-123' };

  assert.equal(
    buildAdminOrderScopeChangePath(legacy, 'client', clientId),
    buildAdminOrdersPath(legacy)
  );

  assert.equal(
    buildAdminOrderScopeChangePath(legacy, 'client', ''),

    buildAdminOrdersPath({
      ...legacy,
      clientId: undefined,
      orderNumber: undefined,
      page: 1,
    })
  );

  assert.equal(
    buildAdminOrderScopeChangePath(legacy, 'order', ''),
    buildAdminOrdersPath({ ...legacy, orderNumber: undefined, page: 1 })
  );

  assert.equal(
    buildAdminOrderScopeChangePath(legacy, 'order', orderId),

    buildAdminOrdersPath({
      ...legacy,
      orderNumber: undefined,
      orderId,
      page: 1,
    })
  );

  const context = getAdminOrderScopeOptionContext(legacy, 'order')!;

  assert.deepEqual(buildAdminOrderScopeOptionsQuery(context, '', '', 1), {
    scope: 'global',
    kind: 'order',
    ownerId,
    pharmacyId,
    clientId,
    page: 1,
    perPage: 50,
  });
});

//===================================================================

test('both searches use one scoped BFF request with exact restore even when selected ID is not in the candidate page', async () => {
  for (const kind of ['client', 'order'] as const) {
    const selected = {
      id: kind === 'client' ? clientId : orderId,
      label: kind === 'client' ? 'Walk-in client (Test pharmacy)' : 'EP-123',
    };

    const context = getAdminOrderScopeOptionContext(fullQuery, kind)!;
    const { signal } = new AbortController();

    let calls = 0;

    const payload = { ...emptyResponse, selected };

    const client = createAdminOrderReadClient(async (path, options) => {
      calls++;

      const url = new URL(path, 'https://example.invalid');

      assert.equal(url.pathname, '/api/admin/orders/options');
      assert.equal(options.method, 'GET');
      assert.equal(options.cache, 'no-store');
      assert.equal(options.signal, signal);

      assert.deepEqual(Object.fromEntries(url.searchParams), {
        scope: 'global',
        kind,
        ownerId,
        pharmacyId,

        ...(kind === 'order' ? { clientId } : {}),

        selectedId: selected.id,
        search: 'test',
        page: '1',
        perPage: '50',
      });

      return { status: 'success', data: payload };
    }, adminApiRoutes.orders);

    assert.deepEqual(
      await loadAdminOrderScopeOptionPage(
        context,
        selected.id,
        'test',
        1,
        signal,
        client.getAdminOrderOptions
      ),
      { kind: 'success', data: payload }
    );

    assert.equal(calls, 1);
  }
});

//===================================================================

test('search help reflects permission-gated client profile fields and only client comments', () => {
  const restricted = getAdminOrderScopePresentation('client', false);
  const extended = getAdminOrderScopePresentation('client', true);

  assert.equal(restricted.label, 'Client search');
  assert.equal(restricted.allLabel, 'All clients');
  assert.equal(restricted.placeholder, 'Name or ID');
  assert.doesNotMatch(restricted.help[0].description, /email|phone|address/);
  assert.match(extended.help[0].description, /email, phone number, or address/);
  assert.match(extended.help[0].description, /walk-in clients/);

  const order = getAdminOrderScopePresentation('order', false);

  assert.equal(order.label, 'Order search');
  assert.equal(order.allLabel, 'All orders');
  assert.equal(order.placeholder, 'Order number or comment');
  assert.match(order.help[0].description, /client comment/);
  assert.match(order.help[0].description, /Manager comments are not searched/);
});

//===================================================================

test('search card is outside mobile-hidden statistics and independent of list resource keys', () => {
  const root = '../../components/orders/';

  const page = readFileSync(
    new URL(
      root + 'AdminOrdersPageContent/AdminOrdersPageContent.tsx',
      import.meta.url
    ),
    'utf8'
  );

  const search = readFileSync(
    new URL(
      root + 'AdminOrdersPageContent/AdminOrdersSearchFilters.tsx',
      import.meta.url
    ),
    'utf8'
  );

  const select = readFileSync(
    new URL(
      root + 'AdminOrderScopeSelect/AdminOrderScopeSelect.tsx',
      import.meta.url
    ),
    'utf8'
  );

  const css = readFileSync(
    new URL(
      root + 'AdminOrdersPageContent/AdminOrdersPageContent.module.css',
      import.meta.url
    ),
    'utf8'
  );

  assert.match(
    page,
    /query.scope !== 'client' \? \(\s*<AdminOrdersResource[^>]+\/>\s*\) : null\}\s*<\/section>\s*<AdminOrdersSearchFilters\s+query=\{query\}/
  );

  assert.match(search, /kind="client"[\s\S]+kind="order"/);
  assert.match(search, /\[scope, scopeId, ownerId, pharmacyId\]/);
  assert.match(search, /\[scope, scopeId, ownerId, pharmacyId, clientId\]/);
  assert.match(search, /ADMIN_PERMISSIONS\.clients\.view/);
  assert.match(search, /legacyOrderNumber=\{orderNumber\}/);
  assert.match(select, /loadAdminOrderScopeOptionPage\(\s*context,\s*value,/);
  assert.match(select, /value=\{selectValue\}/);
  assert.match(select, /isActive=\{Boolean\(selectValue\)\}/);
  assert.match(select, /kind === 'order'/);
  assert.match(select, /<ShoppingBag size=\{16\}/);
  assert.match(select, /<TableImagePreview/);

  assert.match(
    css,
    /\.searchGrid,[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/
  );

  assert.doesNotMatch(search, /getAdminOrders\(|orderStatistics/);
  assert.match(search, /isNavigating=\{isNavigating\}/);
  assert.match(search, /disabled=\{isNavigating\}/);
  assert.match(search, /onNavigate\(path\)/);
});
