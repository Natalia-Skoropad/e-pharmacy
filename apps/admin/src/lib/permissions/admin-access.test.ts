import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ADMIN_ACCESS_ERROR_CODES,
  parseAdminAccessResponse,
} from './admin-access';

import { ADMIN_PERMISSIONS } from './admin-permissions';
import { canAdmin } from './can-admin';

//===================================================================

test('admin access parser accepts known permissions and normalizes duplicates', () => {
  const parsed = parseAdminAccessResponse({
    access: {
      status: 'active',
      isPlatformOwner: false,

      permissions: [
        ADMIN_PERMISSIONS.products.view,
        ADMIN_PERMISSIONS.orders.view,
        ADMIN_PERMISSIONS.products.view,
      ],
    },
  });

  assert.deepEqual(parsed.access.permissions, [
    ADMIN_PERMISSIONS.orders.view,
    ADMIN_PERMISSIONS.products.view,
  ]);
});

//===================================================================

test('admin access parser fails closed for malformed and unknown permissions', () => {
  assert.throws(() => parseAdminAccessResponse(null), /invalid admin access/i);

  assert.throws(
    () =>
      parseAdminAccessResponse({
        access: {
          status: 'active',
          isPlatformOwner: false,
          permissions: ['products.destroyEverything'],
        },
      }),
    /unknown permission/i
  );

  assert.throws(
    () =>
      parseAdminAccessResponse({
        access: {
          status: 'revoked',
          isPlatformOwner: false,
          permissions: [],
        },
      }),
    /invalid admin access/i
  );
});

//===================================================================

test('frontend permission helper grants exact access and Platform Owner bypass only', () => {
  const employee = {
    status: 'active' as const,
    isPlatformOwner: false,
    permissions: [ADMIN_PERMISSIONS.products.view],
  };

  const owner = {
    status: 'active' as const,
    isPlatformOwner: true,
    permissions: [],
  };

  assert.equal(canAdmin(employee, ADMIN_PERMISSIONS.products.view), true);
  assert.equal(canAdmin(employee, ADMIN_PERMISSIONS.products.edit), false);
  assert.equal(canAdmin(owner, ADMIN_PERMISSIONS.products.delete), true);
  assert.equal(canAdmin(owner, 'products.unknown'), false);
});

//===================================================================

test('authorization error codes stay stable for access state classification', () => {
  assert.equal(ADMIN_ACCESS_ERROR_CODES.ACCESS_REVOKED, 'ADMIN_ACCESS_REVOKED');

  assert.equal(
    ADMIN_ACCESS_ERROR_CODES.PERMISSION_DENIED,
    'ADMIN_PERMISSION_DENIED'
  );
});

//===================================================================

test('client edit is a recognized exact permission, never create or delete', () => {
  const parsed = parseAdminAccessResponse({
    access: {
      status: 'active',
      isPlatformOwner: false,
      permissions: ['clients.edit'],
    },
  });

  assert.equal(canAdmin(parsed.access, ADMIN_PERMISSIONS.clients.edit), true);
  assert.equal(canAdmin(parsed.access, ADMIN_PERMISSIONS.clients.view), false);

  for (const permission of ['clients.create', 'clients.delete']) {
    assert.throws(
      () =>
        parseAdminAccessResponse({
          access: {
            status: 'active',
            isPlatformOwner: false,
            permissions: [permission],
          },
        }),
      /unknown permission/i
    );
  }
});

//===================================================================

test('Settings accepts exact Clients grants without implying edit or audit access', () => {
  const { clients, audit, employees } = ADMIN_PERMISSIONS;

  const parsed = parseAdminAccessResponse({
    access: {
      status: 'active',
      isPlatformOwner: false,
      permissions: [employees.managePermissions, clients.view, clients.view],
    },
  });

  assert.deepEqual(parsed.access.permissions, [
    clients.view,
    employees.managePermissions,
  ]);

  assert.equal(canAdmin(parsed.access, clients.view), true);
  assert.equal(canAdmin(parsed.access, clients.edit), false);
  assert.equal(canAdmin(parsed.access, audit.view), false);

  const updated = parseAdminAccessResponse({
    access: {
      status: 'active',
      isPlatformOwner: false,
      permissions: [clients.view, clients.edit, audit.view],
    },
  });

  for (const permission of [clients.view, clients.edit, audit.view]) {
    assert.equal(canAdmin(updated.access, permission), true);
  }

  assert.equal(canAdmin(updated.access, employees.managePermissions), false);
});

//===================================================================

test('Orders grants are read-only even for Platform Owner and do not imply parent or audit access', () => {
  const { orders, pharmacyOwners, pharmacies, products, clients, audit } =
    ADMIN_PERMISSIONS;

  const employee = parseAdminAccessResponse({
    access: {
      status: 'active',
      isPlatformOwner: false,
      permissions: [orders.view],
    },
  }).access;

  const platformOwner = {
    status: 'active' as const,
    isPlatformOwner: true,
    permissions: [],
  };

  assert.deepEqual(orders, { view: 'orders.view' });
  assert.equal(canAdmin(employee, orders.view), true);
  assert.equal(canAdmin(platformOwner, orders.view), true);

  for (const permission of [
    pharmacyOwners.view,
    pharmacies.view,
    products.view,
    clients.view,
    audit.view,
  ]) {
    assert.equal(canAdmin(employee, permission), false);

    assert.equal(
      canAdmin({ ...employee, permissions: [permission] }, orders.view),
      false
    );
  }

  for (const permission of [
    'orders.create',
    'orders.edit',
    'orders.delete',
    'orders.cancel',
    'orders.changeStatus',
    'orders.manageProducts',
    'orders.comments',
  ]) {
    assert.equal(canAdmin(employee, permission), false);
    assert.equal(canAdmin(platformOwner, permission), false);

    assert.throws(
      () =>
        parseAdminAccessResponse({
          access: {
            status: 'active',
            isPlatformOwner: false,
            permissions: [permission],
          },
        }),
      /unknown permission/i
    );
  }
});
