import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ACTOR_TYPES,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_RETENTION_SECONDS,
  ADMIN_AUDIT_SECTIONS,
  CLIENT_COMMENT_AUDIT_EVENTS,
  isAdminAuditAction,
  isAdminAuditSection,
  isAdminAuditEntityType,
  getStoredAdminAuditActionValues,
  getAdminAuditFilterActionValues,
  getAdminPharmacyOwnerActionGroup,
  getAdminPharmacyOwnerFilterActions,
  isAdminAuditActorType,
  normalizeStoredAdminAuditAction,
} from './admin-audit';

//===============================================================

test('legacy Stage 10.6 document actions normalize to the canonical audit contract', () => {
  assert.equal(
    normalizeStoredAdminAuditAction('admin.employeeDocument.uploaded'),
    'adminEmployee.document.uploaded'
  );

  assert.equal(
    normalizeStoredAdminAuditAction('admin.employeeDocument.replaced'),
    'adminEmployee.document.replaced'
  );

  assert.equal(
    normalizeStoredAdminAuditAction('admin.employeeDocument.deleted'),
    'adminEmployee.document.deleted'
  );

  assert.equal(normalizeStoredAdminAuditAction('unknown.action'), null);

  assert.deepEqual(
    getStoredAdminAuditActionValues('adminEmployee.document.uploaded'),
    ['adminEmployee.document.uploaded', 'admin.employeeDocument.uploaded']
  );
});

//===============================================================

test('Stage 13.4 reserves owner audit entities, actions, and actor types', () => {
  assert.equal(
    ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER_DOCUMENT,
    'pharmacyOwnerDocument'
  );

  assert.equal(
    ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER_COMMENT,
    'pharmacyOwnerComment'
  );

  assert.equal(
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_ACCOUNT_CREATED,
    'pharmacyOwner.account.created'
  );

  assert.equal(
    ADMIN_AUDIT_ACTIONS.PHARMACY_REGISTRATION_DOCUMENTS_ATTACHED,
    'pharmacy.registrationDocuments.attached'
  );

  assert.equal(
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_REGISTRATION_DOCUMENTS_ATTACHED,
    'pharmacyOwner.registrationDocuments.attached'
  );

  assert.equal(
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED,
    'pharmacyOwner.profile.updated'
  );

  assert.equal(
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PHOTO_UPDATED,
    'pharmacyOwner.photo.updated'
  );

  assert.equal(
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_DOCUMENT_UPLOADED,
    'pharmacyOwner.document.uploaded'
  );

  assert.equal(
    ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_COMMENT_CREATED,
    'pharmacyOwner.comment.created'
  );

  const groups = [
    [
      'pharmacyOwner.account.created',
      'pharmacyOwner.registrationDocuments.attached',
    ],
    ['pharmacyOwner.status.changed'],
    [
      'pharmacyOwner.profile.updated',
      'pharmacyOwner.photo.updated',
      'pharmacyOwner.document.uploaded',
      'pharmacyOwner.document.replaced',
      'pharmacyOwner.document.deleted',
    ],
    ['pharmacyOwner.comment.created'],
    ['pharmacyOwner.comment.deleted'],
  ] as const;

  for (const [group, ...aliases] of groups) {
    for (const action of [group, ...aliases]) {
      assert.equal(getAdminPharmacyOwnerActionGroup(action), group);
      assert.deepEqual(getAdminPharmacyOwnerFilterActions(action), [
        group,
        ...aliases,
      ]);
    }
  }

  assert.equal(
    getAdminPharmacyOwnerActionGroup('pharmacy.profile.updated'),
    undefined
  );

  assert.equal(ADMIN_AUDIT_ACTOR_TYPES.EMPLOYEE, 'employee');
  assert.equal(ADMIN_AUDIT_ACTOR_TYPES.PHARMACY_OWNER, 'pharmacyOwner');
  assert.equal(ADMIN_AUDIT_ACTOR_TYPES.PHARMACY_EMPLOYEE, 'pharmacyEmployee');
  assert.equal(isAdminAuditActorType('employee'), true);
  assert.equal(isAdminAuditActorType('pharmacyOwner'), true);
  assert.equal(isAdminAuditActorType('pharmacyEmployee'), true);
  assert.equal(isAdminAuditActorType('pharmacyManager'), false);
  assert.equal(ADMIN_AUDIT_RETENTION_SECONDS, 94_608_000);
});

//===============================================================

test('S14.18.95 client comments have registered action/section/entity triples at runtime', () => {
  for (const event of [
    CLIENT_COMMENT_AUDIT_EVENTS.CREATED,
    CLIENT_COMMENT_AUDIT_EVENTS.DELETED,
  ]) {
    assert.equal(isAdminAuditAction(event.action), true);
    assert.equal(isAdminAuditSection(event.section), true);
    assert.equal(isAdminAuditEntityType(event.entityType), true);
    assert.equal(event.section, ADMIN_AUDIT_SECTIONS.CLIENTS);
    assert.equal(event.entityType, ADMIN_AUDIT_ENTITY_TYPES.CLIENT_COMMENT);
  }

  assert.equal(
    CLIENT_COMMENT_AUDIT_EVENTS.CREATED.action,
    'client.comment.created'
  );

  assert.equal(
    CLIENT_COMMENT_AUDIT_EVENTS.DELETED.action,
    'client.comment.deleted'
  );

  assert.equal(CLIENT_COMMENT_AUDIT_EVENTS.CREATED.section, 'clients');
  assert.equal(CLIENT_COMMENT_AUDIT_EVENTS.DELETED.section, 'clients');
  assert.equal(Object.isFrozen(CLIENT_COMMENT_AUDIT_EVENTS), true);
});

//===============================================================

test('pharmacy activity groups lifecycle and document changes without mixing creation, deletion or private comments', () => {
  const status = getAdminAuditFilterActionValues('pharmacy.status.changed');

  assert.deepEqual(status, [
    'pharmacy.status.changed',
    'pharmacy.moderation.submitted',
    'pharmacy.corrections.requested',
    'pharmacy.verification.withdrawn',
    'pharmacy.moderation.withdrawn',
    'pharmacy.reactivation.requested',
    'pharmacy.reactivation.reviewed',
    'pharmacy.reactivation.rejected',
    'pharmacy.reactivation.withdrawn',
  ]);

  assert.deepEqual(
    getAdminAuditFilterActionValues('pharmacy.profile.updated'),
    ['pharmacy.profile.updated', 'pharmacy.registrationDocuments.attached']
  );

  for (const action of [
    'pharmacy.created',
    'pharmacy.deleted',
    'pharmacy.comment.created',
    'pharmacy.comment.deleted',
    'pharmacy.pharmacyComment.created',
    'pharmacy.pharmacyComment.deleted',
    'productRequest.status.changed',
    'pharmacy.reactivation.requested',
  ] as const) {
    assert.deepEqual(getAdminAuditFilterActionValues(action), [action]);
  }

  assert.equal(
    normalizeStoredAdminAuditAction('pharmacy.reactivation.requested'),
    'pharmacy.reactivation.requested'
  );
});

//===============================================================

test('Admin client comment actions and entity are independently registered', () => {
  assert.equal(
    ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_CREATED,
    'client.adminComment.created'
  );

  assert.equal(
    ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_DELETED,
    'client.adminComment.deleted'
  );

  assert.equal(isAdminAuditAction('client.adminComment.created'), true);
  assert.equal(isAdminAuditAction('client.adminComment.deleted'), true);
  assert.equal(isAdminAuditEntityType('clientAdminComment'), true);

  assert.notEqual(
    ADMIN_AUDIT_ENTITY_TYPES.CLIENT_ADMIN_COMMENT,
    ADMIN_AUDIT_ENTITY_TYPES.CLIENT_COMMENT
  );
});

//===============================================================

test('Client account events reuse the canonical audit vocabulary', () => {
  assert.equal(
    ADMIN_AUDIT_ACTIONS.CLIENT_ACCOUNT_CREATED,
    'client.account.created'
  );

  assert.equal(
    ADMIN_AUDIT_ACTIONS.CLIENT_PROFILE_UPDATED,
    'client.profile.updated'
  );

  for (const action of [
    'client.account.created',
    'client.profile.updated',
    'client.status.changed',
  ] as const) {
    assert.equal(isAdminAuditAction(action), true);
    assert.deepEqual(getAdminAuditFilterActionValues(action), [action]);
  }
});
