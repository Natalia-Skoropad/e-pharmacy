import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ownerAuditListQuerySchema,
  ownerAuditPhotoParamsSchema,
  ownerAuditScopeQuerySchema,
} from '../../owners/owner-audit.schema';

import {
  adminAuditDetailsQuerySchema,
  adminAuditActorsQuerySchema,
  adminAuditListQuerySchema,
  adminClientActivityQuerySchema,
} from './admin-audit.schema';

//===============================================================

test('admin audit list query accepts owner actor and owner scope filters', () => {
  const parsed = adminAuditListQuerySchema.parse({
    actorType: 'pharmacyOwner',
    scopeEntityType: 'pharmacyOwner',
    scopeEntityId: '507f1f77bcf86cd799439011',
  });

  assert.equal(parsed.page, 1);
  assert.equal(parsed.perPage, 20);
  assert.equal(parsed.actorType, 'pharmacyOwner');
  assert.equal(parsed.scopeEntityType, 'pharmacyOwner');
  assert.equal(parsed.scopeEntityId, '507f1f77bcf86cd799439011');
});

//===============================================================

test('admin audit list query rejects partial owner scope filters', () => {
  assert.equal(
    adminAuditListQuerySchema.safeParse({
      scopeEntityType: 'pharmacyOwner',
    }).success,

    false
  );

  assert.equal(
    adminAuditListQuerySchema.safeParse({
      scopeEntityId: '507f1f77bcf86cd799439011',
    }).success,

    false
  );
});

//===============================================================

test('admin audit list query rejects unknown actor types', () => {
  assert.equal(
    adminAuditListQuerySchema.safeParse({ actorType: 'pharmacyManager' })
      .success,
    false
  );
});

//===============================================================

test('owner audit accepts bounded filters but rejects caller-supplied owner scope', () => {
  const id = '507f1f77bcf86cd799439011';

  const parsed = ownerAuditListQuerySchema.parse({
    pharmacyId: id,
    perPage: '50',
    dateFrom: '2026-11-01',
    dateTo: '2026-11-28',
  });

  assert.equal(parsed.perPage, 50);
  assert.equal(parsed.pharmacyId, id);

  for (const query of [
    { ownerId: id },
    { scopeEntityId: id },
    { scopeEntityType: 'pharmacyOwner' },
    { pharmacyId: id, productRequestId: id },
    { perPage: 1000 },
    { dateFrom: '2026-11-28', dateTo: '2026-11-01' },
    { pharmacyId: 'invalid' },
  ])
    assert.equal(ownerAuditListQuerySchema.safeParse(query).success, false);

  assert.equal(
    ownerAuditScopeQuerySchema.safeParse({ ownerId: id }).success,
    false
  );
});

//===============================================================

test('audit details and photo queries reject ambiguous scopes and invalid sides', () => {
  const id = '507f1f77bcf86cd799439011';

  assert.equal(
    adminAuditDetailsQuerySchema.parse({ scopeOwnerId: id }).scopeOwnerId,
    id
  );

  assert.equal(
    adminAuditDetailsQuerySchema.safeParse({ scopeOwnerId: id, orderId: id })
      .success,
    false
  );

  assert.equal(
    adminAuditDetailsQuerySchema.safeParse({ scopeOwnerId: 'invalid' }).success,
    false
  );

  assert.equal(
    ownerAuditPhotoParamsSchema.safeParse({ auditLogId: id, side: 'before' })
      .success,
    true
  );

  assert.equal(
    ownerAuditPhotoParamsSchema.safeParse({ auditLogId: id, side: 'current' })
      .success,
    false
  );

  assert.equal(
    ownerAuditScopeQuerySchema.safeParse({ ownerId: id }).success,
    false
  );
});

//===============================================================

test('client audit accepts only bounded filters and no caller-controlled scope', () => {
  const id = '507f1f77bcf86cd799439011';

  assert.deepEqual(
    adminClientActivityQuerySchema.parse({
      section: 'clients',
      actorType: 'client',
      actorUserId: id,
      perPage: '50',
    }),

    {
      page: 1,
      perPage: 50,
      section: 'clients',
      actorType: 'client',
      actorUserId: id,
    }
  );

  for (const query of [
    { clientId: id },
    { scopeEntityId: id },
    { scopeEntityType: 'client' },
    { ownerUserId: id },
    { orderId: id },
    { entityId: id },
    { section: 'orders' },
    { actorType: 'pharmacyEmployee' },
    { action: 'client.comment.created' },
    { action: 'client.comment.deleted' },
    { action: 'pharmacy.created' },
    { action: 'order.status.changed' },
    { perPage: 1000 },
    { page: 10001 },
    { dateFrom: '2026-12-16', dateTo: '2026-12-15' },
  ])
    assert.equal(
      adminClientActivityQuerySchema.safeParse(query).success,
      false
    );
});

//===============================================================

test('client activity accepts all five authorized event types', () => {
  for (const action of [
    'client.account.created',
    'client.profile.updated',
    'client.status.changed',
    'client.adminComment.created',
    'client.adminComment.deleted',
  ]) {
    assert.equal(
      adminClientActivityQuerySchema.parse({ action }).action,
      action
    );
  }
});

//===============================================================

test('order audit list/actors/details accept exact scope and reject scope switching', () => {
  const orderId = '507f1f77bcf86cd799439011';
  const other = '507f1f77bcf86cd799439012';

  assert.equal(
    adminAuditListQuerySchema.safeParse({
      orderId,
      section: 'orders',
      action: 'order.updated',
      page: 2,
      perPage: 50,
    }).success,
    true
  );

  for (const extra of [
    { ownerUserId: other },
    { scopeEntityType: 'pharmacyOwner', scopeEntityId: other },
    { entityType: 'pharmacy' },
    { entityId: other },
    { section: 'clients' },
    { action: 'product.updated' },
    { page: 10001 },
    { changeType: 'status' },
  ])
    assert.equal(
      adminAuditListQuerySchema.safeParse({ orderId, ...extra }).success,
      false
    );

  assert.equal(
    adminAuditActorsQuerySchema.safeParse({ orderId }).success,
    true
  );

  for (const extra of [
    { ownerOptions: 'true' },
    { scopeOwnerId: other },
    { ownerUserId: other },
  ])
    assert.equal(
      adminAuditActorsQuerySchema.safeParse({ orderId, ...extra }).success,
      false
    );

  assert.equal(
    adminAuditDetailsQuerySchema.safeParse({ orderId, scopeOwnerId: other })
      .success,
    false
  );
});
