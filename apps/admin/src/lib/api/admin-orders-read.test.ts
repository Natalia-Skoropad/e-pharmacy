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
    'getAdminOrderOptions',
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

  const productPage = { ...payload, items: [productRow] };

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
              : assert.fail('Unexpected local Orders route');

        const headers = new Headers(init?.headers);

        if (cookie) headers.set('cookie', cookie);

        const response = await handler(
          new NextRequest(url, {
            method: init?.method,
            headers,
            signal: init?.signal ?? undefined,
          }),

          { params: Promise.resolve({}) }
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

test('Admin Orders expose exactly two private GET handlers and browser read methods', () => {
  assert.deepEqual(routes, {
    list: '/api/admin/orders',
    options: '/api/admin/orders/options',
  });

  assert.deepEqual(apiRoutes.admin.orders, {
    list: '/admin/orders',
    options: '/admin/orders/options',
  });

  assert.deepEqual(Object.keys(listRoute), ['GET']);
  assert.deepEqual(Object.keys(optionsRoute), ['GET']);

  assert.deepEqual(Object.keys(browserOrders).sort(), [
    'getAdminOrderOptions',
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

        assert.deepEqual(
          backendCalls.map(({ url }) => url.pathname),
          [apiRoutes.admin.orders.list, apiRoutes.admin.orders.options]
        );

        for (const { init } of backendCalls) {
          assert.equal(
            new Headers(init?.headers).get('cookie'),
            cookie ? accessCookie : null
          );
        }

        assert.equal(localCalls.length, 2);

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
        2,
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
        browserOrders.getAdminOrders({ scope: 'owner', scopeId: ownerId }),

        (error: unknown) =>
          error instanceof ApiError &&
          error.httpStatus === 403 &&
          error.backendCode === 'ADMIN_PERMISSION_DENIED'
      );

      assert.deepEqual(
        backendCalls.map(({ url, init }) => [url.pathname, init?.method]),
        [
          [apiRoutes.admin.orders.list, 'GET'],
          [apiRoutes.auth.refresh, 'POST'],
          [apiRoutes.admin.orders.list, 'GET'],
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
});
