import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';

import { apiRoutes } from '@e-pharmacy/api-client/contracts';

import {
  ApiError,
  InvalidQueryParameterError,
} from '@e-pharmacy/api-client/transport';

import {
  ACCESS_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_NAME,
} from '@e-pharmacy/config/auth';

import * as listRoute from '@/app/api/admin/orders/route';
import * as optionsRoute from '@/app/api/admin/orders/options/route';
import * as detailRoute from '@/app/api/admin/orders/[orderId]/route';
import * as deliveryRoute from '@/app/api/admin/orders/[orderId]/delivery/route';
import * as paymentRoute from '@/app/api/admin/orders/[orderId]/payment/route';

import * as browserOrders from '@/lib/api/browser/admin-orders.api';
import { adminApiRoutes } from '@/lib/api/routes/admin-api-routes';

import { createAdminOrderReadClient } from './admin-orders-read';

//===================================================================

const ownerId = 'a'.repeat(24);
const pharmacyId = 'b'.repeat(24);
const orderId = 'c'.repeat(24);

//===================================================================

const routes = adminApiRoutes.orders;

//===================================================================

const emptyStats = {
  new: { count: 0, amount: 0 },
  in_progress: { count: 0, amount: 0 },
  successful: { count: 0, amount: 0 },
  rejected: { count: 0, amount: 0 },
};

//===================================================================

const list = {
  items: [],
  page: 1,
  perPage: 20,
  total: 0,
  totalPages: 0,
  statistics: emptyStats,
  earliestCreatedAt: null,
  availableOrderDates: [],
};

//===================================================================

const options = {
  items: [],
  page: 1,
  perPage: 50,
  total: 0,
  totalPages: 0,
  selected: null,
};

//===================================================================

const success = (data: unknown) => ({ status: 'success', data });

//===================================================================

function recorder(response: unknown) {
  const calls: { path: string; init: unknown }[] = [];

  const client = createAdminOrderReadClient(async (path, init) => {
    calls.push({ path, init });

    return response;
  }, routes);

  return { ...client, calls };
}

//===================================================================

test('Admin order list performs a normalized GET using the bound route and abort signal', async () => {
  const client = recorder(success({ ...list, perPage: 50 }));
  const { signal } = new AbortController();

  await client.getAdminOrders(
    {
      scope: 'owner',
      scopeId: ownerId.toUpperCase(),
      pharmacyId,
      status: 'in_progress',
      dateFrom: '2026-12-12',
      dateTo: '2026-12-16',
      deliveryMethod: 'pickup',
      paymentMethod: 'cash',
      createdByType: 'manager',
      page: 2,
      perPage: 50,
    },
    { signal }
  );

  assert.equal(client.calls.length, 1);

  const { path, init } = client.calls[0]!;
  const url = new URL(path, 'https://example.invalid');

  assert.equal(url.pathname, routes.list);

  assert.deepEqual(Object.fromEntries(url.searchParams), {
    scope: 'owner',
    scopeId: ownerId,
    pharmacyId,
    status: 'in_progress',
    dateFrom: '2026-12-12',
    dateTo: '2026-12-16',
    deliveryMethod: 'pickup',
    paymentMethod: 'cash',
    createdByType: 'manager',
    page: '2',
    perPage: '50',
  });

  assert.deepEqual(init, { method: 'GET', cache: 'no-store', signal });
});

//===================================================================

test('Admin options encode literal search and exact selected identity without injecting query fields', async () => {
  const selected = { id: orderId, label: 'ORD-123' };
  const client = recorder(success({ ...options, selected }));
  const search = 'A+B &? [x]';

  const result = await client.getAdminOrderOptions({
    scope: 'global',
    ownerId,
    pharmacyId,
    kind: 'order',
    selectedId: orderId.toUpperCase(),
    search,
  });

  assert.deepEqual(result, { ...options, selected });

  const url = new URL(client.calls[0]!.path, 'https://example.invalid');

  assert.equal(url.pathname, routes.options);

  assert.deepEqual(Object.fromEntries(url.searchParams), {
    scope: 'global',
    ownerId,
    pharmacyId,
    kind: 'order',
    search,
    selectedId: orderId,
    page: '1',
    perPage: '50',
  });
});

//===================================================================

test('Admin read methods reject invalid runtime inputs before requesting anything', async () => {
  const client = recorder(success(list));

  await assert.rejects(
    client.getAdminOrders({ scope: 'global', pharmacyId }),
    InvalidQueryParameterError
  );

  await assert.rejects(
    client.getAdminOrders({ scope: 'pharmacy', scopeId: pharmacyId, ownerId }),
    InvalidQueryParameterError
  );

  await assert.rejects(
    client.getAdminOrders({ scope: 'global', page: 0 }),
    InvalidQueryParameterError
  );

  await assert.rejects(
    client.getAdminOrders({
      scope: 'global',
      // @ts-expect-error runtime callers must not bypass the allowlist
      mutation: 'cancel',
    }),

    InvalidQueryParameterError
  );

  await assert.rejects(
    client.getAdminOrderOptions({ scope: 'global', kind: 'pharmacy' }),
    InvalidQueryParameterError
  );

  await assert.rejects(
    client.getAdminOrderOptions({
      scope: 'client',
      scopeId: ownerId,
      kind: 'client',
    }),

    InvalidQueryParameterError
  );

  assert.deepEqual(client.calls, []);
});

//===================================================================

test('Admin read methods fail closed on malformed envelopes and mismatched responses', async () => {
  const invalid = (error: unknown) =>
    error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE';

  for (const response of [
    null,
    { status: 'error', message: 'denied' },

    success({ ...list, perPage: 50 }),

    success({
      ...list,
      total: 0,
      statistics: { ...emptyStats, new: { count: 1, amount: 0 } },
    }),
  ]) {
    await assert.rejects(
      recorder(response).getAdminOrders({ scope: 'global' }),
      invalid
    );
  }

  await assert.rejects(
    recorder(
      success({ ...options, selected: { id: ownerId, label: 'Wrong' } })
    ).getAdminOrderOptions({
      scope: 'global',
      kind: 'order',
      selectedId: orderId,
    }),

    invalid
  );

  await assert.rejects(
    recorder(
      success({ ...options, selected: { id: orderId, label: 'Unrequested' } })
    ).getAdminOrderOptions({ scope: 'global', kind: 'order' }),

    invalid
  );
});

//===================================================================

test('Admin option restoration cannot lose a selected item already present in the page', async () => {
  const item = { id: orderId, label: 'ORD-123' };

  const payload = {
    ...options,

    items: [item],
    total: 1,
    totalPages: 1,
  };

  const query = {
    scope: 'global',
    kind: 'order',
    selectedId: orderId,
  } as const;

  await assert.rejects(
    recorder(success(payload)).getAdminOrderOptions(query),

    (error) =>
      error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );

  assert.deepEqual(
    await recorder(
      success({ ...payload, selected: item })
    ).getAdminOrderOptions(query),

    { ...payload, selected: item }
  );
});

//===================================================================

test('Admin read methods preserve transport errors and expose no mutations', async () => {
  const error = new ApiError('Forbidden', { httpStatus: 403 });

  const client = createAdminOrderReadClient(async () => {
    throw error;
  }, routes);

  assert.deepEqual(Object.keys(client).sort(), [
    'getAdminOrderDelivery',
    'getAdminOrderDetail',
    'getAdminOrderOptions',
    'getAdminOrderPayment',
    'getAdminOrders',
  ]);

  await assert.rejects(
    client.getAdminOrders({ scope: 'global' }),
    (e) => e === error
  );

  await assert.rejects(
    client.getAdminOrderOptions({ scope: 'global', kind: 'owner' }),
    (e) => e === error
  );
});

//===================================================================

test('Admin list validates the requested scope, selected status and product projection', async () => {
  const clientId = 'd'.repeat(24);
  const productId = 'e'.repeat(24);

  const relation = (id: string) => ({
    id,
    name: 'Historical name',
    exists: true,
    canOpen: false,
  });

  const row = {
    id: orderId,
    orderNumber: 'ORD-123',
    createdAt: '2026-12-18T20:00:00.000Z',
    status: 'new',
    createdByType: 'manager',
    deliveryMethod: 'pickup',
    paymentMethod: 'cash',
    totalItems: 2,
    totalPrice: 30,
    currency: '₴',
    owner: relation(ownerId),
    pharmacy: relation(pharmacyId),
    client: relation(clientId),
  };

  const payload = {
    ...list,

    items: [row],
    total: 1,
    totalPages: 1,
    statistics: { ...emptyStats, new: { count: 1, amount: 30 } },
    earliestCreatedAt: '2026-12-18',
    availableOrderDates: ['2026-12-18'],
  };

  assert.deepEqual(
    await recorder(success(payload)).getAdminOrders({
      scope: 'owner',
      scopeId: ownerId,
      orderNumber: 'ord-123',
      status: 'new',
      pharmacyId,
    }),

    payload
  );

  assert.deepEqual(
    await recorder(success(payload)).getAdminOrders({
      scope: 'client',
      scopeId: clientId,
      ownerId,
      pharmacyId,
    }),
    payload
  );

  await assert.rejects(
    recorder(
      success({
        ...payload,
        items: [{ ...row, clientComment: 'Not part of client-scoped rows' }],
      })
    ).getAdminOrders({ scope: 'client', scopeId: clientId }),

    (error: unknown) =>
      error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );

  const productRow = {
    ...row,

    productSelection: {
      productId,
      quantity: 1,
      amount: 15,
      unitPrice: 15,
      multipleUnitPrices: false,
    },
  };

  const productPage = {
    ...payload,
    items: [productRow],
    statistics: { ...emptyStats, new: { count: 1, amount: 15 } },
  };

  assert.deepEqual(
    await recorder(success(productPage)).getAdminOrders({
      scope: 'product',
      scopeId: productId,
    }),

    productPage
  );

  const invalid = (error: unknown) =>
    error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE';

  for (const query of [
    { scope: 'owner' as const, scopeId: pharmacyId },
    { scope: 'pharmacy' as const, scopeId: ownerId },
    { scope: 'client' as const, scopeId: ownerId },
    { scope: 'product' as const, scopeId: productId },
    { scope: 'global' as const, orderId: ownerId },
    { scope: 'global' as const, status: 'rejected' as const },
    { scope: 'global' as const, deliveryMethod: 'postal_delivery' as const },
  ]) {
    await assert.rejects(
      recorder(success(payload)).getAdminOrders(query),
      invalid
    );
  }

  await assert.rejects(
    recorder(success(productPage)).getAdminOrders({ scope: 'global' }),
    invalid
  );

  await assert.rejects(
    recorder(success(productPage)).getAdminOrders({
      scope: 'product',
      scopeId: orderId,
    }),

    invalid
  );
});

//===================================================================
// Real browser binding and actual BFF handlers. Only upstream fetch is
// simulated; authorization decisions themselves are covered by API tests.

type BffCall = Readonly<{ url: URL; init?: RequestInit }>;

//===================================================================

type LocalCall = Readonly<{
  path: string;
  init?: RequestInit;
  status: number;
  headers: Headers;
}>;

//===================================================================

const backendOrigin = 'https://orders-backend.example';
const browserOrigin = 'https://admin.example';
const trustedSecret = 'orders-test-secret';

//===================================================================

const accessCookie = `${ACCESS_TOKEN_COOKIE_NAME}=test-access`;
const refreshCookie = `${REFRESH_TOKEN_COOKIE_NAME}=test-refresh`;

//===================================================================

async function withOrdersBff(
  backend: (call: BffCall) => Response,

  run: (context: {
    backendCalls: BffCall[];
    localCalls: LocalCall[];
  }) => Promise<void>,

  cookie = `${accessCookie}; ${refreshCookie}; unrelated=private`
) {
  const fetchBefore = globalThis.fetch;

  const envBefore = {
    NODE_ENV: process.env.NODE_ENV,
    API_BASE_URL: process.env.API_BASE_URL,
    BFF_PROXY_SECRET: process.env.BFF_PROXY_SECRET,
  };

  Object.assign(process.env, {
    NODE_ENV: 'test',
    API_BASE_URL: backendOrigin,
    BFF_PROXY_SECRET: trustedSecret,
  });

  const backendCalls: BffCall[] = [];
  const localCalls: LocalCall[] = [];

  try {
    globalThis.fetch = async (input, init) => {
      const path = String(input);
      const url = new URL(path, browserOrigin);

      if (url.origin === browserOrigin) {
        assert.ok(path.startsWith('/api/'), 'Only same-origin BFF requests');

        const handler =
          url.pathname === routes.list
            ? listRoute.GET
            : url.pathname === routes.options
              ? optionsRoute.GET
              : url.pathname === routes.details(orderId)
                ? detailRoute.GET
                : url.pathname === routes.delivery(orderId)
                  ? deliveryRoute.GET
                  : url.pathname === routes.payment(orderId)
                    ? paymentRoute.GET
                    : assert.fail('Unexpected local Orders route');

        const headers = new Headers(init?.headers);

        if (cookie) headers.set('cookie', cookie);

        const response = await handler(
          new NextRequest(url, {
            method: init?.method,
            headers,
            signal: init?.signal ?? undefined,
          }),

          { params: Promise.resolve({ orderId }) }
        );

        localCalls.push({
          path,
          init,
          status: response.status,
          headers: new Headers(response.headers),
        });

        return response;
      }

      assert.equal(url.origin, backendOrigin);

      const call = { url, init };

      backendCalls.push(call);

      return backend(call);
    };

    await run({ backendCalls, localCalls });
  } finally {
    globalThis.fetch = fetchBefore;

    for (const [key, value] of Object.entries(envBefore)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

//===================================================================

function upstreamJson(data: unknown, status = 200) {
  return Response.json(data, {
    status,

    headers: {
      // Private BFF must override upstream cache hints and never expose a
      // raw upstream Set-Cookie or external redirect.
      'cache-control': 'public, max-age=3600',
      'set-cookie': 'unexpected=private',
      location: 'https://untrusted.example',
      'x-request-id': 'upstream-test-id',
    },
  });
}

//===================================================================

test('Admin Orders expose exactly five private GET handlers and browser read methods', () => {
  assert.deepEqual(Object.keys(routes).sort(), [
    'delivery',
    'details',
    'list',
    'options',
    'payment',
  ]);

  assert.equal(routes.list, '/api/admin/orders');
  assert.equal(routes.options, '/api/admin/orders/options');
  assert.equal(routes.details(orderId), `/api/admin/orders/${orderId}`);

  assert.deepEqual(Object.keys(apiRoutes.admin.orders).sort(), [
    'delivery',
    'details',
    'list',
    'options',
    'payment',
  ]);

  assert.equal(apiRoutes.admin.orders.list, '/admin/orders');
  assert.equal(apiRoutes.admin.orders.options, '/admin/orders/options');

  assert.equal(
    apiRoutes.admin.orders.details(orderId),
    `/admin/orders/${orderId}`
  );

  assert.deepEqual(Object.keys(listRoute), ['GET']);
  assert.deepEqual(Object.keys(optionsRoute), ['GET']);
  assert.deepEqual(Object.keys(detailRoute), ['GET']);
  assert.deepEqual(Object.keys(deliveryRoute), ['GET']);
  assert.deepEqual(Object.keys(paymentRoute), ['GET']);

  assert.deepEqual(Object.keys(browserOrders).sort(), [
    'getAdminOrderDelivery',
    'getAdminOrderDetail',
    'getAdminOrderOptions',
    'getAdminOrderPayment',
    'getAdminOrders',
  ]);
});

//===================================================================

test('Admin Orders browser reads reach the real private BFF and canonical backend paths', async () => {
  const selected = { id: orderId, label: 'ORD-123' };

  await withOrdersBff(
    ({ url }) =>
      upstreamJson(
        success(
          url.pathname === apiRoutes.admin.orders.list
            ? list
            : { ...options, selected }
        )
      ),

    async ({ backendCalls, localCalls }) => {
      assert.deepEqual(
        await browserOrders.getAdminOrders({
          scope: 'owner',
          scopeId: ownerId.toUpperCase(),
          pharmacyId,
        }),

        list
      );

      assert.deepEqual(
        await browserOrders.getAdminOrderOptions({
          scope: 'global',
          kind: 'order',
          ownerId,
          pharmacyId,
          selectedId: orderId,
          search: 'A+B &? [x]',
        }),

        { ...options, selected }
      );

      assert.deepEqual(
        backendCalls.map(({ url }) => url.pathname),
        [apiRoutes.admin.orders.list, apiRoutes.admin.orders.options]
      );

      assert.deepEqual(Object.fromEntries(backendCalls[0]!.url.searchParams), {
        scope: 'owner',
        scopeId: ownerId,
        pharmacyId,
        page: '1',
        perPage: '20',
      });

      assert.deepEqual(Object.fromEntries(backendCalls[1]!.url.searchParams), {
        scope: 'global',
        ownerId,
        pharmacyId,
        kind: 'order',
        selectedId: orderId,
        search: 'A+B &? [x]',
        page: '1',
        perPage: '50',
      });

      for (const { init } of backendCalls) {
        const headers = new Headers(init?.headers);

        assert.equal(init?.method, 'GET');
        assert.equal(init?.body, undefined);
        assert.equal(init?.cache, 'no-store');
        assert.equal(init?.redirect, 'manual');
        assert.equal(headers.get('cookie'), accessCookie);
        assert.equal(headers.get('x-e-pharmacy-bff-secret'), null);
        assert.equal(headers.get('x-e-pharmacy-auth-proxy'), null);
        assert.ok(headers.get('x-request-id'));
      }

      assert.equal(localCalls.length, 2);

      for (const call of localCalls) {
        assert.equal(call.init?.method, 'GET');
        assert.equal(call.init?.credentials, 'same-origin');
        assert.equal(call.init?.cache, 'no-store');
        assert.equal(call.status, 200);
        assert.equal(call.headers.get('cache-control'), 'no-store');
        assert.equal(call.headers.get('set-cookie'), null);
        assert.equal(call.headers.get('location'), null);
        assert.ok(call.headers.get('x-request-id'));
      }
    }
  );
});

//===================================================================

test('Admin Orders BFF preserves upstream denials, never converts them into an empty registry or refreshes on 403', async () => {
  // These are authoritative backend responses, not simulated permission
  // rules. The existing Mongo/API tests exercise actual access enforcement.
  for (const [status, code, cookie] of [
    [401, 'AUTH_SESSION_INVALID', ''],
    [401, 'AUTH_SESSION_REVOKED', accessCookie],
    [403, 'AUTH_USER_BLOCKED', accessCookie],
    [403, 'ADMIN_PERMISSION_DENIED', `${accessCookie}; ${refreshCookie}`],
    [403, 'ADMIN_ACCESS_REVOKED', `${accessCookie}; ${refreshCookie}`],
    [404, undefined, accessCookie],
    [503, 'SERVICE_UNAVAILABLE', accessCookie],
  ] as const) {
    await withOrdersBff(
      () =>
        upstreamJson(
          {
            status: 'error',
            message: 'Upstream denied request',
            ...(code ? { code } : {}),
          },

          status
        ),

      async ({ backendCalls, localCalls }) => {
        const expected = (error: unknown) =>
          error instanceof ApiError &&
          error.httpStatus === status &&
          (code === undefined || error.backendCode === code);

        await assert.rejects(
          browserOrders.getAdminOrders({ scope: 'global' }),
          expected
        );

        await assert.rejects(
          browserOrders.getAdminOrderOptions({
            scope: 'global',
            kind: 'owner',
          }),

          expected
        );

        await assert.rejects(
          browserOrders.getAdminOrderDetail(orderId),
          expected
        );

        assert.deepEqual(
          backendCalls.map(({ url }) => url.pathname),
          [
            apiRoutes.admin.orders.list,
            apiRoutes.admin.orders.options,
            apiRoutes.admin.orders.details(orderId),
          ]
        );

        for (const { init } of backendCalls) {
          assert.equal(
            new Headers(init?.headers).get('cookie'),
            cookie ? accessCookie : null
          );
        }

        assert.equal(localCalls.length, 3);

        for (const call of localCalls) {
          assert.equal(call.status, status);
          assert.equal(call.headers.get('cache-control'), 'no-store');

          if (code === 'AUTH_SESSION_REVOKED' || code === 'AUTH_USER_BLOCKED') {
            assert.ok(
              call.headers.get('set-cookie')?.includes(ACCESS_TOKEN_COOKIE_NAME)
            );
          }
        }
      },

      cookie
    );
  }
});

//===================================================================

test('direct Admin Orders BFF requests preserve invalid query input for server validation and do not trust caller headers', async () => {
  await withOrdersBff(
    () => upstreamJson({ status: 'error', message: 'Invalid query' }, 400),

    async ({ backendCalls }) => {
      for (const [local, handler, backendPath] of [
        [routes.list, listRoute.GET, apiRoutes.admin.orders.list],
        [routes.options, optionsRoute.GET, apiRoutes.admin.orders.options],
      ] as const) {
        const search =
          '?scope=global&scope=owner&ownerId%5B%24ne%5D=x&unknown=1';

        const response = await handler(
          new NextRequest(browserOrigin + local + search, {
            headers: {
              cookie: `${accessCookie}; ${refreshCookie}; unrelated=private`,
              'x-e-pharmacy-bff-secret': 'forged',
              'x-e-pharmacy-auth-proxy': 'next-bff',
              authorization: 'Bearer forged',
              'x-admin-permission': 'orders.edit',
            },
          }),

          { params: Promise.resolve({}) }
        );

        assert.equal(response.status, 400);
        assert.equal(response.headers.get('cache-control'), 'no-store');

        const { url, init } = backendCalls.at(-1)!;

        assert.equal(url.pathname, backendPath);

        assert.deepEqual(
          [...url.searchParams],
          [...new URLSearchParams(search)]
        );

        const headers = new Headers(init?.headers);

        assert.equal(headers.get('x-e-pharmacy-bff-secret'), null);
        assert.equal(headers.get('x-e-pharmacy-auth-proxy'), null);
        assert.equal(headers.get('authorization'), null);
        assert.equal(headers.get('x-admin-permission'), null);
        assert.equal(headers.get('cookie'), accessCookie);
      }

      assert.equal(backendCalls.length, 2);

      const productId = '1'.repeat(24);
      const otherProductId = '2'.repeat(24);

      for (const [local, handler, backendPath] of [
        [routes.list, listRoute.GET, apiRoutes.admin.orders.list],
        [routes.options, optionsRoute.GET, apiRoutes.admin.orders.options],
      ] as const) {
        const search =
          `?scope=product&scopeId=${productId}&scopeId=${otherProductId}` +
          (local === routes.options ? '&kind=order' : '');

        const response = await handler(
          new NextRequest(browserOrigin + local + search, {
            headers: { cookie: accessCookie },
          }),

          { params: Promise.resolve({}) }
        );

        assert.equal(response.status, 400);
        assert.equal(response.headers.get('cache-control'), 'no-store');

        const { url } = backendCalls.at(-1)!;

        assert.equal(url.pathname, backendPath);

        assert.deepEqual(url.searchParams.getAll('scopeId'), [
          productId,
          otherProductId,
        ]);
      }

      assert.equal(backendCalls.length, 4);

      const tooLong = await listRoute.GET(
        new NextRequest(
          browserOrigin + routes.list + '?search=' + 'a'.repeat(4097)
        ),

        { params: Promise.resolve({}) }
      );

      assert.equal(tooLong.status, 414);
      assert.equal(tooLong.headers.get('cache-control'), 'no-store');

      assert.equal(
        backendCalls.length,
        4,
        'Oversized query must not reach backend'
      );
    }
  );
});

//===================================================================

test('Admin Orders browser methods fail closed on invalid DTOs and BFF rejects malformed upstream JSON', async () => {
  await withOrdersBff(
    ({ url }) =>
      url.pathname === apiRoutes.admin.orders.list
        ? upstreamJson(success({ ...list, statistics: null }))
        : new Response('<html>Invalid upstream</html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          }),

    async ({ localCalls }) => {
      await assert.rejects(
        browserOrders.getAdminOrders({ scope: 'global' }),

        (error: unknown) =>
          error instanceof ApiError &&
          error.transportCode === 'INVALID_RESPONSE'
      );

      await assert.rejects(
        browserOrders.getAdminOrderOptions({ scope: 'global', kind: 'owner' }),

        (error: unknown) =>
          error instanceof ApiError &&
          error.httpStatus === 502 &&
          error.backendCode === 'INVALID_BACKEND_RESPONSE'
      );

      assert.deepEqual(
        localCalls.map(({ status }) => status),
        [200, 502]
      );

      assert.equal(localCalls[1]?.headers.get('cache-control'), 'no-store');
    }
  );
});

//===================================================================

test('Admin Orders session refresh rechecks permission on the same GET and never authorizes a denied retry', async () => {
  for (const [read, path] of [
    [
      () => browserOrders.getAdminOrders({ scope: 'owner', scopeId: ownerId }),
      apiRoutes.admin.orders.list,
    ],
    [
      () => browserOrders.getAdminOrderDetail(orderId),
      apiRoutes.admin.orders.details(orderId),
    ],
  ] as const) {
    await withOrdersBff(
      ({ url, init }) => {
        if (url.pathname === apiRoutes.auth.refresh) {
          return upstreamJson(
            success({
              tokens: {
                accessToken: 'renewed-access',
                refreshToken: 'renewed-refresh',
                accessTokenExpiresIn: 900,
                refreshTokenExpiresIn: 2592000,
              },
            })
          );
        }

        const cookie = new Headers(init?.headers).get('cookie');

        return cookie === accessCookie
          ? upstreamJson(
              {
                status: 'error',
                message: 'Session expired',
                code: 'AUTH_SESSION_INVALID',
              },
              401
            )
          : upstreamJson(
              {
                status: 'error',
                message: 'Permission denied',
                code: 'ADMIN_PERMISSION_DENIED',
              },
              403
            );
      },

      async ({ backendCalls, localCalls }) => {
        await assert.rejects(
          read(),

          (error: unknown) =>
            error instanceof ApiError &&
            error.httpStatus === 403 &&
            error.backendCode === 'ADMIN_PERMISSION_DENIED'
        );

        assert.deepEqual(
          backendCalls.map(({ url, init }) => [url.pathname, init?.method]),
          [
            [path, 'GET'],
            [apiRoutes.auth.refresh, 'POST'],
            [path, 'GET'],
          ]
        );

        assert.equal(backendCalls[0]?.url.search, backendCalls[2]?.url.search);
        assert.equal(backendCalls[1]?.url.search, '');

        const refreshHeaders = new Headers(backendCalls[1]?.init?.headers);

        assert.equal(refreshHeaders.get('cookie'), refreshCookie);

        assert.equal(
          refreshHeaders.get('x-e-pharmacy-bff-secret'),
          trustedSecret
        );

        assert.equal(refreshHeaders.get('x-e-pharmacy-auth-proxy'), 'next-bff');

        const retryHeaders = new Headers(backendCalls[2]?.init?.headers);

        assert.equal(
          retryHeaders.get('cookie'),
          `${ACCESS_TOKEN_COOKIE_NAME}=renewed-access`
        );

        assert.equal(retryHeaders.get('x-e-pharmacy-bff-secret'), null);
        assert.equal(localCalls.length, 1);
        assert.equal(localCalls[0]?.status, 403);
        assert.equal(localCalls[0]?.headers.get('cache-control'), 'no-store');

        assert.ok(
          localCalls[0]?.headers
            .get('set-cookie')
            ?.includes(ACCESS_TOKEN_COOKIE_NAME)
        );
      }
    );
  }
});

//===================================================================

const detail = {
  id: orderId,
  orderNumber: 'ORD-123',
  status: 'new',
  createdAt: '2026-12-18T20:00:00.000Z',
  createdByType: 'client',
  paymentMethod: 'cash',
  deliveryMethod: 'pickup',
  totalItems: 1,
  totalPrice: 15,
  currency: '₴',
  owner: null,
  pharmacy: { id: pharmacyId, name: 'Pharmacy', exists: true, canOpen: true },
  client: { id: ownerId, name: 'Client', exists: false, canOpen: false },

  items: [
    {
      id: `${orderId}-line-1`,
      productId: ownerId,
      name: 'Historical product',
      article: 'OLD-ARTICLE',
      rating: 4.5,
      reviewsCount: 2,
      quantity: 1,
      unitPrice: 15,
      totalPrice: 15,
      exists: false,
      canOpen: false,
    },
  ],
};

//===================================================================

test('Admin detail client normalizes IDs, forwards the signal and rejects invalid requests and mismatched responses', async () => {
  const client = recorder(success(detail));
  const { signal } = new AbortController();

  assert.deepEqual(
    await client.getAdminOrderDetail(orderId.toUpperCase(), { signal }),
    detail
  );

  assert.deepEqual(client.calls, [
    {
      path: routes.details(orderId),
      init: { method: 'GET', cache: 'no-store', signal },
    },
  ]);

  for (const id of ['', 'invalid', '../options', `${orderId}?scope=global`]) {
    await assert.rejects(
      client.getAdminOrderDetail(id),
      InvalidQueryParameterError
    );
  }

  assert.equal(client.calls.length, 1);

  for (const value of [
    { ...detail, id: ownerId },
    { ...detail, items: null },
  ]) {
    await assert.rejects(
      recorder(success(value)).getAdminOrderDetail(orderId),

      (error: unknown) =>
        error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
    );
  }
});

//===================================================================

test('Admin detail browser uses the private GET only, with no query and a no-store response', async () => {
  await withOrdersBff(
    () => upstreamJson(success(detail)),
    async ({ backendCalls, localCalls }) => {
      assert.deepEqual(
        await browserOrders.getAdminOrderDetail(orderId.toUpperCase()),
        detail
      );

      assert.equal(backendCalls.length, 1);
      assert.equal(localCalls.length, 1);

      const { url, init } = backendCalls[0]!;

      assert.equal(url.pathname, apiRoutes.admin.orders.details(orderId));
      assert.equal(url.search, '');
      assert.equal(init?.method, 'GET');
      assert.equal(init?.body, undefined);
      assert.equal(init?.cache, 'no-store');
      assert.equal(new Headers(init?.headers).get('cookie'), accessCookie);
      assert.equal(localCalls[0]?.path, routes.details(orderId));
      assert.equal(localCalls[0]?.headers.get('cache-control'), 'no-store');
      assert.equal(localCalls[0]?.headers.get('set-cookie'), null);
      assert.equal(localCalls[0]?.headers.get('location'), null);
    }
  );
});

//===================================================================

test('Admin detail BFF rejects invalid path parameters and forwards unexpected query fields for backend validation', async () => {
  await withOrdersBff(
    () => upstreamJson({ status: 'error', message: 'Invalid query' }, 400),

    async ({ backendCalls }) => {
      for (const invalidId of ['bad-id', '%2Foptions', 'options']) {
        const res = await detailRoute.GET(
          new NextRequest(browserOrigin + routes.details(orderId)),
          { params: Promise.resolve({ orderId: invalidId }) }
        );

        assert.equal(res.status, 400);
        assert.equal(res.headers.get('cache-control'), 'no-store');
      }

      assert.equal(backendCalls.length, 0);

      const response = await detailRoute.GET(
        new NextRequest(
          browserOrigin +
            routes.details(orderId) +
            '?ownerId=forged&orderId=forged',
          {
            headers: {
              cookie: accessCookie,
              authorization: 'Bearer forged',
              'x-admin-permission': 'orders.edit',
              'x-e-pharmacy-bff-secret': 'forged',
            },
          }
        ),
        { params: Promise.resolve({ orderId: orderId.toUpperCase() }) }
      );

      assert.equal(response.status, 400);
      assert.equal(backendCalls.length, 1);

      const { url, init } = backendCalls[0]!;

      assert.equal(url.pathname, apiRoutes.admin.orders.details(orderId));
      assert.equal(url.search, '?ownerId=forged&orderId=forged');

      const headers = new Headers(init?.headers);

      assert.equal(headers.get('authorization'), null);
      assert.equal(headers.get('x-admin-permission'), null);
      assert.equal(headers.get('x-e-pharmacy-bff-secret'), null);
    }
  );
});

//===================================================================

test('browser method resources use only their active private GET and reject mismatched IDs', async () => {
  const delivery = {
    id: orderId,
    method: 'postal_delivery',
    recipient: { name: 'Saved recipient' },
  };

  const payment = {
    id: orderId,
    method: 'bank_transfer',
    bankDetailsState: 'restricted',
  };

  for (const [payload, method, route, backendPath] of [
    [
      delivery,
      'getAdminOrderDelivery',
      routes.delivery,
      apiRoutes.admin.orders.delivery,
    ],
    [
      payment,
      'getAdminOrderPayment',
      routes.payment,
      apiRoutes.admin.orders.payment,
    ],
  ] as const) {
    const signal = new AbortController().signal;
    const client = recorder(success(payload));

    assert.deepEqual(
      await client[method](orderId.toUpperCase(), { signal }),
      payload
    );

    assert.deepEqual(client.calls, [
      {
        path: route(orderId),
        init: { method: 'GET', cache: 'no-store', signal },
      },
    ]);

    await assert.rejects(client[method]('bad-id'), InvalidQueryParameterError);

    await assert.rejects(
      recorder(success({ ...payload, id: ownerId }))[method](orderId),
      ApiError
    );

    await withOrdersBff(
      () => upstreamJson(success(payload)),

      async ({ backendCalls, localCalls }) => {
        assert.deepEqual(await browserOrders[method](orderId), payload);
        assert.equal(backendCalls.length, 1);
        assert.equal(backendCalls[0]?.url.pathname, backendPath(orderId));
        assert.equal(backendCalls[0]?.init?.method, 'GET');
        assert.equal(backendCalls[0]?.init?.cache, 'no-store');
        assert.equal(localCalls[0]?.path, route(orderId));
        assert.equal(localCalls[0]?.headers.get('cache-control'), 'no-store');
      }
    );
  }
});
