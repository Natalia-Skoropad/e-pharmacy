import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import {
  ADMIN_ACCESS_STATUSES,
  ADMIN_ACCESS_ERROR_CODES,
} from '../../../constants/admin/access/admin-access';

import { ADMIN_PERMISSIONS } from '../../../constants/admin/access/admin-permissions';
import { USER_ROLES } from '../../../constants/auth/auth';

import { User } from '../../../models/accounts/user.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { Product } from '../../../models/catalog/product.model';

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
