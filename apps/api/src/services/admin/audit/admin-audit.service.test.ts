import assert from 'node:assert/strict';
import test from 'node:test';

import type { LeanAuditLog } from './admin-audit-projection';
import { normalizeAdminAuditSnapshot } from './admin-audit-normalization';

import {
  buildOwnerAuditScopeFilter,
  buildOwnerAuditVisibilityFilter,
  ownerAuditSectionsForActions,
  redactOwnerAuditLog,
} from '../../owners/owner-audit-policy';

//===============================================================

test('admin audit snapshots accept only small explicit scalar values', () => {
  assert.deepEqual(
    normalizeAdminAuditSnapshot(
      {
        status: 'active',
        isPlatformOwner: true,
        profilePhotoChanged: true,
        productId: null,
        permissions: ['products.view', 'orders.view'],
      },
      'Snapshot'
    ),
    {
      status: 'active',
      isPlatformOwner: true,
      profilePhotoChanged: true,
      productId: null,
      permissions: ['products.view', 'orders.view'],
    }
  );
});

//===============================================================

test('admin audit snapshots fail closed for secrets and sensitive business data', () => {
  for (const key of [
    'password',
    'passwordHash',
    'accessToken',
    'refreshToken',
    'cookie',
    'authorization',
    'bankDetails',
    'iban',
    'taxId',
    'picture',
    'pictureUrl',
    'photo',
    'photoUrl',
    'image',
    'imageUrl',
    'base64',
    'dataUrl',
    'sha256',
    'binary',
    'buffer',
    'content',
  ]) {
    assert.throws(
      () => normalizeAdminAuditSnapshot({ [key]: 'secret' }, 'Snapshot'),
      /forbidden audit field/i,
      key
    );
  }
});

//===============================================================

test('admin audit snapshots reject object and binary-shaped values at runtime', () => {
  assert.throws(
    () =>
      normalizeAdminAuditSnapshot(
        { payload: { nested: true } } as never,
        'Snapshot'
      ),
    /unsafe value/i
  );

  assert.throws(
    () =>
      normalizeAdminAuditSnapshot(
        { payload: Buffer.from('secret') } as never,
        'Snapshot'
      ),
    /unsafe array value|unsafe value/i
  );
});

//===============================================================

// Stage 14.18.284: owner-facing reads are an explicit, separate projection.
test('owner audit policy excludes Admin-only events and requires typed tenant scope', () => {
  const visibility = JSON.stringify(buildOwnerAuditVisibilityFilter());

  for (const action of [
    'pharmacy.comment.created',
    'pharmacyOwner.comment.created',
    'productRequest.comment.created',
    'admin.platformOwner.granted',
  ]) {
    assert.equal(visibility.includes(`"${action}"`), false, action);
  }

  assert.match(visibility, /productRequest.status.changed/);
  assert.match(visibility, /productRequest.pharmacyComment.created/);
  assert.match(visibility, /productRequest.pharmacyComment.deleted/);
  assert.match(visibility, /pharmacy.pharmacyComment.created/);
  assert.match(visibility, /pharmacy.pharmacyComment.deleted/);

  assert.ok(
    JSON.stringify(buildOwnerAuditVisibilityFilter()).includes(
      '"entityType":"position","action":{"$in":["position.created","position.updated","position.deleted"]},"scopeEntityType":"pharmacyOwner","scopeEntityId":{"$exists":true}'
    )
  );

  assert.deepEqual(
    buildOwnerAuditScopeFilter('owner', ['pharmacy'], ['request']),
    {
      $or: [
        { scopeEntityType: 'pharmacyOwner', scopeEntityId: 'owner' },
        {
          entityType: 'pharmacyPharmacyComment',
          scopeEntityType: 'pharmacy',

          $or: [
            { 'before.ownerUserId': 'owner' },
            { 'after.ownerUserId': 'owner' },
          ],
        },
        {
          entityType: 'productRequestPharmacyComment',
          scopeEntityType: 'productRequest',

          $or: [
            { 'before.ownerUserId': 'owner' },
            { 'after.ownerUserId': 'owner' },
          ],
        },
        {
          $and: [
            { scopeEntityType: { $ne: 'pharmacyOwner' } },
            {
              $or: [
                { entityType: 'pharmacy', entityId: { $in: ['pharmacy'] } },
                { entityType: 'pharmacyOwner', entityId: 'owner' },
                {
                  entityType: 'productRequest',
                  entityId: { $in: ['request'] },
                },
              ],
            },
          ],
        },
      ],
    }
  );

  assert.deepEqual(
    ownerAuditSectionsForActions([
      'pharmacy.created',
      'productRequest.deleted',
    ]),
    ['pharmacies', 'productRequests']
  );
});

//===============================================================

test('owner audit projection omits confidential fields, nested snapshots and Admin contact fallback', () => {
  const log = {
    entityType: 'pharmacy',
    action: 'pharmacy.profile.updated',
    actorUserId: 'admin',
    actorNameSnapshot: 'private@example.com',

    before: {
      name: 'Before',
      'payment.iban': 'secret',
      description: { nested: 'secret' },
    },

    after: {
      name: 'After',
      'payment.iban': 'secret',
      token: 'secret',
      description: 'data:image/png;base64,secret',
    },

    changedFields: ['name', 'payment.iban', 'description', 'token'],
  } as unknown as LeanAuditLog;

  const safe = redactOwnerAuditLog(log, 'owner');

  assert.deepEqual(safe.before, { name: 'Before' });
  assert.deepEqual(safe.after, { name: 'After' });
  assert.deepEqual(safe.changedFields, ['name']);
  assert.equal(safe.actorNameSnapshot, 'Account');
  assert.equal(log.before['payment.iban'], 'secret');

  assert.throws(() =>
    redactOwnerAuditLog({ ...log, action: 'pharmacy.comment.created' }, 'owner')
  );
});

//===============================================================

test('owner position logs require immutable matching owner scope and expose only name and existence', () => {
  const log = {
    entityType: 'position',
    action: 'position.updated',
    actorUserId: 'owner',
    actorNameSnapshot: 'Owner',
    before: { name: 'Manager' },
    after: { name: 'Pharmacist', token: 'hidden' },
    changedFields: ['name', 'token'],
  } as unknown as LeanAuditLog;

  assert.throws(() => redactOwnerAuditLog(log, 'owner'));

  assert.throws(() =>
    redactOwnerAuditLog(
      { ...log, scopeEntityType: 'pharmacyOwner', scopeEntityId: 'foreign' },
      'owner'
    )
  );

  const safe = redactOwnerAuditLog(
    { ...log, scopeEntityType: 'pharmacyOwner', scopeEntityId: 'owner' },
    'owner'
  );

  assert.deepEqual(safe.changedFields, ['name']);
  assert.deepEqual(safe.after, { name: 'Pharmacist' });

  assert.deepEqual(ownerAuditSectionsForActions(['position.created']), [
    'positions',
  ]);

  const comment = {
    ...log,
    entityType: 'productRequestPharmacyComment',
    action: 'productRequest.pharmacyComment.created',
    scopeEntityType: 'productRequest',
    scopeEntityId: 'request',
    before: { exists: false },

    after: {
      exists: true,
      ownerUserId: 'owner',
      text: 'Private Pharmacy comment',
      token: 'hidden',
    },

    changedFields: ['exists', 'ownerUserId', 'text', 'token'],
  } as unknown as LeanAuditLog;

  assert.equal(
    redactOwnerAuditLog(comment, 'owner').after.text,
    'Private Pharmacy comment'
  );

  assert.equal(redactOwnerAuditLog(comment, 'owner').after.token, undefined);

  const pharmacyComment = {
    ...comment,
    entityType: 'pharmacyPharmacyComment',
    action: 'pharmacy.pharmacyComment.created',
    scopeEntityType: 'pharmacy',
    scopeEntityId: 'pharmacy',
  } as LeanAuditLog;

  assert.equal(
    redactOwnerAuditLog(pharmacyComment, 'owner').after.text,
    'Private Pharmacy comment'
  );

  assert.throws(() => redactOwnerAuditLog(pharmacyComment, 'foreign'));

  assert.throws(() =>
    redactOwnerAuditLog(
      {
        ...pharmacyComment,
        entityType: 'pharmacyAdminComment',
        action: 'pharmacy.comment.created',
      },
      'owner'
    )
  );

  assert.throws(() => redactOwnerAuditLog(comment, 'foreign'));

  assert.throws(() =>
    redactOwnerAuditLog(
      {
        ...comment,
        entityType: 'productRequestAdminComment',
        action: 'productRequest.comment.created',
      },
      'owner'
    )
  );
});
