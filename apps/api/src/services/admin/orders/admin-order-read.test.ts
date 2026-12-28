import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Types, type PipelineStage } from 'mongoose';

import {
  ADMIN_ACCESS_STATUSES,
  ADMIN_ACCESS_ERROR_CODES,
} from '../../../constants/admin/access/admin-access';

import { ADMIN_PERMISSIONS } from '../../../constants/admin/access/admin-permissions';
import { USER_ROLES } from '../../../constants/auth/auth';

import { User } from '../../../models/accounts/user.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { Product } from '../../../models/catalog/product.model';
import { Order } from '../../../models/orders/order.model';

import {
  adminOrderListQuerySchema,
  adminOrderOptionsQuerySchema,
  adminOrderParamsSchema,
} from '../../../schemas/admin/orders/admin-order-read.schema';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';

import {
  getAdminOrderAccess,
  assertAdminOrderReadAccess,
} from './admin-order-access';

import {
  resolveAdminOrderListScope,
  resolveAdminOrderOptionsScope,
} from './admin-order-scope';

import {
  buildAdminOrderListMatches,
  buildAdminOrderStatisticsPipeline,
  buildAdminOrderRowsPipeline,
  buildAdminOrderDatesPipeline,
} from './admin-order-list-query';

import { listAdminOrdersService } from './admin-order-list.service';
import { getAdminOrderDetailService } from './admin-order-detail.service';

import {
  getAdminOrderDeliveryService,
  getAdminOrderPaymentService,
} from './admin-order-methods.service';

import { type AdminOrderRowSource } from './admin-order-row-projection';

import {
  buildAdminOrderOptionCandidates,
  buildAdminOrderOptionPage,
} from './admin-order-options-query';

import { listAdminOrderOptionsService } from './admin-order-options.service';

//===============================================================

const OWNER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const PHARMACY = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const CLIENT = 'cccccccccccccccccccccccc';
const PRODUCT = 'dddddddddddddddddddddddd';
const ORDER = 'eeeeeeeeeeeeeeeeeeeeeeee';
const OTHER = 'ffffffffffffffffffffffff';

//===============================================================

const permissions = ADMIN_PERMISSIONS;

//===============================================================

function admin(
  extra: AdminAuthorization['permissions'] = [],
  isPlatformOwner = false
): AdminAuthorization {
  return {
    userId: OTHER,
    status: ADMIN_ACCESS_STATUSES.ACTIVE,
    isPlatformOwner,
    permissions: extra,
  };
}

//===============================================================

const ordersOnly = admin([permissions.orders.view]);

//===============================================================

const full = admin([
  permissions.orders.view,
  permissions.pharmacyOwners.view,
  permissions.pharmacies.view,
  permissions.clients.view,
  permissions.products.view,
  permissions.audit.view,
]);

//===============================================================

// Lightweight deterministic DB boundary mocks; no Mongo connection or writes.
function fixture(t: TestContext) {
  const calls: unknown[] = [];

  t.mock.method(User, 'exists', async (filter: Record<string, unknown>) => {
    calls.push(['user', String(filter._id), filter.role]);

    if (
      (String(filter._id) === OWNER && filter.role === USER_ROLES.PHARMACY) ||
      (String(filter._id) === CLIENT && filter.role === USER_ROLES.CLIENT)
    ) {
      return { _id: filter._id };
    }

    return null;
  });

  t.mock.method(Pharmacy, 'exists', async (filter: Record<string, unknown>) => {
    calls.push([
      'pharmacy',
      String(filter._id),
      filter.ownerId ? String(filter.ownerId) : undefined,
    ]);

    return String(filter._id) === PHARMACY &&
      (!filter.ownerId || String(filter.ownerId) === OWNER)
      ? { _id: filter._id }
      : null;
  });

  t.mock.method(Product, 'exists', async (filter: Record<string, unknown>) => {
    calls.push(['product', String(filter._id)]);
    return String(filter._id) === PRODUCT ? { _id: filter._id } : null;
  });

  return calls;
}

//===============================================================

test('Admin Order list query requires an explicit scope, normalized IDs and bounded pagination', () => {
  assert.deepEqual(adminOrderListQuerySchema.parse({ scope: 'global' }), {
    scope: 'global',
    page: 1,
    perPage: 20,
  });

  assert.deepEqual(
    adminOrderListQuerySchema.parse({
      scope: 'owner',
      scopeId: OWNER.toUpperCase(),
      pharmacyId: PHARMACY,
      page: '2',
      perPage: '50',
      status: 'in_progress',
      deliveryMethod: 'pickup',
      paymentMethod: 'cash',
      createdByType: 'manager',
      dateFrom: '2026-12-12',
      dateTo: '2026-12-16',
      orderNumber: 'EP-20261212-123456-1234ABCD',
    }),
    {
      scope: 'owner',
      scopeId: OWNER,
      pharmacyId: PHARMACY,
      page: 2,
      perPage: 50,
      status: 'in_progress',
      deliveryMethod: 'pickup',
      paymentMethod: 'cash',
      createdByType: 'manager',
      dateFrom: '2026-12-12',
      dateTo: '2026-12-16',
      orderNumber: 'EP-20261212-123456-1234ABCD',
    }
  );

  assert.deepEqual(
    adminOrderParamsSchema.parse({ orderId: ORDER.toUpperCase() }),
    { orderId: ORDER }
  );

  for (const query of [
    {},
    { scope: ['global'] },
    { scope: 'anything' },
    { scope: 'global', scopeId: OWNER },
    { scope: 'client' },
    { scope: 'client', scopeId: 'bad-id' },
    { scope: 'global', ownerId: [OWNER, OTHER] },
    { scope: 'global', status: ['new', 'rejected'] },
    { scope: 'global', page: ['1'] },
    { scope: 'global', perPage: ['20'] },
    { scope: 'global', page: '1e1' },
    { scope: 'global', page: true },
    { scope: 'global', page: '10001' },
    { scope: 'global', page: '0' },
    { scope: 'global', perPage: '25' },
    { scope: 'global', perPage: '1000' },
    { scope: 'global', dateFrom: '2026-02-30' },
    { scope: 'global', dateFrom: '2026-12-16', dateTo: '2026-12-15' },
    { scope: 'global', dateFrom: ['2026-12-12'] },
    { scope: 'global', dateTo: '' },
    { scope: 'global', status: 'cancelled' },
    { scope: 'global', deliveryMethod: 'unknown' },
    { scope: 'global', paymentMethod: 'card' },
    { scope: 'global', createdByType: 'admin' },
    { scope: 'global', orderNumber: '.*' },
    { scope: 'global', orderNumber: 'free text' },
    { scope: 'global', orderId: ORDER, orderNumber: 'EP-123' },
    { scope: 'global', ownerId: { $ne: null } },
    { scope: 'global', $where: 'true' },
    { scope: 'global', managerComment: 'private' },
    { scope: 'global', productId: PRODUCT },
    { scope: 'global', 'ownerId[$ne]': OTHER },
    { scope: 'global', search: 'unsupported' },
  ]) {
    assert.equal(
      adminOrderListQuerySchema.safeParse(query).success,
      false,
      JSON.stringify(query)
    );
  }

  assert.equal(
    adminOrderParamsSchema.safeParse({ orderId: 'bad-id' }).success,
    false
  );

  assert.equal(
    adminOrderParamsSchema.safeParse({ orderId: ORDER, pharmacyId: PHARMACY })
      .success,
    false
  );
});

//===============================================================

test('scope matrix rejects duplicate fixed parents and hidden product filters', () => {
  for (const query of [
    { scope: 'global', pharmacyId: PHARMACY },
    { scope: 'owner', scopeId: OWNER, ownerId: OWNER },
    { scope: 'pharmacy', scopeId: PHARMACY, ownerId: OWNER },
    { scope: 'pharmacy', scopeId: PHARMACY, pharmacyId: PHARMACY },
    { scope: 'client', scopeId: CLIENT, clientId: CLIENT },
    { scope: 'client', scopeId: CLIENT, pharmacyId: PHARMACY },
    { scope: 'product', scopeId: PRODUCT, pharmacyId: PHARMACY },
    { scope: 'product', scopeId: PRODUCT, deliveryMethod: 'pickup' },
    { scope: 'product', scopeId: PRODUCT, paymentMethod: 'cash' },
    { scope: 'product', scopeId: PRODUCT, createdByType: 'client' },
  ]) {
    assert.equal(
      adminOrderListQuerySchema.safeParse(query).success,
      false,
      JSON.stringify(query)
    );
  }

  for (const query of [
    {
      scope: 'global',
      ownerId: OWNER,
      pharmacyId: PHARMACY,
      clientId: CLIENT,
      orderId: ORDER,
    },
    { scope: 'owner', scopeId: OWNER, pharmacyId: PHARMACY, clientId: CLIENT },
    {
      scope: 'pharmacy',
      scopeId: PHARMACY,
      clientId: CLIENT,
      createdByType: 'manager',
    },
    {
      scope: 'product',
      scopeId: PRODUCT,
      ownerId: OWNER,
      pharmacyId: PHARMACY,
      clientId: CLIENT,
      status: 'rejected',
    },
    {
      scope: 'client',
      scopeId: CLIENT,
      ownerId: OWNER,
      pharmacyId: PHARMACY,
      orderId: ORDER,
    },
  ]) {
    assert.equal(
      adminOrderListQuerySchema.safeParse(query).success,
      true,
      JSON.stringify(query)
    );
  }
});

//===============================================================

test('options query has strict selector dependencies, safe input and selected identity', () => {
  assert.deepEqual(
    adminOrderOptionsQuerySchema.parse({
      scope: 'global',
      kind: 'owner',
      selectedId: OWNER.toUpperCase(),
      search: '  test.*  ',
    }),
    {
      scope: 'global',
      kind: 'owner',
      page: 1,
      perPage: 50,
      selectedId: OWNER,
      search: 'test.*',
    }
  );

  for (const query of [
    { scope: 'global', kind: 'pharmacy' },
    { scope: 'owner', scopeId: OWNER, kind: 'owner' },
    { scope: 'pharmacy', scopeId: PHARMACY, kind: 'pharmacy' },
    { scope: 'pharmacy', scopeId: PHARMACY, kind: 'owner' },
    { scope: 'client', scopeId: CLIENT, kind: 'client' },
    { scope: 'global', kind: 'order', selectedId: 'bad-id' },
    { scope: 'global', kind: 'order', selectedId: [ORDER] },
    { scope: 'global', kind: 'order', search: ['one', 'two'] },
    { scope: 'global', kind: 'order', search: 'a\nb' },
    { scope: 'global', kind: 'order', search: 'a'.repeat(81) },
    { scope: 'global', kind: 'order', perPage: '51' },
    { scope: 'global', kind: 'order', page: ['1'] },
    {
      scope: 'product',
      scopeId: PRODUCT,
      kind: 'order',
      createdByType: 'manager',
    },
    { scope: 'global', kind: 'order', includePrivate: true },
  ]) {
    assert.equal(
      adminOrderOptionsQuerySchema.safeParse(query).success,
      false,
      JSON.stringify(query)
    );
  }

  assert.equal(
    adminOrderOptionsQuerySchema.safeParse({
      scope: 'owner',
      scopeId: OWNER,
      kind: 'pharmacy',
      perPage: '1',
    }).success,
    true
  );

  assert.equal(
    adminOrderOptionsQuerySchema.safeParse({
      scope: 'global',
      ownerId: OWNER,
      kind: 'pharmacy',
    }).success,
    true
  );
});

//===============================================================

test('orders.view is mandatory, parent/detail/bank/audit permissions are independent', () => {
  const access = getAdminOrderAccess(ordersOnly);

  assert.equal(access.canView, true);
  assert.equal(access.canViewOwners, false);
  assert.equal(access.canViewPharmacies, false);
  assert.equal(access.canViewClients, false);
  assert.equal(access.canViewProducts, false);
  assert.equal(access.canViewBankDetails, false);
  assert.equal(access.canViewHistory, false);

  for (const context of [
    'owner',
    'pharmacy',
    'client',
    'product',
    'history',
    'bankDetails',
  ] as const) {
    assert.throws(() => assertAdminOrderReadAccess(ordersOnly, context), {
      status: 403,
      code: ADMIN_ACCESS_ERROR_CODES.PERMISSION_DENIED,
    });

    assert.doesNotThrow(() => assertAdminOrderReadAccess(full, context));

    assert.doesNotThrow(() =>
      assertAdminOrderReadAccess(admin([], true), context)
    );
  }

  assert.doesNotThrow(() => assertAdminOrderReadAccess(ordersOnly, 'detail'));

  assert.throws(
    () =>
      assertAdminOrderReadAccess(
        admin([permissions.pharmacies.view, permissions.audit.view]),
        'global'
      ),
    { status: 403 }
  );

  assert.throws(() => assertAdminOrderReadAccess(null, 'global'), {
    status: 403,
  });

  const revoked = {
    ...admin([], true),
    status: ADMIN_ACCESS_STATUSES.REVOKED,
  } as unknown as AdminAuthorization;

  assert.throws(() => assertAdminOrderReadAccess(revoked, 'global'), {
    status: 403,
  });

  assert.equal(
    getAdminOrderAccess(
      admin([permissions.orders.view, permissions.pharmacies.view])
    ).canViewBankDetails,
    true
  );

  assert.equal(
    getAdminOrderAccess(
      admin([permissions.orders.view, permissions.audit.view])
    ).canViewHistory,
    true
  );
});

//===============================================================

test('unauthorized or malformed calls fail before any parent lookup, including options', async (t) => {
  const calls = fixture(t);

  for (const query of [
    { scope: 'owner', scopeId: OWNER, kind: 'pharmacy' },
    { scope: 'pharmacy', scopeId: PHARMACY, kind: 'order' },
    { scope: 'product', scopeId: PRODUCT, kind: 'order' },
    { scope: 'client', scopeId: CLIENT, kind: 'order' },
  ]) {
    await assert.rejects(resolveAdminOrderOptionsScope(ordersOnly, query), {
      status: 403,
    });

    const listQuery = { scope: query.scope, scopeId: query.scopeId };

    await assert.rejects(resolveAdminOrderListScope(ordersOnly, listQuery), {
      status: 403,
    });
  }

  await assert.rejects(
    resolveAdminOrderListScope(full, { scope: 'owner', scopeId: ['bad'] }),
    { status: 400 }
  );

  await assert.rejects(
    resolveAdminOrderOptionsScope(full, { scope: 'global', kind: 'pharmacy' }),
    { status: 400 }
  );

  await assert.rejects(resolveAdminOrderListScope(null, { scope: 'global' }), {
    status: 403,
  });

  assert.deepEqual(calls, []);
});

//===============================================================

test('fixed scopes use existing parents and correct roles without filtering by current status', async (t) => {
  const calls = fixture(t);

  for (const [scope, scopeId, field] of [
    ['owner', OWNER, 'ownerId'],
    ['pharmacy', PHARMACY, 'pharmacyId'],
    ['product', PRODUCT, 'productId'],
    ['client', CLIENT, 'clientId'],
  ] as const) {
    const result = await resolveAdminOrderListScope(full, {
      scope,
      scopeId,
      orderId: ORDER,
    });

    assert.deepEqual(result.fixedScope, { kind: scope, id: scopeId });
    assert.equal(result.entityFilters[field], scopeId);
    assert.equal(result.entityFilters.orderId, ORDER);
    assert.equal(Object.isFrozen(result.entityFilters), true);
    assert.equal(Object.isFrozen(result.query), true);

    await assert.rejects(
      resolveAdminOrderListScope(full, { scope, scopeId: OTHER }),
      { status: 404 }
    );

    await assert.rejects(
      resolveAdminOrderOptionsScope(full, {
        scope,
        scopeId: OTHER,
        kind: 'order',
      }),

      { status: 404 }
    );
  }

  await assert.rejects(
    resolveAdminOrderListScope(full, { scope: 'client', scopeId: OWNER }),
    { status: 404 }
  );

  assert.deepEqual(calls[0], ['user', OWNER, USER_ROLES.PHARMACY]);

  const count = calls.length;

  const global = await resolveAdminOrderListScope(ordersOnly, {
    scope: 'global',
  });

  assert.deepEqual(global.fixedScope, { kind: 'global' });
  assert.equal(calls.length, count);
});

//===============================================================

test('owner/pharmacy combinations are validated without overriding a fixed parent', async (t) => {
  fixture(t);

  const global = await resolveAdminOrderListScope(ordersOnly, {
    scope: 'global',
    ownerId: OWNER,
    pharmacyId: PHARMACY,
  });

  assert.equal(global.entityFilters.ownerId, OWNER);
  assert.equal(global.entityFilters.pharmacyId, PHARMACY);

  const owner = await resolveAdminOrderListScope(full, {
    scope: 'owner',
    scopeId: OWNER,
    pharmacyId: PHARMACY,
    clientId: CLIENT,
  });

  assert.equal(owner.entityFilters.ownerId, OWNER);
  assert.equal(owner.entityFilters.pharmacyId, PHARMACY);
  assert.equal(owner.entityFilters.clientId, CLIENT);

  for (const query of [
    { scope: 'global', ownerId: OWNER, pharmacyId: OTHER },
    { scope: 'owner', scopeId: OWNER, pharmacyId: OTHER },
    {
      scope: 'product',
      scopeId: PRODUCT,
      ownerId: OTHER,
      pharmacyId: PHARMACY,
    },
    { scope: 'client', scopeId: CLIENT, ownerId: OWNER, pharmacyId: OTHER },
  ]) {
    await assert.rejects(resolveAdminOrderListScope(full, query), {
      status: 403,
    });

    await assert.rejects(
      resolveAdminOrderOptionsScope(full, { ...query, kind: 'order' }),
      { status: 403 }
    );
  }
});

//===============================================================

test('options preserve fixed parent and upstream selections, never their own or downstream selection', async (t) => {
  fixture(t);

  const common = {
    ownerId: OWNER,
    pharmacyId: PHARMACY,
    clientId: CLIENT,
    orderId: ORDER,
  };

  for (const kind of ['owner', 'pharmacy', 'client', 'order'] as const) {
    const result = await resolveAdminOrderOptionsScope(full, {
      ...common,
      scope: 'product',
      scopeId: PRODUCT,
      kind,
      selectedId: OTHER,
    });

    assert.equal(result.optionEntityFilters.productId, PRODUCT);

    assert.equal(
      result.optionEntityFilters.ownerId,
      kind === 'owner' ? undefined : OWNER
    );

    assert.equal(
      result.optionEntityFilters.pharmacyId,
      ['owner', 'pharmacy'].includes(kind) ? undefined : PHARMACY
    );

    assert.equal(
      result.optionEntityFilters.clientId,
      kind === 'order' ? CLIENT : undefined
    );

    assert.equal(result.optionEntityFilters.orderId, undefined);
    assert.equal(result.query.selectedId, OTHER); // not a granted or loaded entity
  }

  const fixedClient = await resolveAdminOrderOptionsScope(full, {
    scope: 'client',
    scopeId: CLIENT,
    kind: 'owner',
  });

  assert.equal(fixedClient.optionEntityFilters.clientId, CLIENT);

  const fixedOwner = await resolveAdminOrderOptionsScope(full, {
    scope: 'owner',
    scopeId: OWNER,
    kind: 'pharmacy',
  });

  assert.equal(fixedOwner.optionEntityFilters.ownerId, OWNER);

  const fixedPharmacy = await resolveAdminOrderOptionsScope(full, {
    scope: 'pharmacy',
    scopeId: PHARMACY,
    kind: 'client',
  });

  assert.equal(fixedPharmacy.optionEntityFilters.pharmacyId, PHARMACY);
});

//===============================================================

test('minimal options do not grant current-profile search or directory fallback rights', async (t) => {
  fixture(t);

  for (const [kind, selectedId, entityPermission] of [
    ['owner', OWNER, permissions.pharmacyOwners.view],
    ['pharmacy', PHARMACY, permissions.pharmacies.view],
    ['client', CLIENT, permissions.clients.view],
  ] as const) {
    const query = {
      scope: 'global',
      kind,
      selectedId,
      ...(kind === 'pharmacy' ? { ownerId: OWNER } : {}),
    };

    const restricted = await resolveAdminOrderOptionsScope(ordersOnly, query);

    assert.equal(restricted.maySearchCurrentProfile, false);
    assert.equal(restricted.mayCheckSelectedEntityWithoutOrders, false);

    const privileged = await resolveAdminOrderOptionsScope(
      admin([permissions.orders.view, entityPermission]),
      query
    );

    assert.equal(privileged.maySearchCurrentProfile, true);
    assert.equal(privileged.mayCheckSelectedEntityWithoutOrders, true);

    const noSelectedId = await resolveAdminOrderOptionsScope(full, {
      ...query,
      selectedId: undefined,
    });

    assert.equal(noSelectedId.mayCheckSelectedEntityWithoutOrders, false);
  }

  const order = await resolveAdminOrderOptionsScope(admin([], true), {
    scope: 'global',
    kind: 'order',
    selectedId: ORDER,
  });

  assert.equal(order.maySearchCurrentProfile, false);
  assert.equal(order.mayCheckSelectedEntityWithoutOrders, false);
});

//===============================================================
// Stage 17.4.1: real list service and Mongo pipeline contracts.

const oid = (value: string) => new Types.ObjectId(value);

//===============================================================

function mockFindResult<T>(rows: T[], projections?: string[]) {
  return {
    select: (fields: string) => {
      projections?.push(fields);
      return { lean: async () => rows };
    },
  };
}

//===============================================================

test('list matches intersect fixed parent and optional IDs; dates and statistics have distinct intentional filters', async (t) => {
  fixture(t);

  const pharmacyQueries: Record<string, unknown>[] = [];

  t.mock.method(Pharmacy, 'find', (match: Record<string, unknown>) => {
    pharmacyQueries.push(match);

    return mockFindResult([{ _id: oid(PHARMACY) }]);
  });

  const owner = await buildAdminOrderListMatches(
    await resolveAdminOrderListScope(full, {
      scope: 'owner',
      scopeId: OWNER,
      pharmacyId: PHARMACY,
      clientId: CLIENT,
      orderId: ORDER,
      dateFrom: '2026-12-12',
      dateTo: '2026-12-16',
      deliveryMethod: 'pickup',
      paymentMethod: 'cash',
      createdByType: 'manager',
      status: 'in_progress',
    })
  );

  const base = { pharmacyId: { $in: [oid(PHARMACY)] }, userId: oid(CLIENT) };

  const statistics = {
    ...base,
    _id: oid(ORDER),

    createdAt: {
      $gte: new Date('2026-12-11T22:00:00.000Z'),
      $lte: new Date('2026-12-16T21:59:59.999Z'),
    },

    'delivery.method': 'pickup',
    paymentMethod: 'cash',
    createdByType: 'manager',
  };

  assert.deepEqual(pharmacyQueries, [
    { ownerId: oid(OWNER), _id: oid(PHARMACY) },
  ]);

  assert.deepEqual(owner.datesMatch, base);
  assert.deepEqual(owner.statisticsMatch, statistics);
  assert.deepEqual(owner.rowsMatch, { ...statistics, status: 'in_progress' });

  for (const [scope, scopeId, expected] of [
    ['global', undefined, {}],
    ['pharmacy', PHARMACY, { pharmacyId: oid(PHARMACY) }],
    ['client', CLIENT, { userId: oid(CLIENT) }],
    ['product', PRODUCT, { 'items.productId': oid(PRODUCT) }],
  ] as const) {
    const query = { scope, ...(scopeId ? { scopeId } : {}) };

    const matches = await buildAdminOrderListMatches(
      await resolveAdminOrderListScope(full, query)
    );

    assert.deepEqual(matches.datesMatch, expected);
    assert.deepEqual(matches.rowsMatch, expected);
  }

  const legacy = await buildAdminOrderListMatches(
    await resolveAdminOrderListScope(ordersOnly, {
      scope: 'global',
      orderNumber: 'ep-20261212-1234ABCD',
    })
  );

  assert.deepEqual(legacy.datesMatch, {});

  assert.deepEqual(legacy.rowsMatch, {
    orderNumber: /^ep-20261212-1234ABCD$/i,
  });

  assert.equal(
    (legacy.rowsMatch.orderNumber as RegExp).test('EP-20261212-1234ABCD'),
    true
  );

  assert.equal(
    (legacy.rowsMatch.orderNumber as RegExp).test('EP-20261212-1234ABCD-EXTRA'),
    false
  );
});

//===============================================================

test('unknown optional owner and owner without matching pharmacies never broaden the query', async (t) => {
  fixture(t);

  const lookup = t.mock.method(Pharmacy, 'find', () => mockFindResult([]));

  for (const ownerId of [OWNER, OTHER]) {
    const matches = await buildAdminOrderListMatches(
      await resolveAdminOrderListScope(ordersOnly, {
        scope: 'global',
        ownerId,
      })
    );

    assert.deepEqual(matches.rowsMatch, { pharmacyId: { $in: [] } });
    assert.deepEqual(matches.statisticsMatch, matches.rowsMatch);
    assert.deepEqual(matches.datesMatch, matches.rowsMatch);
  }

  assert.equal(lookup.mock.callCount(), 1); // invalid owner role/identity never resolves pharmacies
});

//===============================================================

test('Mongo pipelines count Orders once, sum matching product lines, and project only bounded rows and safe fields', () => {
  const match = { 'items.productId': oid(PRODUCT) };
  const product = oid(PRODUCT);
  const stats = buildAdminOrderStatisticsPipeline(match, product);

  assert.deepEqual(stats, [
    { $match: match },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },

        amount: {
          $sum: {
            $sum: {
              $map: {
                input: {
                  $filter: {
                    input: '$items',
                    as: 'item',
                    cond: { $eq: ['$$item.productId', product] },
                  },
                },
                as: 'item',
                in: '$$item.totalPrice',
              },
            },
          },
        },
      },
    },
  ]);

  assert.deepEqual(buildAdminOrderStatisticsPipeline({}), [
    { $match: {} },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
        amount: { $sum: '$totalPrice' },
      },
    },
  ]);

  const rows = buildAdminOrderRowsPipeline(match, 3, 50, product);

  assert.deepEqual(rows.slice(0, 4), [
    { $match: match },
    { $sort: { createdAt: -1, _id: -1 } },
    { $skip: 100 },
    { $limit: 50 },
  ]);

  const projection = (rows[4] as PipelineStage.Project).$project;

  assert.deepEqual(
    Object.keys(projection).sort(),
    [
      '_id',
      'userId',
      'pharmacyId',
      'orderNumber',
      'createdAt',
      'status',
      'createdByType',
      'paymentMethod',
      'deliveryMethod',
      'totalItems',
      'totalPrice',
      'currency',
      'rejectedByType',
      'clientSnapshot.name',
      'clientSnapshot.pictureUrl',
      'clientSnapshot.isDefaultPharmacyClient',
      'pharmacySnapshot.name',
      'pharmacySnapshot.imageUrl',
      'productSelection',
    ].sort()
  );

  assert.equal(projection.deliveryMethod, '$delivery.method');
  assert.equal(projection.clientComment, undefined);

  const globalProjection = (
    buildAdminOrderRowsPipeline({}, 1, 20)[4] as PipelineStage.Project
  ).$project;

  assert.equal(globalProjection.clientComment, '$comment');
  assert.equal(globalProjection.productSelection, undefined);

  assert.match(JSON.stringify(projection.productSelection), /\$setUnion/);

  assert.match(
    JSON.stringify(projection.productSelection),
    /\$\$item\.totalPrice/
  );

  assert.match(
    JSON.stringify(projection.productSelection),
    /\$\$item\.quantity/
  );

  assert.doesNotMatch(
    JSON.stringify(rows),
    /\$unwind|managerComments|bankDetails|recipientPhone|statusHistory|activityHistory/
  );

  assert.deepEqual(buildAdminOrderDatesPipeline(match), [
    { $match: match },
    {
      $group: {
        _id: {
          $dateToString: {
            format: '%Y-%m-%d',
            date: '$createdAt',
            timezone: 'Europe/Kyiv',
          },
        },
      },
    },
    { $sort: { _id: 1 } },
  ]);
});

//===============================================================

function sourceRow(
  overrides: Partial<AdminOrderRowSource> = {}
): AdminOrderRowSource {
  return {
    _id: oid(ORDER),
    userId: oid(CLIENT),
    pharmacyId: oid(PHARMACY),
    orderNumber: 'EP-20261212-123456-ABCDEF12',
    createdAt: new Date('2026-12-12T16:00:00Z'),
    status: 'successful',
    createdByType: 'manager',
    deliveryMethod: 'postal_delivery',
    paymentMethod: 'bank_transfer',
    totalItems: 7,
    totalPrice: 150,
    currency: '₴',
    clientComment: 'Client comment',

    clientSnapshot: {
      name: 'Historical client',
      pictureUrl: '/historical/client',
    },

    pharmacySnapshot: {
      name: 'Historical pharmacy',
      imageUrl: '/historical/pharmacy',
    },

    ...overrides,
  };
}

//===============================================================

function mockListReads(t: TestContext, rows: AdminOrderRowSource[]) {
  const pipelines: PipelineStage[][] = [];
  const projections: string[] = [];
  const userQueries: Record<string, unknown>[] = [];

  const aggregate = t.mock.method(
    Order,
    'aggregate',

    async (pipeline: PipelineStage[]) => {
      pipelines.push(pipeline);

      if (pipeline.some((stage) => '$project' in stage)) return rows;

      if (
        pipeline.some(
          (stage) => '$group' in stage && stage.$group._id === '$status'
        )
      ) {
        return [
          { _id: 'new', count: 1, amount: 150 },
          { _id: 'in_progress', count: 1, amount: 200 },
          { _id: 'successful', count: 21, amount: 550 },
          { _id: 'rejected', count: 1, amount: 100 },
        ];
      }

      return [{ _id: '2026-12-12' }, { _id: '2026-12-16' }];
    }
  );

  const userFind = t.mock.method(
    User,
    'find',
    (match: Record<string, unknown>) => {
      userQueries.push(match);

      return mockFindResult(
        match.role === USER_ROLES.CLIENT
          ? [
              {
                _id: oid(CLIENT),
                name: 'Current client',
                pictureUrl: '/current/client',
                email: 'PRIVATE-EMAIL',
                phone: 'PRIVATE-PHONE',
              },
            ]
          : [
              {
                _id: oid(OWNER),
                name: 'Verified owner',
                pictureUrl: '/current/owner',
                email: 'PRIVATE-OWNER-EMAIL',
              },
            ],
        projections
      );
    }
  );

  const pharmacyFind = t.mock.method(Pharmacy, 'find', () =>
    mockFindResult(
      [
        {
          _id: oid(PHARMACY),
          ownerId: oid(OWNER),
          name: 'Current pharmacy',
          imageUrl: '/current/pharmacy',
          bankDetails: 'PRIVATE-BANK',
        },
      ],
      projections
    )
  );

  return {
    pipelines,
    projections,
    userQueries,
    aggregate,
    userFind,
    pharmacyFind,
  };
}

//===============================================================

test('list service returns status-independent statistics and calendar, clamps pages and batches minimal relations', async (t) => {
  fixture(t);

  const privateFields = {
    managerComment: 'PRIVATE-MANAGER',
    managerComments: ['PRIVATE-MANAGER'],
    statusHistory: ['PRIVATE-HISTORY'],
    delivery: { details: { recipientPhone: 'PRIVATE-RECIPIENT' } },

    pharmacySnapshot: {
      name: 'Historical pharmacy',
      imageUrl: '/historical/pharmacy',
      bankDetails: 'PRIVATE-SNAPSHOT-BANK',
    },
  };

  const historical = Object.assign(sourceRow(), privateFields);

  const orphan = sourceRow({
    _id: oid(OTHER),
    pharmacyId: oid(OTHER),
    userId: oid(OTHER),
    clientSnapshot: { name: 'Walk-in old name', isDefaultPharmacyClient: true },

    pharmacySnapshot: {
      name: 'Deleted pharmacy',
      imageUrl: '/deleted/pharmacy',
    },
  });

  const { pipelines, projections, userQueries, userFind, pharmacyFind } =
    mockListReads(t, [historical, orphan]);

  const result = await listAdminOrdersService(ordersOnly, {
    scope: 'global',
    status: 'successful',
    page: '9999',
    perPage: '20',
  });

  assert.equal(result.total, 21);
  assert.equal(result.totalPages, 2);
  assert.equal(result.page, 2);

  assert.deepEqual(result.statistics, {
    new: { count: 1, amount: 150 },
    in_progress: { count: 1, amount: 200 },
    successful: { count: 21, amount: 550 },
    rejected: { count: 1, amount: 100 },
  });

  assert.deepEqual(result.availableOrderDates, ['2026-12-12', '2026-12-16']);
  assert.equal(result.earliestCreatedAt, '2026-12-12');
  assert.deepEqual(pipelines[0][0], { $match: {} });
  assert.deepEqual(pipelines[1][0], { $match: {} });

  assert.deepEqual(pipelines[2].slice(0, 4), [
    { $match: { status: 'successful' } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $skip: 20 },
    { $limit: 20 },
  ]);

  assert.deepEqual(result.items[0].owner, {
    id: OWNER,
    name: 'Verified owner',
    photoUrl: '/current/owner',
    exists: true,
    canOpen: false,
  });

  assert.deepEqual(result.items[0].client, {
    id: CLIENT,
    name: 'Historical client',
    photoUrl: '/historical/client',
    exists: true,
    canOpen: false,
  });

  assert.equal(result.items[0].pharmacy.name, 'Historical pharmacy');
  assert.equal(result.items[0].pharmacy.photoUrl, '/historical/pharmacy');
  assert.equal(result.items[0].pharmacy.canOpen, false);
  assert.equal(result.items[0].clientComment, 'Client comment');
  assert.equal(result.items[1].owner, null);

  assert.deepEqual(result.items[1].client, {
    id: OTHER,
    name: 'Walk-in client',
    photoUrl: '/deleted/pharmacy',
    exists: false,
    canOpen: false,
  });

  assert.deepEqual(result.items[1].pharmacy, {
    id: OTHER,
    name: 'Deleted pharmacy',
    photoUrl: '/deleted/pharmacy',
    exists: false,
    canOpen: false,
  });

  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE-|managerComment|bankDetails|statusHistory|recipientPhone/
  );

  assert.equal(userFind.mock.callCount(), 2);
  assert.equal(pharmacyFind.mock.callCount(), 1);

  assert.deepEqual(
    userQueries.map((query) => query.role),
    [USER_ROLES.CLIENT, USER_ROLES.PHARMACY]
  );

  assert.deepEqual(
    projections.sort(),
    [
      '_id name pictureUrl',
      '_id name pictureUrl isDefaultPharmacyClient',
      '_id ownerId name imageUrl',
    ].sort()
  );

  const unfiltered = await listAdminOrdersService(full, {
    scope: 'global',
    page: '1',
  });

  assert.equal(unfiltered.total, 24);
  assert.deepEqual(unfiltered.statistics, result.statistics);
  assert.equal(unfiltered.items[0].owner?.canOpen, true);
  assert.equal(unfiltered.items[0].owner?.photoUrl, '/current/owner');
  assert.equal(unfiltered.items[0].client.canOpen, true);
  assert.equal(unfiltered.items[0].pharmacy.canOpen, true);
  assert.equal(unfiltered.items[1].pharmacy.canOpen, false);
});

//===============================================================

test('product list keeps stored order totals and independent matched-product quantity, amount and mixed prices', async (t) => {
  fixture(t);

  const row = sourceRow({
    productSelection: {
      productId: oid(PRODUCT),
      quantity: 4,
      amount: 100,
      unitPrice: null,
      multipleUnitPrices: true,
    },
  });

  const { pipelines, projections } = mockListReads(t, [row]);

  const result = await listAdminOrdersService(full, {
    scope: 'product',
    scopeId: PRODUCT,
    status: 'successful',
  });

  assert.equal(result.items[0].totalPrice, 150);
  assert.equal(result.items[0].totalItems, 7);
  assert.equal(result.items[0].clientComment, undefined);
  assert.equal(result.items[0].owner?.photoUrl, '/current/owner');
  assert.ok(projections.includes('_id name pictureUrl'));

  assert.deepEqual(result.items[0].productSelection, {
    productId: PRODUCT,
    quantity: 4,
    amount: 100,
    unitPrice: null,
    multipleUnitPrices: true,
  });

  assert.deepEqual(pipelines[0][0], {
    $match: { 'items.productId': oid(PRODUCT) },
  });

  assert.deepEqual(pipelines[2][0], {
    $match: { 'items.productId': oid(PRODUCT), status: 'successful' },
  });

  assert.match(JSON.stringify(pipelines[0]), /\$\$item\.totalPrice/);
});

//===============================================================

test('empty or failed reads and denied scopes do not turn into unrestricted success', async (t) => {
  fixture(t);

  const aggregate = t.mock.method(Order, 'aggregate', async () => []);

  const userFind = t.mock.method(User, 'find', () => {
    throw new Error('unexpected reference query');
  });

  await assert.rejects(listAdminOrdersService(null, { scope: 'global' }), {
    status: 403,
  });

  await assert.rejects(
    listAdminOrdersService(ordersOnly, { scope: 'product', scopeId: PRODUCT }),
    { status: 403 }
  );

  await assert.rejects(
    listAdminOrdersService(full, { scope: 'owner', scopeId: OTHER }),
    { status: 404 }
  );

  await assert.rejects(
    listAdminOrdersService(full, {
      scope: 'global',
      ownerId: OWNER,
      pharmacyId: OTHER,
    }),

    { status: 403 }
  );

  await assert.rejects(
    listAdminOrdersService(full, {
      scope: 'client',
      scopeId: CLIENT,
      clientId: CLIENT,
    }),

    { status: 400 }
  );

  assert.equal(aggregate.mock.callCount(), 0);

  const empty = await listAdminOrdersService(ordersOnly, {
    scope: 'global',
    page: '9',
    status: 'rejected',
  });

  assert.deepEqual(empty, {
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
  });

  assert.equal(aggregate.mock.callCount(), 2);
  assert.equal(userFind.mock.callCount(), 0);

  aggregate.mock.mockImplementation(async () => {
    throw new Error('database unavailable');
  });

  await assert.rejects(
    listAdminOrdersService(ordersOnly, { scope: 'global' }),
    /database unavailable/
  );
});

//===============================================================

test('admin registry exposes only authenticated, permissioned validated GET; controller uses no-store', async () => {
  const routeSource = await readFile(
    path.resolve(process.cwd(), 'src/routes/admin/admin.routes.ts'),
    'utf8'
  );

  const controllerSource = await readFile(
    path.resolve(
      process.cwd(),
      'src/controllers/admin/admin-order-read.controller.ts'
    ),
    'utf8'
  );

  const auth = routeSource.indexOf('adminRoutes.use(');
  const route = routeSource.indexOf("'/orders'");

  assert.ok(auth >= 0 && route > auth);

  assert.match(
    routeSource.slice(auth, route),
    /authenticate,\s*authorizeRoles\(USER_ROLES\.ADMIN\),\s*resolveAdminAuthorization/
  );

  assert.match(
    routeSource,
    /adminRoutes\.get\(\s*'\/orders',\s*requireAdminPermission\(ADMIN_PERMISSIONS\.orders\.view\),\s*validate\(\{ query: adminOrderListQuerySchema \}\),\s*ctrlWrapper\(listAdminOrders\)/
  );

  assert.doesNotMatch(
    routeSource,
    /adminRoutes\.(?:post|put|patch|delete|all)\(\s*['"]\/orders(?:['"]|\/)/
  );

  assert.match(
    controllerSource,
    /res\.setHeader\('Cache-Control', 'no-store'\)/
  );

  assert.match(
    controllerSource,
    /listAdminOrdersService\(\s*req\.adminAuthorization,\s*res\.locals\.validated\.query/
  );
});

//===============================================================
// Stage 17.4.2 — real scoped options and selected-identity restore.

test('option candidates are derived from Orders, deduplicated before DB pagination, and search never includes private manager data', () => {
  const match = { 'items.productId': oid(PRODUCT), userId: oid(CLIENT) };

  const owner = buildAdminOrderOptionCandidates(
    'owner',
    match,
    undefined,
    'Alice',
    false
  );

  assert.deepEqual(owner[0], { $match: match });

  assert.ok(
    owner.some(
      (stage) => '$group' in stage && stage.$group._id === '$pharmacyId'
    )
  );

  assert.ok(
    owner.some(
      (stage) => '$group' in stage && stage.$group._id === '$pharmacy.ownerId'
    )
  );

  assert.ok(
    owner.some((stage) => '$match' in stage && 'current._id' in stage.$match)
  );

  assert.match(JSON.stringify(owner), /"role":"pharmacy"/);

  const pharmacy = buildAdminOrderOptionCandidates(
    'pharmacy',
    match,
    OWNER,
    'Clinic',
    false
  );

  assert.deepEqual(pharmacy[0], { $match: match });

  assert.ok(
    pharmacy.some(
      (stage) => '$group' in stage && stage.$group._id === '$pharmacyId'
    )
  );

  assert.match(
    JSON.stringify(pharmacy),
    /"ownerId":"aaaaaaaaaaaaaaaaaaaaaaaa"/
  );

  assert.throws(
    () =>
      buildAdminOrderOptionCandidates(
        'pharmacy',
        {},
        undefined,
        undefined,
        false
      ),
    /Missing owner/
  );

  const client = buildAdminOrderOptionCandidates(
    'client',
    match,
    undefined,
    'Walk-in',
    false
  );

  assert.ok(
    client.some((stage) => '$group' in stage && stage.$group._id === '$userId')
  );

  assert.match(JSON.stringify(client), /Walk-in client/);
  assert.match(JSON.stringify(client), /"role":"client"/);
  assert.match(JSON.stringify(client), /snapshotPharmacyPhoto/);

  assert.doesNotMatch(
    JSON.stringify(client),
    /"current._id":\{"\$exists":true\}/
  ); // preserve deleted clients

  for (const pipeline of [owner, pharmacy, client]) {
    const serialized = JSON.stringify(pipeline);

    assert.doesNotMatch(
      serialized,
      /\$email|\$phone|\$address|\$location\.address|managerComment|bankDetails|delivery\.details|password/
    );

    assert.doesNotMatch(serialized, /\$unwind/);
    assert.match(serialized, /snapshotName|current\.name/);
  }

  const order = buildAdminOrderOptionCandidates(
    'order',
    match,
    undefined,
    'EP.*[',
    true
  );

  assert.deepEqual(order[0], { $match: match });

  assert.deepEqual(order[1], {
    $match: { $or: [{ orderNumber: /EP\.\*\[/i }, { comment: /EP\.\*\[/i }] },
  });

  assert.deepEqual(order[2], {
    $project: { _id: 1, label: '$orderNumber', createdAt: 1 },
  });

  assert.doesNotMatch(
    JSON.stringify(order),
    /managerComment|bankDetails|\$lookup/
  );

  const paged = buildAdminOrderOptionPage(client, 'client', 3, 25);

  assert.deepEqual(paged.slice(0, -1), client);

  assert.deepEqual(paged.at(-1), {
    $facet: {
      items: [
        { $sort: { label: 1, _id: 1 } },
        { $skip: 50 },
        { $limit: 25 },
        {
          $project: {
            _id: 0,
            id: { $toString: '$_id' },
            label: 1,
            photoUrl: 1,
          },
        },
      ],
      total: [{ $count: 'count' }],
    },
  });

  assert.deepEqual(
    (
      buildAdminOrderOptionPage(order, 'order', 1, 50).at(
        -1
      ) as PipelineStage.Facet
    ).$facet.items[0],
    { $sort: { createdAt: -1, _id: -1 } }
  );
});

//===============================================================

test('current profile search is permission-scoped, with only a boolean inside lookups and escaped ID/name search', () => {
  for (const kind of ['owner', 'pharmacy', 'client'] as const) {
    const ownerId = kind === 'pharmacy' ? OWNER : undefined;

    const restricted = buildAdminOrderOptionCandidates(
      kind,
      {},
      ownerId,
      'abc123',
      false
    );

    const allowed = buildAdminOrderOptionCandidates(
      kind,
      {},
      ownerId,
      'abc123',
      true
    );

    const withoutSearch = buildAdminOrderOptionCandidates(
      kind,
      {},
      ownerId,
      undefined,
      true
    );

    assert.doesNotMatch(
      JSON.stringify(restricted),
      /matchesProfile|\$email|\$phone|\$address/
    );

    assert.doesNotMatch(
      JSON.stringify(withoutSearch),
      /matchesProfile|\$email|\$phone|\$address/
    );

    assert.match(JSON.stringify(allowed), /matchesProfile/);
    assert.match(JSON.stringify(allowed), /\$email/);
    assert.match(JSON.stringify(allowed), /\$phone/);
    assert.match(JSON.stringify(allowed), /\$address|\$location\.address/);
    assert.match(JSON.stringify(restricted), /\$toString/);

    if (kind === 'pharmacy' || kind === 'client') {
      assert.match(JSON.stringify(restricted), /"matchesHistory":\{"\$max"/);

      assert.doesNotMatch(
        JSON.stringify(restricted),
        /Snapshot\.(email|phone|address)|delivery\.details/
      );

      assert.match(JSON.stringify(allowed), /Snapshot\.email/);
      assert.match(JSON.stringify(allowed), /Snapshot\.phone/);
      assert.doesNotMatch(JSON.stringify(withoutSearch), /matchesHistory/);
    }

    const lookup = allowed.find(
      (stage) => '$lookup' in stage && stage.$lookup.as === 'current'
    ) as PipelineStage.Lookup;

    const projection = lookup.$lookup.pipeline?.find(
      (stage) => '$project' in stage
    ) as PipelineStage.Project;

    assert.ok(projection.$project.matchesProfile);

    for (const field of [
      'email',
      'phone',
      'address',
      'location',
      'bankDetails',
      'password',
    ])
      assert.equal(projection.$project[field], undefined);
  }
});

//===============================================================

function mockOptionReads(
  t: TestContext,
  pageResults: unknown[] = [{ items: [], total: [] }],
  selectedResults: unknown[] = []
) {
  const pipelines: PipelineStage[][] = [];

  let pageIndex = 0;

  const aggregate = t.mock.method(
    Order,
    'aggregate',

    async (pipeline: PipelineStage[]) => {
      pipelines.push(pipeline);

      return pipeline.some((stage) => '$facet' in stage)
        ? [pageResults[Math.min(pageIndex++, pageResults.length - 1)]]
        : selectedResults;
    }
  );

  return { aggregate, pipelines };
}

//===============================================================

function mockOne<T>(value: T, projections?: string[]) {
  return {
    select: (fields: string) => {
      projections?.push(fields);
      return { lean: async () => value };
    },
  };
}

//===============================================================

test('real options service keeps fixed and upstream filters only, independent of list page, dates and own selection', async (t) => {
  fixture(t);

  const pharmacyQueries: Record<string, unknown>[] = [];

  t.mock.method(Pharmacy, 'find', (filter: Record<string, unknown>) => {
    pharmacyQueries.push(filter);

    return mockFindResult([{ _id: oid(PHARMACY) }]);
  });

  const { pipelines } = mockOptionReads(t);

  const common = {
    scope: 'product',
    scopeId: PRODUCT,
    ownerId: OWNER,
    pharmacyId: PHARMACY,
    clientId: CLIENT,
    orderId: ORDER,
    status: 'in_progress',
    dateFrom: '2026-12-12',
  };

  const product = { 'items.productId': oid(PRODUCT) };

  for (const [kind, expected] of [
    ['owner', product],
    ['pharmacy', { ...product, pharmacyId: { $in: [oid(PHARMACY)] } }],
    ['client', { ...product, pharmacyId: { $in: [oid(PHARMACY)] } }],
    [
      'order',
      { ...product, pharmacyId: { $in: [oid(PHARMACY)] }, userId: oid(CLIENT) },
    ],
  ] as const) {
    const result = await listAdminOrderOptionsService(full, {
      ...common,
      kind,
    });

    assert.deepEqual(result, {
      items: [],
      page: 1,
      perPage: 50,
      total: 0,
      totalPages: 0,
      selected: null,
    });

    assert.deepEqual(pipelines.at(-1)?.[0], { $match: expected });
  }

  assert.deepEqual(pharmacyQueries, [
    { ownerId: oid(OWNER) },
    { ownerId: oid(OWNER), _id: oid(PHARMACY) },
    { ownerId: oid(OWNER), _id: oid(PHARMACY) },
  ]);

  await listAdminOrderOptionsService(full, {
    scope: 'client',
    scopeId: CLIENT,
    kind: 'owner',
  });

  assert.deepEqual(pipelines.at(-1)?.[0], { $match: { userId: oid(CLIENT) } });

  await listAdminOrderOptionsService(full, {
    scope: 'pharmacy',
    scopeId: PHARMACY,
    kind: 'client',
  });

  assert.deepEqual(pipelines.at(-1)?.[0], {
    $match: { pharmacyId: oid(PHARMACY) },
  });
});

//===============================================================

test('options clamp pages in Mongo and restore a separate selected Order without search or directory fallback', async (t) => {
  fixture(t);

  const { aggregate, pipelines } = mockOptionReads(
    t,
    [
      { items: [], total: [{ count: 51 }] },
      {
        items: [
          {
            id: OTHER,
            label: 'EP-visible',
            photoUrl: 'x'.repeat(4097),
            email: 'PRIVATE',
          },
        ],
        total: [{ count: 51 }],
      },
    ],
    [{ id: ORDER, label: 'EP-selected', managerComment: 'PRIVATE' }]
  );

  const userLookup = t.mock.method(User, 'findOne', () => {
    throw new Error('unexpected directory lookup');
  });

  const result = await listAdminOrderOptionsService(full, {
    scope: 'client',
    scopeId: CLIENT,
    kind: 'order',
    search: 'not-selected',
    selectedId: ORDER,
    page: '99',
    perPage: '50',
  });

  assert.deepEqual(result, {
    items: [{ id: OTHER, label: 'EP-visible' }],
    page: 2,
    perPage: 50,
    total: 51,
    totalPages: 2,
    selected: { id: ORDER, label: 'EP-selected' },
  });

  assert.equal(aggregate.mock.callCount(), 3);
  assert.equal(userLookup.mock.callCount(), 0);

  const facet = (pipelines[1].at(-1) as PipelineStage.Facet).$facet;

  assert.deepEqual(facet.items[1], { $skip: 50 });

  assert.deepEqual(pipelines[2][0], {
    $match: { $and: [{ userId: oid(CLIENT) }, { _id: oid(ORDER) }] },
  });

  assert.deepEqual(pipelines[2].slice(-2), [
    { $limit: 1 },
    { $project: { _id: 0, id: { $toString: '$_id' }, label: 1, photoUrl: 1 } },
  ]);

  assert.doesNotMatch(JSON.stringify(pipelines[2]), /"comment"|"\$or"/);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|managerComment|email/);
});

//===============================================================

test('selected owner lookup is narrowed to actual owner pharmacies and cannot restore an unrelated product owner', async (t) => {
  fixture(t);

  const find = t.mock.method(Pharmacy, 'find', () =>
    mockFindResult([{ _id: oid(PHARMACY) }])
  );

  const { pipelines } = mockOptionReads(t);

  const userFind = t.mock.method(User, 'findOne', () => {
    throw new Error('unexpected directory lookup');
  });

  const selected = await listAdminOrderOptionsService(full, {
    scope: 'product',
    scopeId: PRODUCT,
    kind: 'owner',
    selectedId: OWNER,
    search: 'other',
  });

  assert.equal(selected.selected, null);
  assert.equal(find.mock.callCount(), 1);

  assert.deepEqual(pipelines[1][0], {
    $match: {
      'items.productId': oid(PRODUCT),
      pharmacyId: { $in: [oid(PHARMACY)] },
    },
  });

  assert.ok(
    pipelines[1].some(
      (stage) => '$match' in stage && String(stage.$match._id) === OWNER
    )
  );

  assert.equal(userFind.mock.callCount(), 0);
});

//===============================================================

test('no-Order restore requires entity.view and an exact proven scope; Walk-in membership is explicit', async (t) => {
  fixture(t);

  t.mock.method(Pharmacy, 'find', () =>
    mockFindResult([{ _id: oid(PHARMACY) }])
  );

  const { pipelines } = mockOptionReads(t);
  const accountQueries: Record<string, unknown>[] = [];
  const pharmacyQueries: Record<string, unknown>[] = [];
  const projections: string[] = [];

  const user = t.mock.method(
    User,
    'findOne',
    (query: Record<string, unknown>) => {
      accountQueries.push(query);

      if (query.role === USER_ROLES.PHARMACY)
        return mockOne({ _id: oid(OWNER), name: 'Owner' }, projections);

      if (query.isDefaultPharmacyClient)
        return mockOne(
          {
            _id: oid(CLIENT),
            isDefaultPharmacyClient: true,
            defaultClientPharmacyId: oid(PHARMACY),
          },

          projections
        );

      return mockOne(
        { _id: oid(CLIENT), name: 'Client without Orders', email: 'PRIVATE' },
        projections
      );
    }
  );

  const pharmacy = t.mock.method(
    Pharmacy,
    'findOne',

    (query: Record<string, unknown>) => {
      pharmacyQueries.push(query);

      return mockOne({ _id: oid(PHARMACY), name: 'Pharmacy' }, projections);
    }
  );

  const restricted = await listAdminOrderOptionsService(ordersOnly, {
    scope: 'global',
    kind: 'client',
    selectedId: CLIENT,
  });

  assert.equal(restricted.selected, null);
  assert.equal(user.mock.callCount(), 0);

  const restored = await listAdminOrderOptionsService(full, {
    scope: 'global',
    kind: 'client',
    selectedId: CLIENT,
  });

  assert.deepEqual(restored.selected, {
    id: CLIENT,
    label: 'Client without Orders',
  });

  assert.deepEqual(restored.items, []);
  assert.equal(restored.total, 0);

  assert.deepEqual(accountQueries[0], {
    _id: oid(CLIENT),
    role: USER_ROLES.CLIENT,
  });

  assert.doesNotMatch(JSON.stringify(restored), /PRIVATE/);

  const owner = await listAdminOrderOptionsService(full, {
    scope: 'global',
    kind: 'owner',
    selectedId: OWNER,
  });

  assert.deepEqual(owner.selected, { id: OWNER, label: 'Owner' });

  assert.deepEqual(accountQueries[1], {
    _id: oid(OWNER),
    role: USER_ROLES.PHARMACY,
  });

  const pharmacyOption = await listAdminOrderOptionsService(full, {
    scope: 'owner',
    scopeId: OWNER,
    kind: 'pharmacy',
    selectedId: PHARMACY,
  });

  assert.deepEqual(pharmacyOption.selected, {
    id: PHARMACY,
    label: 'Pharmacy',
  });

  assert.deepEqual(pharmacyQueries[0], {
    $and: [
      { _id: oid(PHARMACY), ownerId: oid(OWNER) },
      { _id: { $in: [oid(PHARMACY)] } },
    ],
  });

  const walkIn = await listAdminOrderOptionsService(full, {
    scope: 'pharmacy',
    scopeId: PHARMACY,
    kind: 'client',
    selectedId: CLIENT,
  });

  assert.deepEqual(walkIn.selected, {
    id: CLIENT,
    label: 'Walk-in client (Pharmacy)',
  });

  assert.deepEqual(accountQueries[2], {
    _id: oid(CLIENT),
    role: USER_ROLES.CLIENT,
    isDefaultPharmacyClient: true,
    defaultClientPharmacyId: oid(PHARMACY),
  });

  assert.deepEqual(pharmacyQueries[1], {
    $and: [{ _id: oid(PHARMACY) }, { _id: oid(PHARMACY) }],
  });

  const before = [user.mock.callCount(), pharmacy.mock.callCount()];

  for (const query of [
    { scope: 'product', scopeId: PRODUCT, kind: 'client', selectedId: CLIENT },
    {
      scope: 'product',
      scopeId: PRODUCT,
      kind: 'pharmacy',
      ownerId: OWNER,
      selectedId: PHARMACY,
    },
    { scope: 'client', scopeId: CLIENT, kind: 'owner', selectedId: OWNER },
  ]) {
    assert.equal(
      (await listAdminOrderOptionsService(full, query)).selected,
      null
    );
  }

  assert.deepEqual([user.mock.callCount(), pharmacy.mock.callCount()], before);
  assert.ok(pipelines.length > 0);

  assert.ok(
    projections.every(
      (fields) => !/email|phone|address|bankDetails|password/.test(fields)
    )
  );
});

//===============================================================

test('options service denies invalid/unauthorized scopes before aggregation, propagates database errors, and registers only permissioned GET', async (t) => {
  fixture(t);

  const { aggregate } = mockOptionReads(t);

  await assert.rejects(
    listAdminOrderOptionsService(null, { scope: 'global', kind: 'order' }),
    { status: 403 }
  );

  await assert.rejects(
    listAdminOrderOptionsService(ordersOnly, {
      scope: 'product',
      scopeId: PRODUCT,
      kind: 'client',
    }),

    { status: 403 }
  );

  await assert.rejects(
    listAdminOrderOptionsService(full, { scope: 'global', kind: 'pharmacy' }),
    { status: 400 }
  );

  await assert.rejects(
    listAdminOrderOptionsService(full, {
      scope: 'global',
      kind: 'client',
      ownerId: OWNER,
      pharmacyId: OTHER,
    }),

    { status: 403 }
  );

  await assert.rejects(
    listAdminOrderOptionsService(full, {
      scope: 'owner',
      scopeId: OTHER,
      kind: 'order',
    }),

    { status: 404 }
  );

  assert.equal(aggregate.mock.callCount(), 0);

  aggregate.mock.mockImplementation(async () => {
    throw new Error('database unavailable');
  });

  await assert.rejects(
    listAdminOrderOptionsService(full, { scope: 'global', kind: 'order' }),
    /database unavailable/
  );

  const routeSource = await readFile(
    path.resolve(process.cwd(), 'src/routes/admin/admin.routes.ts'),
    'utf8'
  );

  const controllerSource = await readFile(
    path.resolve(
      process.cwd(),
      'src/controllers/admin/admin-order-read.controller.ts'
    ),
    'utf8'
  );

  assert.ok(
    routeSource.indexOf("'/orders/options'") >
      routeSource.indexOf('resolveAdminAuthorization\n)')
  );

  assert.match(
    routeSource,
    /adminRoutes\.get\(\s*'\/orders\/options',\s*requireAdminPermission\(ADMIN_PERMISSIONS\.orders\.view\),\s*validate\(\{ query: adminOrderOptionsQuerySchema \}\),\s*ctrlWrapper\(listAdminOrderOptions\)/
  );

  assert.doesNotMatch(
    routeSource,
    /adminRoutes\.(?:post|put|patch|delete|all)\(\s*['"]\/orders\/options/
  );

  assert.match(
    controllerSource,
    /listAdminOrderOptions[\s\S]*?res\.setHeader\('Cache-Control', 'no-store'\)[\s\S]*?listAdminOrderOptionsService\(\s*req\.adminAuthorization,\s*res\.locals\.validated\.query/
  );
});

//===============================================================

test('admin detail validates permissions and exact ID before database reads, returns 404 for missing order', async (t) => {
  const query = t.mock.method(Order, 'findById', () => ({
    select: () => ({ lean: async () => null }),
  }));

  await assert.rejects(
    getAdminOrderDetailService(admin([]), { orderId: ORDER }),
    { status: 403 }
  );

  await assert.rejects(getAdminOrderDetailService(null, { orderId: ORDER }), {
    status: 403,
  });

  await assert.rejects(
    getAdminOrderDetailService(ordersOnly, { orderId: 'bad' }),
    { status: 400 }
  );

  await assert.rejects(
    getAdminOrderDetailService(ordersOnly, {
      orderId: ORDER,
      pharmacyId: PHARMACY,
    }),

    { status: 400 }
  );

  assert.equal(query.mock.callCount(), 0);

  await assert.rejects(
    getAdminOrderDetailService(ordersOnly, { orderId: ORDER }),
    { status: 404 }
  );

  assert.equal(query.mock.callCount(), 1);

  const routes = await readFile(
    path.resolve(process.cwd(), 'src/routes/admin/admin.routes.ts'),
    'utf8'
  );

  const controller = await readFile(
    path.resolve(
      process.cwd(),
      'src/controllers/admin/admin-order-read.controller.ts'
    ),
    'utf8'
  );

  assert.ok(
    routes.indexOf("'/orders/options'") < routes.indexOf("'/orders/:orderId'")
  );

  assert.match(
    routes,
    /adminRoutes\.get\(\s*'\/orders\/:orderId',\s*requireAdminPermission\(ADMIN_PERMISSIONS\.orders\.view\),\s*validate\(\{ params: adminOrderParamsSchema, query: emptyQuerySchema \}\),\s*ctrlWrapper\(getAdminOrderDetail\)/
  );

  assert.doesNotMatch(
    routes,
    /adminRoutes\.(?:post|put|patch|delete|all)\(\s*['"]\/orders\/:orderId/
  );

  assert.match(
    controller,
    /export async function getAdminOrderDetail[\s\S]*?res\.setHeader\('Cache-Control', 'no-store'\)[\s\S]*?getAdminOrderDetailService\(\s*req\.adminAuthorization,\s*res\.locals\.validated\.params/
  );
});

//===============================================================

test('admin detail preserves historical product lines and safe related links, omits private and live fields', async (t) => {
  const { projections } = mockListReads(t, []);

  const snapshot = {
    name: 'Old product',
    article: 'OLD-ARTICLE',
    categoryNameSnapshot: 'Historical category',
    categorySlugSnapshot: 'historical-category',
    categoryIconSnapshot: 'tablet',
    imageUrl: '/historical/product.png',
    rating: 4.2,
    reviewsCount: 9,
    private: 'PRIVATE-PRODUCT',
  };

  const item = {
    productId: oid(PRODUCT),
    productOfferId: oid(OTHER),
    productSnapshot: snapshot,
    quantity: 2,
    unitPrice: 50,
    totalPrice: 100,
    stock: 800,
    currentPrice: 900,
  };

  const stored = {
    ...sourceRow({ status: 'rejected', rejectedByType: 'manager' }),

    delivery: {
      method: 'postal_delivery',
      details: { recipientPhone: 'PRIVATE-RECIPIENT' },
    },

    comment: 'Historical client comment',
    rejectionReason: 'No stock',
    rejectionReasonCode: 'other',
    rejectedAt: new Date('2026-12-13T08:00:00Z'),
    managerComments: ['PRIVATE-MANAGER'],
    statusHistory: ['PRIVATE-HISTORY'],

    pharmacySnapshot: {
      name: 'Historical pharmacy',
      bankDetails: 'PRIVATE-BANK',
    },

    clientSnapshot: { name: 'Historical client', email: 'PRIVATE-EMAIL' },

    items: [
      item,
      {
        ...item,

        productSnapshot: {
          ...snapshot,
          rating: undefined,
          reviewsCount: undefined,
        },

        quantity: 1,
        unitPrice: 25,
        totalPrice: 25,
      },
      {
        ...item,
        productId: oid(OTHER),
        productSnapshot: { name: 'Deleted product', article: 'DELETED' },
        quantity: 1,
        unitPrice: 25,
        totalPrice: 25,
      },
    ],
  };

  const orderFind = t.mock.method(Order, 'findById', (id: Types.ObjectId) => {
    assert.equal(String(id), ORDER);

    return {
      select: (fields: string) => {
        projections.push(fields);

        return { lean: async () => stored };
      },
    };
  });

  const productFind = t.mock.method(Product, 'find', () =>
    mockFindResult(
      [
        {
          _id: oid(PRODUCT),
          name: 'Current product',
          status: 'blocked',
          rating: 4.9,
          reviewsCount: 20,
          price: 999,
        },
      ],
      projections
    )
  );

  const minimal = await getAdminOrderDetailService(ordersOnly, {
    orderId: ORDER.toUpperCase(),
  });

  assert.equal(String(orderFind.mock.calls[0].arguments[0]), ORDER);
  assert.equal(productFind.mock.callCount(), 1);
  assert.equal(minimal.client.name, 'Historical client');
  assert.equal(minimal.client.canOpen, false);
  assert.equal(minimal.pharmacy.canOpen, false);
  assert.equal(minimal.owner?.canOpen, false);
  assert.equal(minimal.clientComment, 'Historical client comment');
  assert.equal(minimal.rejectionReason, 'No stock');
  assert.equal(minimal.rejectedAt, '2026-12-13T08:00:00.000Z');

  assert.deepEqual(minimal.items[0], {
    id: `${ORDER}-line-1`,
    productId: PRODUCT,
    name: 'Old product',
    article: 'OLD-ARTICLE',
    imageUrl: '/historical/product.png',
    rating: 4.2,
    reviewsCount: 9,

    category: {
      name: 'Historical category',
      slug: 'historical-category',
      icon: 'tablet',
    },

    quantity: 2,
    unitPrice: 50,
    totalPrice: 100,
    exists: true,
    canOpen: false,
  });

  assert.equal(minimal.items[1].unitPrice, 25);
  assert.equal(minimal.items[1].rating, 4.9);
  assert.equal(minimal.items[1].reviewsCount, 20);
  assert.equal(minimal.items[2].exists, false);
  assert.equal(minimal.items[2].rating, undefined);
  assert.equal(minimal.items[2].reviewsCount, undefined);
  assert.equal(minimal.items[2].category, undefined);
  assert.equal(new Set(minimal.items.map((line) => line.id)).size, 3);

  assert.doesNotMatch(
    JSON.stringify(minimal),
    /PRIVATE-|productOfferId|currentPrice|stock":800|managerComments|statusHistory|bankDetails|recipientPhone/
  );

  assert.doesNotMatch(
    projections.join(' '),
    /managerComment|statusHistory|bankDetails|delivery\.details|clientSnapshot\.email|items\.productOfferId|currentPrice/
  );

  const detail = await getAdminOrderDetailService(full, { orderId: ORDER });

  assert.equal(detail.owner?.canOpen, true);
  assert.equal(detail.pharmacy.canOpen, true);
  assert.equal(detail.client.canOpen, true);
  assert.equal(detail.items[0].canOpen, true);
  assert.equal(detail.items[2].canOpen, false);

  for (const status of ['new', 'in_progress', 'successful'] as const) {
    stored.status = status;

    const result = await getAdminOrderDetailService(full, { orderId: ORDER });

    assert.equal(result.status, status);
    assert.equal(result.rejectionReason, undefined);
    assert.equal(result.rejectedAt, undefined);
  }
});

//===============================================================

test('Admin method resources reject access and invalid IDs before DB reads; missing order is 404', async (t) => {
  const read = t.mock.method(Order, 'findById', () => ({
    select: () => ({ lean: async () => null }),
  }));

  for (const service of [
    getAdminOrderDeliveryService,
    getAdminOrderPaymentService,
  ]) {
    await assert.rejects(service(null, { orderId: ORDER }), { status: 403 });

    await assert.rejects(service(admin([]), { orderId: ORDER }), {
      status: 403,
    });

    await assert.rejects(service(ordersOnly, { orderId: 'bad' }), {
      status: 400,
    });

    await assert.rejects(
      service(ordersOnly, { orderId: ORDER, ownerId: OWNER }),
      { status: 400 }
    );
  }

  assert.equal(read.mock.callCount(), 0);

  for (const service of [
    getAdminOrderDeliveryService,
    getAdminOrderPaymentService,
  ])
    await assert.rejects(service(ordersOnly, { orderId: ORDER }), {
      status: 404,
    });

  assert.equal(read.mock.callCount(), 2);
});

//===============================================================

test('Admin delivery exposes recorded recipient or pickup business snapshot only', async (t) => {
  let delivery: unknown = {
    method: 'postal_delivery',

    details: {
      recipientName: 'Saved recipient',
      recipientPhone: 'Saved phone',
      address: 'Saved address',
      private: 'SECRET',
    },
  };

  const projections: string[] = [];

  t.mock.method(Order, 'findById', () => ({
    select: (projection: string) => {
      projections.push(projection);

      return {
        lean: async () => ({
          delivery,
          clientSnapshot: { address: 'CURRENT PROFILE' },

          pharmacySnapshot: {
            phone: 'Pickup phone',
            email: 'pickup@example.com',
            workingHours: 'Saved hours',

            location: {
              address: 'Saved pickup',
              settlement: 'Odesa',
              region: 'Odesa region',
            },

            bankDetails: { iban: 'SECRET' },
          },
        }),
      };
    },
  }));

  const postal = await getAdminOrderDeliveryService(ordersOnly, {
    orderId: ORDER,
  });

  assert.deepEqual(postal, {
    id: ORDER,
    method: 'postal_delivery',

    recipient: {
      name: 'Saved recipient',
      phone: 'Saved phone',
      address: 'Saved address',
    },
  });

  delivery = { method: 'pickup', details: { recipientName: 'SECRET' } };

  assert.deepEqual(
    await getAdminOrderDeliveryService(ordersOnly, { orderId: ORDER }),
    {
      id: ORDER,
      method: 'pickup',

      pickup: {
        phone: 'Pickup phone',
        email: 'pickup@example.com',
        workingHours: 'Saved hours',
        address: 'Saved pickup, Odesa, Odesa region',
      },
    }
  );

  delivery = { method: 'postal_delivery' };

  const legacy = await getAdminOrderDeliveryService(full, { orderId: ORDER });

  assert.deepEqual(JSON.parse(JSON.stringify(legacy)), {
    id: ORDER,
    method: 'postal_delivery',
    recipient: {},
  });

  assert.ok(
    projections.every(
      (projection) =>
        !/clientSnapshot|bankDetails|managerComment|items|\.geo/.test(
          projection
        )
    )
  );
});

//===============================================================

test('Admin payment separates cash, restricted, unavailable and available historical bank snapshots', async (t) => {
  let paymentMethod = 'bank_transfer';

  let bankDetails: unknown = {
    iban: 'SAVED-IBAN',
    recipientName: 'Saved pharmacy',
    receiptEmail: 'receipt@example.com',
    ignored: 'SECRET',
    taxId: '',
  };

  const projections: string[] = [];

  t.mock.method(Order, 'findById', () => ({
    select: (projection: string) => {
      projections.push(projection);

      return {
        lean: async () => ({
          paymentMethod,
          pharmacySnapshot: { bankDetails },
          private: 'SECRET',
        }),
      };
    },
  }));

  const restricted = {
    id: ORDER,
    method: 'bank_transfer',
    bankDetailsState: 'restricted',
  };

  assert.deepEqual(
    await getAdminOrderPaymentService(ordersOnly, { orderId: ORDER }),
    restricted
  );

  assert.equal(projections[0], 'paymentMethod');

  assert.deepEqual(
    await getAdminOrderPaymentService(full, { orderId: ORDER }),
    {
      id: ORDER,
      method: 'bank_transfer',
      bankDetailsState: 'available',

      bankDetails: {
        iban: 'SAVED-IBAN',
        recipientName: 'Saved pharmacy',
        receiptEmail: 'receipt@example.com',
      },
    }
  );

  assert.ok(projections[1]?.includes('pharmacySnapshot.bankDetails.iban'));
  assert.doesNotMatch(projections[1]!, /clientSnapshot|managerComment|items/);
  bankDetails = undefined;

  assert.deepEqual(
    await getAdminOrderPaymentService(ordersOnly, { orderId: ORDER }),
    restricted
  );

  assert.deepEqual(
    await getAdminOrderPaymentService(full, { orderId: ORDER }),
    { id: ORDER, method: 'bank_transfer', bankDetailsState: 'unavailable' }
  );

  paymentMethod = 'cash';
  bankDetails = { iban: 'SECRET' };

  for (const actor of [ordersOnly, full])
    assert.deepEqual(
      await getAdminOrderPaymentService(actor, { orderId: ORDER }),
      { id: ORDER, method: 'cash', bankDetailsState: 'not_applicable' }
    );
});
