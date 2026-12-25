import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';

import { apiRoutes } from '@e-pharmacy/api-client/contracts';
import { ApiError } from '@e-pharmacy/api-client/transport';

import type { ClientOrder } from '@e-pharmacy/types/orders';

import {
  ACCESS_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_NAME,
} from '@e-pharmacy/config/auth';

import * as listRoute from '@/app/api/orders/route';
import * as detailRoute from '@/app/api/orders/[orderId]/route';
import * as cancelRoute from '@/app/api/orders/[orderId]/cancel/route';
import { clientApiRoutes } from '@/lib/api/routes/client-api-routes';

import {
  cancelClientOrder,
  getOrderDetails,
  getOrders,
} from '@/lib/api/browser/orders.api';

//===================================================================

const orderId = 'a'.repeat(24);
const pharmacyId = 'b'.repeat(24);
const otherId = 'c'.repeat(24);
const localOrigin = 'https://client.example';
const backendOrigin = 'https://orders-backend.example';
const accessCookie = `${ACCESS_TOKEN_COOKIE_NAME}=test-access`;
const refreshCookie = `${REFRESH_TOKEN_COOKIE_NAME}=test-refresh`;
const routes = clientApiRoutes.orders;
const cancellation = { reasonCode: 'other', otherReason: 'No longer needed' };

//===================================================================

const order = {
  id: orderId,
  orderNumber: 'EP-20261225-100000-ABCDEF12',
  createdAt: '2026-12-25T10:00:00.000Z' as ClientOrder['createdAt'],
  pharmacyId,
  pharmacyName: 'Historical pharmacy',
  totalItems: 1,
  totalPrice: 100,
  currency: '₴',
  status: 'new',
  createdByType: 'client',
  statusHistory: [],
  activityHistory: [],
  paymentMethod: 'cash',
  delivery: { method: 'pickup' },
  managerCommentsCount: 0,
  items: [
    {
      id: 'd'.repeat(24),
      productId: 'e'.repeat(24),
      productOfferId: 'f'.repeat(24),
      name: 'Historical product',
      article: 'TEST-ARTICLE',
      quantity: 1,
      unitPrice: 100,
      totalPrice: 100,
    },
  ],
} satisfies ClientOrder;

//===================================================================

function list<T extends object>(item: T) {
  return {
    items: [item],
    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,

    statistics: {
      new: { count: 1, amount: 100 },
      in_progress: { count: 0, amount: 0 },
      successful: { count: 0, amount: 0 },
      rejected: { count: 0, amount: 0 },
    },

    earliestCreatedAt: '2026-12-25',
    availableOrderDates: ['2026-12-25'],
  };
}

//===================================================================

type BackendCall = Readonly<{ url: URL; init?: RequestInit }>;
type LocalCall = Readonly<{ path: string; init?: RequestInit; status: number }>;

//===================================================================

// Keep the real browser client and Next route handlers. Simulate only the
// upstream response, not authorization logic (covered by API integration).
async function withOrderBff(
  backend: (call: BackendCall) => Response,
  run: (calls: {
    backendCalls: BackendCall[];
    localCalls: LocalCall[];
  }) => Promise<void>,
  cookie = `${accessCookie}; ${refreshCookie}; unrelated=private`
) {
  const originalFetch = globalThis.fetch;

  const envBefore = {
    NODE_ENV: process.env.NODE_ENV,
    API_BASE_URL: process.env.API_BASE_URL,
    BFF_PROXY_SECRET: process.env.BFF_PROXY_SECRET,
  };

  const backendCalls: BackendCall[] = [];
  const localCalls: LocalCall[] = [];

  Object.assign(process.env, {
    NODE_ENV: 'test',
    API_BASE_URL: backendOrigin,
    BFF_PROXY_SECRET: 'test-only-secret',
  });

  try {
    globalThis.fetch = async (input, init) => {
      const path = String(input);
      const url = new URL(path, localOrigin);

      if (url.origin === localOrigin) {
        assert.ok(path.startsWith('/api/'));

        const headers = new Headers(init?.headers);

        if (cookie) headers.set('cookie', cookie);

        const handler =
          url.pathname === routes.list
            ? listRoute.GET
            : url.pathname === routes.details(orderId)
              ? detailRoute.GET
              : url.pathname === routes.cancel(orderId)
                ? cancelRoute.POST
                : assert.fail('Unexpected local order route');

        const response = await handler(
          new NextRequest(url, {
            method: init?.method,
            headers,
            body: typeof init?.body === 'string' ? init.body : undefined,
            signal: init?.signal ?? undefined,
          }),

          { params: Promise.resolve({ orderId }) }
        );

        localCalls.push({ path, init, status: response.status });
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('location'), null);

        return response;
      }

      // No real external requests, even if a path is accidentally changed.
      assert.equal(url.origin, backendOrigin);

      const call = { url, init };

      backendCalls.push(call);

      return backend(call);
    };

    await run({ backendCalls, localCalls });
  } finally {
    globalThis.fetch = originalFetch;

    for (const [key, value] of Object.entries(envBefore)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

//===================================================================

function upstream(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      'cache-control': 'public, max-age=3600',
      location: 'https://untrusted.example',
    },
  });
}

//===================================================================

function success(data: unknown) {
  return { status: 'success', data };
}

//===================================================================

test('Client browser order reads and cancellation use the real private BFF, preserve scope and send only the trusted cookie', async () => {
  await withOrderBff(
    ({ url }) =>
      upstream(
        success(
          url.pathname === apiRoutes.orders.list
            ? list(order)
            : {
                order:
                  url.pathname === apiRoutes.orders.cancel(orderId)
                    ? { ...order, status: 'rejected' }
                    : order,
              }
        )
      ),
    async ({ backendCalls, localCalls }) => {
      const response = await getOrders({ pharmacyId, page: 1, perPage: 20 });

      assert.deepEqual(
        response.items.map((item) => item.id),
        [orderId]
      );
      assert.equal(response.total, 1);
      assert.deepEqual(response.statistics, list(order).statistics);
      assert.deepEqual(await getOrderDetails(orderId), { order });

      const cancelled = await cancelClientOrder(orderId, cancellation);

      assert.deepEqual(cancelled, { order: { ...order, status: 'rejected' } });

      for (const data of [response.items[0]!, cancelled.order]) {
        assert.equal(data.managerCommentsCount, 0);
        assert.equal('managerComment' in data, false);
        assert.equal('managerComments' in data, false);
      }

      assert.deepEqual(
        backendCalls.map(({ url }) => url.pathname),
        [
          apiRoutes.orders.list,
          apiRoutes.orders.details(orderId),
          apiRoutes.orders.cancel(orderId),
        ]
      );

      assert.deepEqual(Object.fromEntries(backendCalls[0]!.url.searchParams), {
        pharmacyId,
        page: '1',
        perPage: '20',
      });

      assert.deepEqual(
        backendCalls.map(({ init }) => init?.method),
        ['GET', 'GET', 'POST']
      );

      assert.equal(backendCalls[0]?.init?.body, undefined);
      assert.equal(backendCalls[1]?.init?.body, undefined);

      assert.deepEqual(
        JSON.parse(String(backendCalls[2]?.init?.body)),
        cancellation
      );

      assert.deepEqual(
        localCalls.map(({ status }) => status),
        [200, 200, 200]
      );

      for (const { init } of backendCalls) {
        const headers = new Headers(init?.headers);

        assert.equal(headers.get('cookie'), accessCookie);
        assert.equal(headers.get('authorization'), null);
        assert.equal(init?.cache, 'no-store');
      }

      for (const { init } of localCalls) {
        assert.equal(init?.credentials, 'same-origin');
        assert.equal(init?.cache, 'no-store');
      }

      assert.equal(
        new Headers(localCalls[2]?.init?.headers).get('x-e-pharmacy-csrf'),
        '1'
      );
    }
  );
});

//===================================================================

test('Client browser rejects leaking or mismatched order responses, and direct BFF denials and CSRF failures remain errors', async () => {
  const privateOrder = {
    ...order,
    managerComments: [{ text: 'Private note', author: 'Private author' }],
    managerCommentsCount: 1,
  };

  const invalid = (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.transportCode, 'INVALID_RESPONSE');
    assert.equal(error.payload, undefined);
    assert.equal(error.details, undefined);

    return true;
  };

  await withOrderBff(
    ({ url }) =>
      upstream(
        success(
          url.pathname === apiRoutes.orders.list
            ? list(privateOrder)
            : { order: privateOrder }
        )
      ),

    async () => {
      await assert.rejects(getOrders(), invalid);
      await assert.rejects(getOrderDetails(orderId), invalid);
      await assert.rejects(cancelClientOrder(orderId, cancellation), invalid);
    }
  );

  await withOrderBff(
    () => upstream(success({ order: { ...order, id: otherId } })),

    async () => {
      await assert.rejects(getOrderDetails(orderId), invalid);
      await assert.rejects(cancelClientOrder(orderId, cancellation), invalid);
    }
  );

  for (const [status, code, cookie] of [
    [401, 'AUTH_SESSION_INVALID', ''],
    [403, 'AUTH_USER_BLOCKED', accessCookie],
  ] as const) {
    await withOrderBff(
      () =>
        upstream({ status: 'error', message: 'Access denied', code }, status),

      async ({ backendCalls, localCalls }) => {
        const denied = (error: unknown) =>
          error instanceof ApiError &&
          error.httpStatus === status &&
          error.backendCode === code;

        await assert.rejects(getOrders(), denied);
        await assert.rejects(getOrderDetails(orderId), denied);
        await assert.rejects(cancelClientOrder(orderId, cancellation), denied);

        assert.equal(backendCalls.length, 3);

        assert.deepEqual(
          localCalls.map((call) => call.status),
          [status, status, status]
        );

        for (const { init } of backendCalls) {
          assert.equal(
            new Headers(init?.headers).get('cookie'),
            cookie || null
          );
        }
      },

      cookie
    );
  }

  await withOrderBff(
    () => upstream({ status: 'error', message: 'Order not found' }, 404),

    async ({ backendCalls }) => {
      const context = { params: Promise.resolve({ orderId }) };

      const denied = await detailRoute.GET(
        new NextRequest(`${localOrigin}${routes.details(orderId)}`, {
          headers: {
            cookie: accessCookie,
            authorization: 'Bearer forged',
          },
        }),

        context
      );

      assert.equal(denied.status, 404);
      assert.equal(denied.headers.get('cache-control'), 'no-store');

      assert.equal(
        new Headers(backendCalls[0]?.init?.headers).get('authorization'),
        null
      );

      assert.deepEqual(await denied.json(), {
        status: 'error',
        message: 'Order not found',
      });

      const deniedCancel = await cancelRoute.POST(
        new NextRequest(`${localOrigin}${routes.cancel(orderId)}`, {
          method: 'POST',

          headers: {
            cookie: accessCookie,
            'content-type': 'application/json',
            'x-e-pharmacy-csrf': '1',
          },

          body: JSON.stringify(cancellation),
        }),

        context
      );

      assert.equal(deniedCancel.status, 404);
      assert.equal(deniedCancel.headers.get('cache-control'), 'no-store');

      const missingCsrf = await cancelRoute.POST(
        new NextRequest(`${localOrigin}${routes.cancel(orderId)}`, {
          method: 'POST',
          headers: { cookie: accessCookie },
        }),

        context
      );

      assert.equal(missingCsrf.status, 403);

      const invalidId = await detailRoute.GET(
        new NextRequest(`${localOrigin}${routes.details('invalid')}`),
        { params: Promise.resolve({ orderId: 'invalid' }) }
      );

      assert.equal(invalidId.status, 400);

      // Invalid route and CSRF are rejected before contacting upstream.
      assert.deepEqual(
        backendCalls.map(({ url }) => url.pathname),
        [apiRoutes.orders.details(orderId), apiRoutes.orders.cancel(orderId)]
      );
    }
  );
});
