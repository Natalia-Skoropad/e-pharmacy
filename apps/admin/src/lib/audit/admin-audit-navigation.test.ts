import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getAdminAuditLocation,
  getAdminAuditPageLocation,
} from './admin-audit-presentation';

//===================================================================

const baseAudit = {
  action: 'pharmacy.profile.updated' as const,
  section: 'pharmacies' as const,
  entityType: 'pharmacy' as const,
  entityId: '507f191e810c19729de860e1',
  entityLabelSnapshot: 'CarePoint Pharmacy Uzhhorod 40',
  actorUserId: '507f191e810c19729de860e3',
  scopeEntityType: 'pharmacyOwner' as const,
  scopeEntityId: '507f191e810c19729de860e2',
};

//===================================================================

test('pharmacy section links to the list and details link to the pharmacy rather than owner', () => {
  assert.deepEqual(getAdminAuditLocation(baseAudit), {
    section: 'pharmacies',
    label: 'Pharmacies',
    href: '/admin/pharmacies',
  });

  assert.deepEqual(getAdminAuditPageLocation(baseAudit), {
    section: 'pharmacies',
    entityId: baseAudit.entityId,
    label: baseAudit.entityLabelSnapshot,
    href: `/admin/pharmacies/${baseAudit.entityId}`,
  });
});

//===================================================================

test('owner documents open their owner page instead of the document ID', () => {
  const location = getAdminAuditPageLocation({
    ...baseAudit,
    section: 'pharmacyOwners',
    entityType: 'pharmacyOwnerDocument',
  });

  assert.equal(
    location?.href,
    `/admin/pharmacy-owners/${baseAudit.scopeEntityId}`
  );
});

//===================================================================

test('legacy personal profile audit appears under Employees', () => {
  const audit = {
    ...baseAudit,
    section: 'profile' as const,
    entityType: 'adminEmployeeDocument' as const,
    scopeEntityType: undefined,
    scopeEntityId: undefined,
  };

  assert.equal(getAdminAuditLocation(audit).href, '/admin/settings/employees');

  assert.equal(
    getAdminAuditPageLocation(audit)?.href,
    `/admin/settings/employees/${baseAudit.actorUserId}`
  );
});

//===================================================================

test('positions and product categories do not invent entity detail URLs', () => {
  for (const [section, entityType] of [
    ['positions', 'position'],
    ['categories', 'productCategory'],
  ] as const) {
    assert.equal(
      getAdminAuditPageLocation({
        ...baseAudit,
        section,
        entityType,
        scopeEntityType: undefined,
        scopeEntityId: undefined,
      }),
      null
    );
  }
});

//===================================================================

test('product request audit links resolve the parent request, including deleted admin comments', () => {
  const requestId = '507f191e810c19729de860e4';

  for (const entityType of [
    'productRequest',
    'productRequestAdminComment',
  ] as const) {
    const location = getAdminAuditPageLocation({
      ...baseAudit,
      section: 'productRequests',
      entityType,

      action:
        entityType === 'productRequest'
          ? 'productRequest.updated'
          : 'productRequest.comment.deleted',

      entityId:
        entityType === 'productRequest' ? requestId : baseAudit.entityId,

      scopeEntityType: 'productRequest',
      scopeEntityId: requestId,
    });

    assert.equal(location?.entityId, requestId);
    assert.equal(location?.href, `/admin/product-requests/${requestId}`);
  }
});

//===================================================================

// Stage 14.18.285: a pharmacy position must not link to the global Admin dictionary.
test('owner position audit navigates to the owning account rather than Admin Positions', () => {
  const audit = {
    ...baseAudit,
    section: 'positions' as const,
    entityType: 'position' as const,
  };

  assert.deepEqual(getAdminAuditLocation(audit), {
    section: 'positions',
    label: 'Pharmacy positions',
    href: '/admin/pharmacy-owners',
  });

  assert.equal(
    getAdminAuditPageLocation(audit)?.href,
    `/admin/pharmacy-owners/${baseAudit.scopeEntityId}`
  );

  const global = {
    ...audit,
    scopeEntityType: undefined,
    scopeEntityId: undefined,
  };

  assert.equal(getAdminAuditLocation(global).href, '/admin/settings/positions');
  assert.equal(getAdminAuditPageLocation(global), null);
});

//===================================================================

// A deleted entity retains its snapshot, but the parent of a deleted comment is still a valid target.
test('deleted requests and pharmacies have no page href', () => {
  for (const [section, entityType, action] of [
    ['productRequests', 'productRequest', 'productRequest.deleted'],
    ['pharmacies', 'pharmacy', 'pharmacy.deleted'],
  ] as const) {
    const location = getAdminAuditPageLocation({
      ...baseAudit,
      section,
      entityType,
      action,
    });

    assert.ok(location);
    assert.equal(location.href, undefined);

    assert.deepEqual(location, {
      section,
      entityId: baseAudit.entityId,
      label: baseAudit.entityLabelSnapshot,
    });
  }
});

//===================================================================

test('Product comment history opens its parent product and deleted products have no page link', () => {
  const productId = '507f191e810c19729de860e4';

  const audit = {
    ...baseAudit,
    section: 'products' as const,
    action: 'product.comment.deleted' as const,
    entityType: 'productAdminComment' as const,
    scopeEntityType: 'product' as const,
    scopeEntityId: productId,
  };

  assert.equal(
    getAdminAuditPageLocation(audit)?.href,
    `/admin/products/${productId}`
  );

  assert.equal(
    getAdminAuditPageLocation({
      ...audit,
      action: 'product.deleted',
      entityType: 'product',
      entityId: productId,
    })?.href,
    undefined
  );
});

//===================================================================

test('Client account and Admin comment audit details link to the client, not the comment', () => {
  const clientId = baseAudit.scopeEntityId;

  for (const entityType of ['client', 'clientAdminComment'] as const) {
    const location = getAdminAuditPageLocation({
      ...baseAudit,

      action:
        entityType === 'client'
          ? 'client.profile.updated'
          : 'client.adminComment.deleted',

      section: 'clients',
      entityType,
      entityId: entityType === 'client' ? clientId : baseAudit.entityId,
      scopeEntityType: 'client',
      scopeEntityId: clientId,
    });

    assert.equal(location?.href, `/admin/clients/${clientId}`);
    assert.equal(location?.entityId, clientId);
  }
});

//===================================================================

test('Client audit links normalize account IDs and reject mismatched or private scopes', () => {
  const id = '507f191e810c19729de860e2';

  const account = {
    ...baseAudit,
    action: 'client.profile.updated' as const,
    section: 'clients' as const,
    entityType: 'client' as const,
    entityId: id.toUpperCase(),
    scopeEntityType: 'client' as const,
    scopeEntityId: id,
  };

  assert.equal(
    getAdminAuditPageLocation(account)?.href,
    `/admin/clients/${id}`
  );

  assert.equal(getAdminAuditPageLocation(account)?.entityId, id);

  assert.equal(
    getAdminAuditPageLocation({
      ...account,
      scopeEntityType: undefined,
      scopeEntityId: undefined,
    })?.href,
    `/admin/clients/${id}`
  );

  for (const item of [
    { ...account, scopeEntityId: baseAudit.entityId },
    { ...account, entityId: 'invalid' },
    { ...account, scopeEntityType: 'pharmacyOwner' as const },
    { ...account, entityType: 'clientAdminComment' as const },
    {
      ...account,
      entityType: 'clientAdminComment' as const,
      action: 'client.adminComment.deleted' as const,
      scopeEntityId: 'invalid',
    },
    {
      ...account,
      entityType: 'clientAdminComment' as const,
      action: 'client.adminComment.deleted' as const,
      scopeEntityType: undefined,
      scopeEntityId: undefined,
    },
    { ...account, action: 'client.comment.created' as const },
  ]) {
    assert.equal(getAdminAuditPageLocation(item), null);
  }

  assert.equal(
    getAdminAuditPageLocation({
      ...account,
      entityType: 'clientAdminComment',
      action: 'client.adminComment.deleted',
      entityId: baseAudit.entityId,
      scopeEntityId: id.toUpperCase(),
    })?.href,
    `/admin/clients/${id}`
  );
});

//===================================================================

test('Settings audit details open the canonical order history, not a parent owner page', () => {
  const order = {
    ...baseAudit,
    action: 'order.comment.deleted',
    section: 'orders',
    entityType: 'order',
  } as const;

  assert.equal(
    getAdminAuditPageLocation(order)?.href,
    `/admin/orders/details/order-id-${order.entityId}/history`
  );

  assert.equal(
    getAdminAuditPageLocation({ ...order, entityId: 'invalid' })?.href,
    undefined
  );

  assert.equal(
    getAdminAuditLocation(order).href,
    '/admin/settings/activity/section-orders'
  );
});
