import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { ApiError } from '@e-pharmacy/api-client/transport';

import {
  parseAdminOrderDetailResponse,
  parseAdminOrderListResponse,
} from '@e-pharmacy/api-client/response';

import type { AdminOrderListResponse } from '@e-pharmacy/types/admin';

import type { AdminOrdersRouteQuery } from '@/lib/orders/admin-orders-paths';

import {
  getAdminOrderDetailCurrentResult,
  loadAdminOrderDetailResource,
} from '../AdminOrderDetailsPageContent/admin-order-detail-resource';

import {
  getAdminOrderDatesResource,
  getAdminOrderDateScopeKey,
  getAdminOrdersRedirectPath,
  getAdminOrdersCurrentResult,
  loadAdminOrdersResource,
  type AdminOrdersSnapshot,
} from './admin-orders-resource';

import { toAdminOrderTableRow } from './admin-order-table-row';

//===================================================================

const query = {
  scope: 'global',
  page: 1,
  perPage: 20,
} as const satisfies AdminOrdersRouteQuery;

//===================================================================

const emptyResponse: AdminOrderListResponse = {
  items: [],
  page: 1,
  perPage: 20,
  total: 0,
  totalPages: 0,

  statistics: {
    new: { count: 0, amount: 0 },
    in_progress: { count: 0, amount: 0 },
    successful: { count: 0, amount: 0 },
    rejected: { count: 0, amount: 0 },
  },

  earliestCreatedAt: null,
  availableOrderDates: [],
};

//===================================================================

test('one read retains the validated response including every statistic, even when status has no rows', async () => {
  const filters = { ...query, status: 'in_progress' } as const;
  const { signal } = new AbortController();

  const response = {
    ...emptyResponse,

    statistics: {
      ...emptyResponse.statistics,
      successful: { count: 3, amount: 125.5 },
    },
  };

  let reads = 0;

  const result = await loadAdminOrdersResource(
    filters,
    signal,

    async (input, options) => {
      reads++;
      assert.deepEqual(input, filters);
      assert.equal(options.signal, signal);

      return response;
    }
  );

  assert.equal(reads, 1);
  assert.deepEqual(result, { kind: 'success', data: response });

  assert.deepEqual(
    await loadAdminOrdersResource(query, signal, async () => emptyResponse),
    { kind: 'success', data: emptyResponse }
  );
});

//===================================================================

test('backend page clamp preserves all other filters in the replacement URL', async () => {
  const ownerId = 'a'.repeat(24);
  const pharmacyId = 'b'.repeat(24);
  const { signal } = new AbortController();

  const result = await loadAdminOrdersResource(
    {
      ...query,
      ownerId,
      pharmacyId,
      status: 'in_progress',
      dateFrom: '2026-12-12',
      perPage: 50,
      page: 5,
    },

    signal,

    async () => ({ ...emptyResponse, perPage: 50 })
  );

  assert.deepEqual(result, {
    kind: 'redirect',
    path: `/admin/orders/owner-id-${ownerId}/pharmacy-id-${pharmacyId}/status-in-progress/date-from-2026-12-12/per-page-50`,
  });
});

//===================================================================

test('aborted reads or late success/error cannot settle the current resource', async () => {
  const alreadyAborted = new AbortController();

  alreadyAborted.abort();

  assert.deepEqual(
    await loadAdminOrdersResource(query, alreadyAborted.signal, async () =>
      assert.fail('Aborted resource must not fetch')
    ),
    { kind: 'aborted' }
  );

  for (const reject of [false, true]) {
    const controller = new AbortController();

    let finish!: () => void;

    const pending = loadAdminOrdersResource(
      query,
      controller.signal,

      () =>
        new Promise<AdminOrderListResponse>((resolve, fail) => {
          finish = () =>
            reject ? fail(new Error('Late error')) : resolve(emptyResponse);
        })
    );

    controller.abort();
    finish();

    assert.deepEqual(await pending, { kind: 'aborted' });
  }
});

//===================================================================

test('error states show safe copy, never fake zero counts, and a retry reads again', async () => {
  const { signal } = new AbortController();

  for (const [error, description] of [
    [
      new ApiError('Private backend payload', { httpStatus: 403 }),
      'You do not have permission to view orders.',
    ],
    [
      new ApiError('Private backend payload', { httpStatus: 404 }),
      'The selected order filters are unavailable.',
    ],
    [
      new ApiError('Private backend payload', {
        transportCode: 'INVALID_RESPONSE',
      }),
      'The server returned an unexpected orders response. Please try again.',
    ],
    [
      new ApiError('Private backend payload', {
        transportCode: 'NETWORK_ERROR',
      }),
      'Could not reach the server. Check your connection and try again.',
    ],
    [
      new Error('Private backend payload'),
      'Orders are temporarily unavailable.',
    ],
  ] as const) {
    const failure = await loadAdminOrdersResource(query, signal, async () => {
      throw error;
    });

    assert.deepEqual(failure, { kind: 'error', description });
  }

  assert.deepEqual(
    await loadAdminOrdersResource(query, signal, async () => emptyResponse),
    { kind: 'success', data: emptyResponse }
  );
});

//===================================================================

test('all statistics states share the mobile-hidden wrapper and no page loader', () => {
  const source = readFileSync(
    new URL('./AdminOrdersPageContent.tsx', import.meta.url),
    'utf8'
  );

  const css = readFileSync(
    new URL('./AdminOrdersPageContent.module.css', import.meta.url),
    'utf8'
  );

  assert.match(
    source,
    /<div className=\{css\.orderStatistics\}>[\s\S]*<StatsLoadingSkeleton[\s\S]*<ProfileResourceState[\s\S]*<OrderStatusCards[\s\S]*<\/div>/
  );

  assert.match(css, /\.orderStatistics\s*\{\s*display:\s*none/);

  assert.match(
    css,
    /@media only screen and \(min-width:\s*768px\)\s*\{[\s\S]*?\.orderStatistics\s*\{\s*display:\s*block/
  );

  assert.doesNotMatch(source, /<PageLoader|<LoaderCircle/);
});

//===================================================================

test('calendar reads use the same list snapshot and never use dates from another scope', () => {
  const dates = ['2026-12-12', '2026-12-16'];
  const dateGeneration = { key: getAdminOrderDateScopeKey(query) };

  const snapshot = {
    query,
    retry: 0,
    dateGeneration,

    result: {
      kind: 'success',

      data: parseAdminOrderListResponse({
        ...emptyResponse,
        earliestCreatedAt: dates[0],
        availableOrderDates: dates,
      }),
    },
  } as const satisfies AdminOrdersSnapshot;

  assert.deepEqual(getAdminOrderDatesResource(query, 0, null, dateGeneration), {
    kind: 'loading',
    dates: [],
  });

  assert.deepEqual(
    getAdminOrderDatesResource(query, 0, snapshot, dateGeneration),
    {
      kind: 'ready',
      dates,
    }
  );

  const otherFilters = {
    ...query,
    page: 2,
    status: 'in_progress',
    dateFrom: dates[0],
    orderId: 'd'.repeat(24),
    deliveryMethod: 'pickup',
  } as const;

  assert.equal(getAdminOrdersCurrentResult(otherFilters, 0, snapshot), null);

  assert.deepEqual(
    getAdminOrderDatesResource(otherFilters, 0, snapshot, dateGeneration),
    { kind: 'ready', dates }
  );

  for (const scoped of [
    { ...query, ownerId: 'a'.repeat(24) },
    { ...query, ownerId: 'a'.repeat(24), pharmacyId: 'b'.repeat(24) },
    { ...query, clientId: 'c'.repeat(24) },
    { ...query, scope: 'product', scopeId: 'e'.repeat(24) },
  ] as const) {
    assert.deepEqual(
      getAdminOrderDatesResource(scoped, 0, snapshot, {
        key: getAdminOrderDateScopeKey(scoped),
      }),
      { kind: 'loading', dates: [] }
    );
  }

  // A new generation of the same scope after A → B → A must not
  // revive A's old calendar even if B did not finish.
  const returnedQuery = { ...query };
  const returnedGeneration = { key: getAdminOrderDateScopeKey(returnedQuery) };

  assert.deepEqual(
    getAdminOrderDatesResource(returnedQuery, 0, snapshot, returnedGeneration),
    { kind: 'loading', dates: [] }
  );

  assert.deepEqual(
    getAdminOrderDatesResource(
      returnedQuery,
      0,
      { ...snapshot, query: returnedQuery, dateGeneration: returnedGeneration },
      returnedGeneration
    ),

    { kind: 'ready', dates }
  );

  // Old A snapshot is not an authoritative result for a new A navigation.
  assert.equal(getAdminOrdersCurrentResult(returnedQuery, 0, snapshot), null);
  assert.equal(getAdminOrdersCurrentResult(query, 1, snapshot), null);

  assert.equal(
    getAdminOrdersCurrentResult(query, 0, snapshot),
    snapshot.result
  );
});

//===================================================================

test('failed date response has no stale choices; retry and confirmed empty remain distinct', () => {
  const dateGeneration = { key: getAdminOrderDateScopeKey(query) };

  const failed = {
    query,
    retry: 0,
    dateGeneration,
    result: { kind: 'error', description: 'Unavailable.' },
  } as const satisfies AdminOrdersSnapshot;

  assert.deepEqual(
    getAdminOrderDatesResource(query, 0, failed, dateGeneration),
    {
      kind: 'error',
      dates: [],
    }
  );

  assert.deepEqual(
    getAdminOrderDatesResource(query, 1, failed, dateGeneration),
    {
      kind: 'loading',
      dates: [],
    }
  );

  assert.deepEqual(
    getAdminOrderDatesResource(
      query,
      1,
      {
        query,
        retry: 1,
        dateGeneration,
        result: { kind: 'success', data: emptyResponse },
      },
      dateGeneration
    ),
    { kind: 'ready', dates: [] }
  );
});

//===================================================================

test('registry shares one list resource with the drawer and keeps the drawer mounted during navigation', () => {
  const page = readFileSync(
    new URL('./AdminOrdersPageContent.tsx', import.meta.url),
    'utf8'
  );

  const search = readFileSync(
    new URL('./AdminOrdersSearchFilters.tsx', import.meta.url),
    'utf8'
  );

  const drawer = readFileSync(
    new URL('./AdminOrdersFiltersDrawer.tsx', import.meta.url),
    'utf8'
  );

  assert.equal((page.match(/loadAdminOrdersResource\(/g) ?? []).length, 1);
  assert.match(page, /<AdminOrdersRegistry\s+key=\{actorKey\}/);
  assert.match(page, /datesResource=\{datesResource\}/);

  assert.match(
    page,
    /setSnapshot\(\s*\{\s*query,\s*retry,\s*result,\s*dateGeneration\s*,?\s*\}\s*\)/
  );

  assert.match(
    page,
    /useMemo\(\s*\(\)\s*=>\s*\(\{\s*key:\s*dateScopeKey\s*,?\s*\}\)\s*,\s*\[\s*dateScopeKey\s*,?\s*\]\s*,?\s*\)/
  );

  assert.match(page, /return \(\) => controller\.abort\(\)/);
  assert.match(search, /<FiltersButton\s+activeCount=\{activeCount\}/);
  assert.match(search, /filtersOpen \? \(/);
  assert.match(page, /startTransition\(\(\) => \{[\s\S]*?router\.push\(/);
  assert.match(page, /if \(isNavigating \|\| path === pathname\) return/);
  assert.match(page, /onStatusClick=\{/);

  assert.match(
    page,
    /onNavigate\(buildAdminOrderStatusPath\(query, status\)\)/
  );

  assert.match(page, /if \(redirectPath\) navigate\(redirectPath, true\)/);
  assert.equal((page.match(/onNavigate=\{navigate\}/g) ?? []).length, 4);
  assert.doesNotMatch(search, /useRouter|useTransition|router\.push/);

  assert.match(
    search,
    /onNavigate\(buildAdminOrderDrawerPath\(query, filters\)\)/
  );

  assert.match(search, /onNavigate\(buildAdminOrdersResetPath\(query\)\)/);
  assert.match(search, /isNavigating=\{isNavigating\}/);
  assert.match(drawer, /<OrderFiltersDrawer/);
  assert.match(drawer, /availableDates=\{datesResource.dates\}/);
  assert.match(drawer, /dateContextKey=\{getAdminOrderDateScopeKey\(query\)\}/);
  assert.match(drawer, /onRetry=\{onRetry\}/);
  assert.doesNotMatch(drawer, /fetch\(|getAdminOrders|key=\{.*pathname/);
});

//===================================================================

test('a delayed page clamp cannot override a newer selection or reset', async () => {
  const previous = {
    ...query,
    ownerId: 'a'.repeat(24),
    page: 5,
    perPage: 50,
  } as const;

  const result = await loadAdminOrdersResource(
    previous,
    new AbortController().signal,

    async () => ({ ...emptyResponse, perPage: 50 })
  );

  assert.equal(result.kind, 'redirect');

  if (result.kind !== 'redirect') assert.fail('Expected clamp');

  const snapshot = {
    query: previous,
    retry: 0,
    dateGeneration: { key: getAdminOrderDateScopeKey(previous) },
    result,
  } satisfies AdminOrdersSnapshot;

  assert.equal(getAdminOrdersCurrentResult(previous, 0, snapshot), null);

  assert.equal(
    getAdminOrdersRedirectPath(previous, 0, snapshot, false),
    result.path
  );

  assert.equal(
    getAdminOrdersRedirectPath(previous, 0, snapshot, true),
    undefined
  );

  const reset = { ...query, perPage: 50 } as const;

  assert.equal(
    getAdminOrdersRedirectPath(reset, 0, snapshot, false),
    undefined
  );

  assert.equal(
    getAdminOrdersRedirectPath({ ...previous }, 0, snapshot, false),
    undefined
  );

  assert.equal(
    getAdminOrdersRedirectPath(previous, 1, snapshot, false),
    undefined
  );
});

//===================================================================

test('date draft context changes with upstream dependencies only', () => {
  const selected = {
    ...query,
    ownerId: 'a'.repeat(24),
    pharmacyId: 'b'.repeat(24),
    clientId: 'c'.repeat(24),
  };

  const key = getAdminOrderDateScopeKey(selected);

  const otherFilters = {
    ...selected,
    page: 2,
    perPage: 50 as const,
    orderId: 'd'.repeat(24),
    dateTo: '2026-12-16',
    status: 'new' as const,
  };

  assert.equal(getAdminOrderDateScopeKey(otherFilters), key);

  assert.notEqual(
    getAdminOrderDateScopeKey({ ...selected, clientId: undefined }),
    key
  );

  assert.notEqual(
    getAdminOrderDateScopeKey({ ...selected, pharmacyId: undefined }),
    key
  );

  assert.notEqual(getAdminOrderDateScopeKey(query), key);

  assert.notEqual(
    getAdminOrderDateScopeKey({
      ...selected,
      scope: 'product',
      scopeId: 'e'.repeat(24),
    }),
    key
  );
});

//===================================================================

test('Admin table maps historical values, order destination, photos and only allowed entity links', () => {
  const id = 'a'.repeat(24);
  const ownerId = 'b'.repeat(24);
  const pharmacyId = 'c'.repeat(24);
  const clientId = 'd'.repeat(24);

  const storedRow = {
    id,
    orderNumber: 'EP-20261220-120000-ABCDEF12',
    createdAt: '2026-12-20T10:00:00.000Z',
    status: 'rejected',
    createdByType: 'manager',
    rejectedByType: 'client',
    deliveryMethod: 'pickup',
    paymentMethod: 'cash',
    totalItems: 4,
    totalPrice: 275.5,
    currency: '₴',
    clientComment: 'Historical order comment',

    owner: {
      id: ownerId,
      name: 'Owner',
      exists: true,
      canOpen: true,
      photoUrl: 'https://example.com/owner.png',
    },

    pharmacy: {
      id: pharmacyId,
      name: 'Pharmacy',
      exists: true,
      canOpen: true,
      photoUrl: 'https://example.com/historical-pharmacy.png',
    },

    client: {
      id: clientId,
      name: 'Walk-in client',
      photoUrl: '/images/seed/clients/client.png',
      exists: true,
      canOpen: true,
    },
  };

  const response = parseAdminOrderListResponse({
    ...emptyResponse,
    items: [storedRow],
    total: 1,
    totalPages: 1,

    statistics: {
      ...emptyResponse.statistics,
      rejected: { count: 1, amount: 275.5 },
    },

    earliestCreatedAt: '2026-12-20',
    availableOrderDates: ['2026-12-20'],
  });

  const row = response.items[0]!;

  assert.deepEqual(toAdminOrderTableRow(row), {
    id,
    orderNumber: storedRow.orderNumber,
    orderDate: storedRow.createdAt,
    orderHref: `/admin/orders/details/order-id-${id}`,
    owner: { name: 'Owner', href: `/admin/pharmacy-owners/${ownerId}` },
    ownerPhotoSrc: storedRow.owner.photoUrl,
    pharmacy: { name: 'Pharmacy', href: `/admin/pharmacies/${pharmacyId}` },
    pharmacyPhotoSrc: storedRow.pharmacy.photoUrl,
    client: { name: 'Walk-in client', href: `/admin/clients/${clientId}` },
    clientPhotoSrc: storedRow.client.photoUrl,
    deliveryMethod: 'pickup',
    paymentMethod: 'cash',
    clientComment: storedRow.clientComment,
    totalQuantity: 4,
    totalAmount: 275.5,
    createdByType: 'manager',
    status: 'rejected',
    rejectedByType: 'client',
  });

  const productRow = toAdminOrderTableRow({
    ...row,
    owner: { ...row.owner!, photoUrl: '/images/seed/clients/client.png' },

    productSelection: {
      productId: id,
      quantity: 2,
      amount: 40,
      unitPrice: 20,
      multipleUnitPrices: false,
    },
  });

  assert.deepEqual(productRow.productSelection, {
    quantity: 2,
    amount: 40,
    unitPrice: 20,
  });

  assert.equal(productRow.ownerPhotoSrc, '/images/seed/clients/client.png');

  const clientRow = toAdminOrderTableRow({
    ...row,
    owner: { ...row.owner!, photoUrl: '/images/seed/clients/client.png' },
    clientComment: undefined,
  });

  assert.equal(clientRow.ownerPhotoSrc, '/images/seed/clients/client.png');
  assert.equal(clientRow.totalQuantity, 4);
  assert.equal(clientRow.totalAmount, 275.5);
  assert.equal(clientRow.productSelection, undefined);

  const denied = toAdminOrderTableRow({
    ...row,
    owner: { ...row.owner!, canOpen: false },
    pharmacy: { ...row.pharmacy, exists: false, canOpen: false },
    client: { ...row.client, canOpen: false, photoUrl: undefined },
  });

  assert.deepEqual(denied.owner, { name: 'Owner' });
  assert.deepEqual(denied.pharmacy, { name: 'Pharmacy' });
  assert.equal(denied.ownerPhotoSrc, storedRow.owner.photoUrl);
  assert.equal(denied.pharmacyPhotoSrc, storedRow.pharmacy.photoUrl);
  assert.deepEqual(denied.client, { name: 'Walk-in client' });
  assert.equal(denied.clientPhotoSrc, undefined);
  assert.equal(toAdminOrderTableRow({ ...row, owner: null }).owner, null);
});

//===================================================================

test('table uses current list snapshot for rows, count and pagination, never another request', async () => {
  const table = readFileSync(
    new URL('./AdminOrdersTableSection.tsx', import.meta.url),
    'utf8'
  );

  const shared = readFileSync(
    new URL(
      '../../../../../../packages/ui/src/cabinet/OrderRegistryTable/OrderRegistryTable.tsx',
      import.meta.url
    ),
    'utf8'
  );

  assert.match(table, /current\?\.kind === 'success' \? current.data : null/);
  assert.match(table, /data\?\.items.map\(toAdminOrderTableRow\)/);
  assert.match(table, /shown=\{rows.length\}/);
  assert.match(table, /total=\{data\?\.total \?\? 0\}/);
  assert.match(table, /isLoading=\{!current\}/);
  assert.match(table, /title="Orders could not be loaded"/);
  assert.match(table, /current\?\.kind !== 'error'/);

  assert.match(
    table,
    /<OrderRegistryTable[\s\S]*?showOwner=\{\s*query\.scope\s*!==\s*'owner'\s*&&\s*query\.scope\s*!==\s*'pharmacy'\s*\}[\s\S]*?showPharmacy=\{\s*query\.scope\s*!==\s*'pharmacy'\s*\}[\s\S]*?hideClientComment/
  );

  assert.match(table, /clientScoped=\{query.scope === 'client'\}/);
  assert.match(table, /hideClient=\{query.scope === 'client'\}/);
  assert.match(table, /productScoped=\{query.scope === 'product'\}/);
  assert.match(table, /<PaginationView[\s\S]*?currentPage=\{data.page\}/);

  assert.match(
    table,
    /totalPages=\{Math.min\(data.totalPages, ADMIN_ORDER_MAX_PAGE\)\}/
  );

  assert.equal((table.match(/disabled=\{isNavigating\}/g) ?? []).length, 2);
  assert.doesNotMatch(table, /Create order|useRouter|fetch\(|getAdminOrders\(/);

  const keys = Array.from(
    shared.matchAll(/\bkey:\s*'([^']+)'/g),
    (match) => match[1]
  ).filter((key) => key !== 'fixedUnitPrice');

  assert.deepEqual(keys, [
    'orderDate',
    'orderNumber',
    'owner',
    'pharmacy',
    'client',
    'deliveryMethod',
    'paymentMethod',
    'clientComment',
    'totalQuantity',
    'totalAmount',
    'createdByType',
    'status',
  ]);

  assert.match(shared, /<OrderRejectionSourceBadge/);
  assert.match(shared, /fallback: formatInitials\(order.client.name, 'C'\)/);
  assert.match(shared, /loading: 'Loading orders...'/);

  // The caller cannot accidentally show a valid but differently-sized response.
  const result = await loadAdminOrdersResource(
    query,
    new AbortController().signal,

    async () => ({ ...emptyResponse, perPage: 50 })
  );

  assert.deepEqual(result, {
    kind: 'error',
    description:
      'The server returned an unexpected orders response. Please try again.',
  });
});

//===================================================================

test('detail resource reads exactly one validated snapshot and never publishes stale or aborted data', async () => {
  const orderId = 'a'.repeat(24);
  const otherId = 'b'.repeat(24);

  const relation = {
    id: otherId,
    name: 'Historical name',
    exists: false,
    canOpen: false,
  };

  const detail = parseAdminOrderDetailResponse({
    id: orderId,
    orderNumber: 'EP-123',
    createdAt: '2026-12-16T16:13:41.000Z',
    status: 'successful',
    createdByType: 'client',
    deliveryMethod: 'pickup',
    paymentMethod: 'cash',
    totalItems: 3,
    totalPrice: 45,
    currency: '₴',
    owner: null,
    pharmacy: relation,
    client: relation,

    items: [
      {
        id: `${orderId}-line-1`,
        productId: otherId,
        name: 'Historical product',
        article: 'ARTICLE',
        quantity: 3,
        unitPrice: 15,
        totalPrice: 45,
        exists: false,
        canOpen: false,
      },
    ],
  });

  const controller = new AbortController();
  const { signal } = controller;

  let reads = 0;

  const read = async (id: string, options: { signal: AbortSignal }) => {
    reads++;
    assert.equal(id, orderId);
    assert.equal(options.signal, signal);

    return detail;
  };

  const result = await loadAdminOrderDetailResource(orderId, signal, read);

  assert.deepEqual(result, { kind: 'success', data: detail });
  assert.equal(reads, 1);

  if (result.kind !== 'success') assert.fail('Expected a successful detail');

  const snapshot = { orderId, retry: 0, result };

  assert.equal(getAdminOrderDetailCurrentResult(snapshot, orderId, 0), result);
  assert.equal(getAdminOrderDetailCurrentResult(snapshot, otherId, 0), null);
  assert.equal(getAdminOrderDetailCurrentResult(snapshot, orderId, 1), null);

  assert.equal(
    (await loadAdminOrderDetailResource(otherId, signal, async () => detail))
      .kind,
    'error'
  );

  const aborted = await loadAdminOrderDetailResource(
    orderId,
    signal,

    async () => {
      controller.abort();
      return detail;
    }
  );

  assert.deepEqual(aborted, { kind: 'aborted' });

  assert.deepEqual(await loadAdminOrderDetailResource(orderId, signal, read), {
    kind: 'aborted',
  });

  assert.equal(reads, 1);
});

//===================================================================

test('detail errors distinguish access, not-found and transient failures without exposing response data', async () => {
  for (const [httpStatus, title, canRetry] of [
    [401, 'Session expired', false],
    [403, 'Permission required', false],
    [404, 'Order not found', false],
    [400, 'Order not found', false],
    [503, 'Could not load order details', true],
  ] as const) {
    const result = await loadAdminOrderDetailResource(
      'a'.repeat(24),
      new AbortController().signal,

      async () => {
        throw new ApiError('Private backend payload', { httpStatus });
      }
    );

    assert.equal(result.kind, 'error');

    if (result.kind !== 'error') assert.fail('Expected a detail error');

    assert.equal(result.title, title);
    assert.equal(result.canRetry, canRetry);
    assert.doesNotMatch(result.description, /Private backend payload/);
  }

  for (const transportCode of [
    'NETWORK_ERROR',
    'TIMEOUT',
    'INVALID_RESPONSE',
  ] as const) {
    const result = await loadAdminOrderDetailResource(
      'a'.repeat(24),
      new AbortController().signal,

      async () => {
        throw new ApiError('private', { transportCode });
      }
    );

    assert.equal(result.kind, 'error');

    if (result.kind !== 'error') assert.fail('Expected a detail error');

    assert.equal(result.canRetry, true);
    assert.doesNotMatch(result.description, /private/);
  }
});
