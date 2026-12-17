import assert from 'node:assert/strict';
import test from 'node:test';

import { ADMIN_ACCESS_STATUSES } from '../../../constants/admin/access/admin-access';
import { ADMIN_PERMISSIONS } from '../../../constants/admin/access/admin-permissions';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';

import {
  assertAdminProductOperation,
  getAdminProductAccess,
} from '../catalog/admin-product-access';

import { getAdminClientAccess } from '../clients/admin-client-access';

import {
  assertCanManageAdminPermissions,
  assertCanRevokeAdminAccess,
} from './admin-access-policy';

import { hasAdminPermission } from './admin-permission-evaluator';

//===============================================================

function access(
  userId: string,
  permissions: AdminAuthorization['permissions'] = [],
  isPlatformOwner = false
): AdminAuthorization {
  return {
    userId,
    status: ADMIN_ACCESS_STATUSES.ACTIVE,
    isPlatformOwner,
    permissions,
  };
}

//===============================================================

function getErrorCode(callback: () => unknown): string | undefined {
  try {
    callback();
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

//===============================================================

test('regular admin access requires the exact permission while Platform Owner bypasses it', () => {
  const editor = access('editor', [ADMIN_PERMISSIONS.products.edit]);
  const owner = access('owner', [], true);

  assert.equal(
    hasAdminPermission(editor, ADMIN_PERMISSIONS.products.edit),
    true
  );

  assert.equal(
    hasAdminPermission(editor, ADMIN_PERMISSIONS.products.delete),
    false
  );

  assert.equal(
    hasAdminPermission(owner, ADMIN_PERMISSIONS.products.delete),
    true
  );

  assert.equal(hasAdminPermission(owner, 'products.unknown'), false);

  assert.equal(
    hasAdminPermission(null, ADMIN_PERMISSIONS.products.view),
    false
  );
});

//===============================================================

test('delegated permission managers can grant only their own permission subset', () => {
  const actor = access('actor', [
    ADMIN_PERMISSIONS.employees.managePermissions,
    ADMIN_PERMISSIONS.products.view,
  ]);

  const target = access('target');

  assert.deepEqual(
    assertCanManageAdminPermissions({
      actor,
      target,
      nextPermissions: [ADMIN_PERMISSIONS.products.view],
    }),

    [ADMIN_PERMISSIONS.products.view]
  );

  assert.equal(
    getErrorCode(() =>
      assertCanManageAdminPermissions({
        actor,
        target,
        nextPermissions: [ADMIN_PERMISSIONS.audit.view],
      })
    ),

    'ADMIN_PERMISSION_DELEGATION_DENIED'
  );
});

//===============================================================

test('self access and Platform Owner targets remain protected', () => {
  const manager = access('manager', [
    ADMIN_PERMISSIONS.employees.managePermissions,
    ADMIN_PERMISSIONS.employees.revokeAccess,
  ]);

  const owner = access('owner', [], true);

  assert.equal(
    getErrorCode(() =>
      assertCanManageAdminPermissions({
        actor: manager,
        target: manager,
        nextPermissions: [],
      })
    ),

    'ADMIN_SELF_ACCESS_CHANGE_NOT_ALLOWED'
  );

  assert.equal(
    getErrorCode(() =>
      assertCanManageAdminPermissions({
        actor: manager,
        target: owner,
        nextPermissions: [],
      })
    ),

    'ADMIN_OWNER_ACCESS_PROTECTED'
  );

  assert.equal(
    getErrorCode(() =>
      assertCanRevokeAdminAccess({ actor: manager, target: owner })
    ),

    'ADMIN_OWNER_ACCESS_PROTECTED'
  );
});

//===============================================================

test('Platform Owner can assign regular permissions without subset inheritance', () => {
  const owner = access('owner', [], true);
  const employee = access('employee');

  assert.deepEqual(
    assertCanManageAdminPermissions({
      actor: owner,
      target: employee,

      nextPermissions: [
        ADMIN_PERMISSIONS.audit.view,
        ADMIN_PERMISSIONS.positions.delete,
      ],
    }),

    [ADMIN_PERMISSIONS.audit.view, ADMIN_PERMISSIONS.positions.delete]
  );
});

//===============================================================

test('Admin Products uses exact combined rights and fails closed', () => {
  const { products, productRequests, pharmacies, audit } = ADMIN_PERMISSIONS;

  const denied = getAdminProductAccess(
    access('moderator', [productRequests.view, productRequests.moderate])
  );

  assert.ok(Object.values(denied).every((value) => !value));

  assert.ok(
    Object.values(getAdminProductAccess(null)).every((value) => !value)
  );

  assert.ok(
    Object.values(getAdminProductAccess(access('owner', [], true))).every(
      Boolean
    )
  );

  const editor = access('editor', [
    products.view,
    products.create,
    products.edit,
    products.delete,
  ]);

  const rights = getAdminProductAccess(editor);

  assert.equal(rights.canView, true);
  assert.equal(rights.canCreate, true);
  assert.equal(rights.canEdit, true);
  assert.equal(rights.canDelete, true);

  for (const operation of [
    'canCreateFromRequest',
    'canActivateFromRequest',
    'canDeleteFromRequest',
    'canViewPharmacies',
    'canViewActivity',
  ] as const) {
    assert.equal(rights[operation], false);

    assert.equal(
      getErrorCode(() => assertAdminProductOperation(editor, operation)),
      'ADMIN_PERMISSION_DENIED'
    );
  }

  const moderator = access('moderator', [
    products.view,
    products.create,
    productRequests.view,
    productRequests.moderate,
    pharmacies.view,
    audit.view,
  ]);

  const moderatedRights = getAdminProductAccess(moderator);

  assert.equal(moderatedRights.canCreateFromRequest, true);
  assert.equal(moderatedRights.canActivateFromRequest, false);
  assert.equal(moderatedRights.canDeleteFromRequest, false);
  assert.equal(moderatedRights.canViewPharmacies, true);
  assert.equal(moderatedRights.canViewActivity, true);
  assert.equal(moderatedRights.canViewOwners, false);
  assert.equal(moderatedRights.canViewClients, false);
  assert.equal(moderatedRights.canViewOrders, false);
  assert.equal(moderatedRights.canViewReviews, false);

  // Both product buyer endpoints compose these three operations. Removing
  // any one of the four required view permissions must deny the request.
  const buyerPermissions = [
    products.view,
    ADMIN_PERMISSIONS.clients.view,
    ADMIN_PERMISSIONS.pharmacyOwners.view,
    pharmacies.view,
  ];

  const buyerOperations = [
    'canViewClients',
    'canViewOwners',
    'canViewPharmacies',
  ] as const;

  const assertBuyerAccess = (authorization: AdminAuthorization | null) => {
    for (const operation of buyerOperations) {
      assertAdminProductOperation(authorization, operation);
    }
  };

  assert.doesNotThrow(() =>
    assertBuyerAccess(access('buyer-reader', buyerPermissions))
  );

  for (const missing of buyerPermissions) {
    assert.equal(
      getErrorCode(() =>
        assertBuyerAccess(
          access(
            'restricted-buyer-reader',
            buyerPermissions.filter((permission) => permission !== missing)
          )
        )
      ),
      'ADMIN_PERMISSION_DENIED'
    );
  }

  assert.equal(
    getErrorCode(() => assertBuyerAccess(null)),
    'ADMIN_PERMISSION_DENIED'
  );

  const withoutRequestView = access('no-request-view', [
    products.view,
    products.create,
    productRequests.moderate,
  ]);

  assert.equal(
    getAdminProductAccess(withoutRequestView).canCreateFromRequest,
    false
  );

  const linkedEditor = access('linked-editor', [
    products.view,
    products.edit,
    products.delete,
    productRequests.view,
    productRequests.moderate,
  ]);

  assert.doesNotThrow(() =>
    assertAdminProductOperation(linkedEditor, 'canActivateFromRequest')
  );

  assert.doesNotThrow(() =>
    assertAdminProductOperation(linkedEditor, 'canDeleteFromRequest')
  );

  assert.equal(getAdminProductAccess(linkedEditor).canCreateFromRequest, false);
});

//===============================================================

test('Admin Clients capabilities require view plus exact permissions without implicit grants', () => {
  const { clients, audit, pharmacyOwners, pharmacies, products } =
    ADMIN_PERMISSIONS;

  const viewer = getAdminClientAccess(access('viewer', [clients.view]));

  assert.deepEqual(viewer, {
    canView: true,
    canEdit: false,
    canViewActivity: false,
    canViewOwners: false,
    canViewPharmacies: false,
    canViewProducts: false,
  });

  const editOnly = getAdminClientAccess(
    access('edit-only', [clients.edit, audit.view])
  );

  assert.equal(editOnly.canView, false);
  assert.equal(editOnly.canEdit, false);
  assert.equal(editOnly.canViewActivity, false);

  const editor = getAdminClientAccess(
    access('editor', [
      clients.view,
      clients.edit,
      audit.view,
      pharmacyOwners.view,
    ])
  );

  assert.equal(editor.canEdit, true);
  assert.equal(editor.canViewActivity, true);
  assert.equal(editor.canViewOwners, true);
  assert.equal(editor.canViewPharmacies, false);
  assert.equal(editor.canViewProducts, false);

  const linked = getAdminClientAccess(
    access('linked', [clients.view, pharmacies.view, products.view])
  );

  assert.equal(linked.canViewPharmacies, true);
  assert.equal(linked.canViewProducts, true);
  assert.equal(linked.canEdit, false);

  assert.ok(
    Object.values(getAdminClientAccess(access('owner', [], true))).every(
      Boolean
    )
  );

  assert.ok(Object.values(getAdminClientAccess(null)).every((value) => !value));
});

//===============================================================

test('Clients permissions can be delegated only by authorized managers who hold them', () => {
  const { clients, audit, employees } = ADMIN_PERMISSIONS;
  const target = access('client-support');

  const viewerManager = access('viewer-manager', [
    employees.managePermissions,
    clients.view,
  ]);

  const viewerGrants = assertCanManageAdminPermissions({
    actor: viewerManager,
    target,
    nextPermissions: [clients.view, clients.view],
  });

  assert.deepEqual(viewerGrants, [clients.view]);

  const viewerAccess = getAdminClientAccess(
    access(target.userId, [...viewerGrants])
  );

  assert.equal(viewerAccess.canView, true);
  assert.equal(viewerAccess.canEdit, false);
  assert.equal(viewerAccess.canViewActivity, false);

  for (const permission of [clients.edit, audit.view]) {
    assert.equal(
      getErrorCode(() =>
        assertCanManageAdminPermissions({
          actor: viewerManager,
          target,
          nextPermissions: [clients.view, permission],
        })
      ),
      'ADMIN_PERMISSION_DELEGATION_DENIED'
    );
  }

  const ownerGrants = assertCanManageAdminPermissions({
    actor: access('platform-owner', [], true),
    target,
    nextPermissions: [clients.view, clients.edit, audit.view],
  });

  const support = getAdminClientAccess(access(target.userId, [...ownerGrants]));

  assert.equal(support.canView, true);
  assert.equal(support.canEdit, true);
  assert.equal(support.canViewActivity, true);
  assert.equal(support.canViewOwners, false);

  assert.equal(
    getErrorCode(() =>
      assertCanManageAdminPermissions({
        actor: access('no-manager', [clients.view, clients.edit, audit.view]),
        target,
        nextPermissions: [clients.view],
      })
    ),
    'ADMIN_PERMISSION_DENIED'
  );

  for (const permission of ['clients.create', 'clients.delete']) {
    assert.throws(() =>
      assertCanManageAdminPermissions({
        actor: access('platform-owner', [], true),
        target,
        nextPermissions: [permission],
      })
    );
  }
});
