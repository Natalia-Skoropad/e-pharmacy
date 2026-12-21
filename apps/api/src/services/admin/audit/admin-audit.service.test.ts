import assert from 'node:assert/strict';
import test from 'node:test';

import { AdminAuditLog } from '../../../models/audit/adminAuditLog.model';
import { adminAuditListQuerySchema } from '../../../schemas/admin/audit/admin-audit.schema';

import {
  buildOwnerAuditScopeFilter,
  buildOwnerAuditVisibilityFilter,
  ownerAuditSectionsForActions,
  redactOwnerAuditLog,
} from '../../owners/owner-audit-policy';

import {
  serializeAuditDetails,
  serializeAuditListItem,
  type LeanAuditLog,
} from './admin-audit-projection';

import {
  listAdminAuditLogsService,
  getAdminAuditLogService,
} from './admin-audit-read.service';

import { listAdminAuditActorsService } from './admin-audit-actors.service';

import {
  buildAdminAuditVisibilityFilter,
  buildExactAuditScopeFilter,
} from './admin-audit-filters';

import { normalizeAdminAuditSnapshot } from './admin-audit-normalization';
import { snapshotAuditComment } from './comment-audit';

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

//===============================================================

test('comment audit rows use one order, correct target, and original author; private text is owner-only', () => {
  const date = new Date('2026-12-01T10:00:00Z');

  const snapshot = {
    ...snapshotAuditComment({
      authorName: 'Original author',
      createdBy: 'author',
      createdAt: date,
      text: 'private note',
      ownerUserId: 'owner',
    }),
  };

  for (const [prefix, section, entityType, field, scopeEntityType] of [
    ['order.comment', 'orders', 'order', 'orderId', 'pharmacyOwner'],
    ['client.comment', 'clients', 'clientComment', 'clientId', 'pharmacyOwner'],
    [
      'ownProduct.comment',
      'ownProducts',
      'ownProductComment',
      'productId',
      'pharmacyOwner',
    ],
    [
      'pharmacyEmployee.comment',
      'employees',
      'pharmacyEmployeeComment',
      'employeeId',
      'pharmacyOwner',
    ],
    [
      'pharmacy.pharmacyComment',
      'pharmacies',
      'pharmacyPharmacyComment',
      'pharmacyId',
      'pharmacy',
    ],
    [
      'productRequest.pharmacyComment',
      'productRequests',
      'productRequestPharmacyComment',
      'productRequestId',
      'productRequest',
    ],
    [
      'pharmacy.comment',
      'pharmacies',
      'pharmacyAdminComment',
      'pharmacyId',
      'pharmacy',
    ],
    [
      'productRequest.comment',
      'productRequests',
      'productRequestAdminComment',
      'productRequestId',
      'productRequest',
    ],
  ] as const) {
    for (const created of [true, false]) {
      const metadata = { ...snapshot, [field]: 'target' };

      const log = {
        _id: 'audit',
        actorUserId: 'deleter',
        actorNameSnapshot: 'Deleter',
        action: `${prefix}.${created ? 'created' : 'deleted'}`,
        section,
        entityType,
        entityId: 'target',
        entityLabelSnapshot: 'Example',
        scopeEntityType,
        scopeEntityId: scopeEntityType === 'pharmacyOwner' ? 'owner' : 'target',
        before: created ? { exists: false } : metadata,
        after: created ? metadata : { exists: false },
        changedFields: Object.keys(metadata),
        createdAt: date,
        requestId: 'request',
      } as unknown as LeanAuditLog;

      const owner = serializeAuditDetails(log, 'owner');
      const admin = serializeAuditDetails(log);

      assert.deepEqual(owner.changedFields, [
        'authorName',
        'createdAt',
        'createdBy',
        'ownerUserId',
        field,
        'text',
      ]);

      assert.deepEqual(
        serializeAuditListItem(log, 'owner').changedFields,
        owner.changedFields
      );

      assert.deepEqual(created ? owner.before : owner.after, {});

      const active = created ? owner.after : owner.before;

      assert.equal(active.createdBy, 'author');
      assert.equal(active.authorName, 'Original author');
      assert.equal(active.createdAt, date.toISOString());
      assert.equal(active[field], 'target');
      assert.equal(active.text, 'private note');

      assert.equal(
        (created ? admin.after : admin.before).text,
        prefix === 'pharmacy.comment' || prefix === 'productRequest.comment'
          ? 'private note'
          : 'Private comment'
      );

      assert.equal(log.changedFields.includes('exists'), true);
    }
  }
});

//===============================================================

test('legacy order comment deletion does not invent the original author or text', () => {
  const log = {
    _id: 'audit',
    actorUserId: 'deleter',
    actorNameSnapshot: 'Deleter',
    action: 'order.comment.deleted',
    section: 'orders',
    entityType: 'order',
    entityId: 'order',
    entityLabelSnapshot: 'Order',
    scopeEntityType: 'pharmacyOwner',
    scopeEntityId: 'owner',
    before: { exists: true, commentId: 'comment' },
    after: { exists: false },
    changedFields: ['exists', 'commentId'],
    createdAt: new Date(),
    requestId: 'request',
  } as unknown as LeanAuditLog;

  const details = serializeAuditDetails(log, 'owner');

  assert.equal(details.before.authorName, null);
  assert.equal(details.before.createdBy, null);
  assert.equal(details.before.createdAt, null);
  assert.equal(details.before.text, null);
  assert.equal(details.before.orderId, 'order');
  assert.equal(details.before.ownerUserId, 'owner');
});

//===============================================================

test('order rejection reason is a separate reason, not a changed field', () => {
  const log = {
    _id: 'audit',
    actorUserId: 'author',
    actorNameSnapshot: 'Author',
    action: 'order.status.changed',
    section: 'orders',
    entityType: 'order',
    entityId: 'order',
    entityLabelSnapshot: 'Order',
    before: { orderStatus: 'in_progress' },

    after: {
      orderStatus: 'rejected',
      rejectionReason: 'Duplicate order created',
      rejectedByType: 'client',
    },

    changedFields: ['orderStatus', 'rejectionReason', 'rejectedByType'],
    scopeEntityType: 'pharmacyOwner',
    scopeEntityId: 'owner',
    createdAt: new Date(),
    requestId: 'request',
  } as unknown as LeanAuditLog;

  for (const audience of ['admin', 'owner'] as const) {
    const visibleLog =
      audience === 'owner' ? redactOwnerAuditLog(log, 'owner') : log;

    const details = serializeAuditDetails(visibleLog, audience);

    assert.equal(details.after.rejectedByType, 'client');
    assert.equal(details.reason, 'Duplicate order created');
    assert.deepEqual(details.changedFields, ['orderStatus']);
    assert.equal(details.statusAfter, 'rejected');
  }

  assert.deepEqual(log.changedFields, [
    'orderStatus',
    'rejectionReason',
    'rejectedByType',
  ]);

  const legacy = serializeAuditDetails({
    ...log,

    after: {
      orderStatus: 'rejected',
      rejectionReason: 'Duplicate order created',
    },

    changedFields: ['orderStatus', 'rejectionReason'],
  });

  assert.equal(legacy.after.rejectedByType, undefined);
  assert.deepEqual(legacy.changedFields, ['orderStatus']);
});

//===============================================================

test('owner comment uses a single owner row and legacy Admin author IDs keep their value', () => {
  const log = {
    _id: 'audit',
    actorUserId: 'deleter',
    actorNameSnapshot: 'Deleter',
    action: 'pharmacyOwner.comment.deleted',
    section: 'pharmacyOwners',
    entityType: 'pharmacyOwnerComment',
    entityId: 'comment',
    entityLabelSnapshot: 'Comment',
    scopeEntityType: 'pharmacyOwner',
    scopeEntityId: 'owner',

    before: {
      exists: true,
      createdByAdminUserId: 'original',
      authorName: 'Original',
      ownerUserId: 'owner',
      text: 'Admin text',
    },

    after: { exists: false },
    changedFields: ['exists', 'text'],
    createdAt: new Date(),
    requestId: 'request',
  } as unknown as LeanAuditLog;

  const details = serializeAuditDetails(log);

  assert.deepEqual(details.changedFields, [
    'authorName',
    'createdAt',
    'createdBy',
    'ownerUserId',
    'text',
  ]);

  assert.equal(details.before.createdBy, 'original');
  assert.equal(details.before.ownerUserId, 'owner');
  assert.equal(details.before.text, 'Admin text');
});

//===============================================================

test('Product creation audit keeps source references only when linked', () => {
  const log = {
    _id: 'audit',
    actorUserId: 'admin',
    actorNameSnapshot: 'Admin',
    action: 'product.created',
    section: 'products',
    entityType: 'product',
    entityId: 'product',
    entityLabelSnapshot: 'Test product',
    before: { exists: false },
    after: { exists: true, name: 'Test product', sourceRequestId: null },
    changedFields: ['exists', 'name', 'sourceRequestId'],
    requestId: 'request',
    createdAt: new Date('2026-12-08T12:00:00Z'),
  } as unknown as LeanAuditLog;

  assert.deepEqual(serializeAuditListItem(log).changedFields, [
    'exists',
    'name',
  ]);

  assert.equal(serializeAuditDetails(log).after.sourceRequestId, null);
  assert.ok(log.changedFields.includes('sourceRequestId'));

  const linked: LeanAuditLog = {
    ...log,
    after: { ...log.after, sourceRequestId: '507f191e810c19729de860e1' },
  };

  assert.ok(
    serializeAuditListItem(linked).changedFields.includes('sourceRequestId')
  );

  assert.equal(
    serializeAuditDetails(linked).after.sourceRequestId,
    '507f191e810c19729de860e1'
  );
});

//===============================================================

test('client account audit projection excludes legacy secrets without changing stored snapshots', () => {
  const log = {
    _id: 'audit',
    actorUserId: 'client',
    actorNameSnapshot: 'Client',
    action: 'client.profile.updated',
    section: 'clients',
    entityType: 'client',
    entityId: 'client',
    entityLabelSnapshot: 'Client',
    scopeEntityType: 'client',
    scopeEntityId: 'client',
    before: { name: 'Before', passwordHash: 'secret' },

    after: {
      name: 'After',
      profilePhotoChanged: true,
      refreshToken: 'secret',
      pictureUrl: 'secret',
    },

    changedFields: [
      'name',
      'profilePhotoChanged',
      'passwordHash',
      'refreshToken',
      'pictureUrl',
    ],

    reason: 'legacy private metadata',
    requestId: 'request',
    createdAt: new Date(),
  } as unknown as LeanAuditLog;

  const details = serializeAuditDetails(log);

  assert.deepEqual(details.before, { name: 'Before' });
  assert.deepEqual(details.after, { name: 'After', profilePhotoChanged: true });
  assert.deepEqual(details.changedFields, ['name', 'profilePhotoChanged']);
  assert.equal(details.reason, undefined);

  assert.deepEqual(serializeAuditListItem(log).changedFields, [
    'name',
    'profilePhotoChanged',
  ]);

  assert.equal(log.after.refreshToken, 'secret');
});

//===============================================================

test('order audit scope requires orders.view before list, actor or detail database reads', async (t) => {
  const orderId = '507f1f77bcf86cd799439011';
  const scoped = { orderId };

  const reads = [
    t.mock.method(AdminAuditLog, 'find', () =>
      assert.fail('denied list DB read')
    ),

    t.mock.method(AdminAuditLog, 'findOne', () =>
      assert.fail('denied detail DB read')
    ),

    t.mock.method(AdminAuditLog, 'countDocuments', () =>
      assert.fail('denied count')
    ),

    t.mock.method(AdminAuditLog, 'distinct', () =>
      assert.fail('denied actor or facet read')
    ),
  ];

  await assert.rejects(
    listAdminAuditLogsService(
      adminAuditListQuerySchema.parse(scoped),
      undefined,
      false
    ),
    { status: 403 }
  );

  await assert.rejects(listAdminAuditActorsService(scoped, false), {
    status: 403,
  });

  await assert.rejects(getAdminAuditLogService(orderId, scoped, false), {
    status: 403,
  });

  assert.ok(reads.every((read) => read.mock.callCount() === 0));

  const exact = buildExactAuditScopeFilter(scoped);

  assert.equal(exact.entityId, orderId);
  assert.equal(exact.entityType, 'order');
  assert.equal(exact.section, 'orders');

  const visibility = JSON.stringify(
    buildAdminAuditVisibilityFilter(true, false)
  );

  for (const marker of [
    '"section":"orders"',
    '"scopeEntityType":"order"',
    '"entityType":"order"',
    'order.comment.created',
    'order.status.changed',
  ])
    assert.ok(visibility.includes(marker), marker);

  const orderVisibility = JSON.stringify(
    buildAdminAuditVisibilityFilter(true, true)
  );

  for (const action of ['order.comment.created', 'order.comment.deleted'])
    assert.ok(orderVisibility.includes(action), action);

  for (const action of [
    'order.created',
    'order.updated',
    'order.status.changed',
  ])
    assert.ok(!orderVisibility.includes(`"${action}"`), action);
});

//===============================================================

test('legacy order audit DTO preserves historical changes and cancellation reason but removes private fields', () => {
  const audit = {
    _id: 'audit',
    actorUserId: 'author',
    actorNameSnapshot: 'Author',
    action: 'order.status.changed',
    section: 'orders',
    entityType: 'order',
    entityId: 'order',
    entityLabelSnapshot: 'Order EP-123',

    before: {
      orderStatus: 'in_progress',
      orderProducts: ['Saved product x 2'],
      managerComment: 'PRIVATE',
      iban: 'BANK',
    },

    after: {
      orderStatus: 'rejected',
      rejectedByType: 'manager',
      rejectionReason: 'Recorded reason',
      managerComments: ['PRIVATE'],
      bankDetails: { iban: 'BANK' },
    },

    changedFields: [
      'orderStatus',
      'rejectedByType',
      'rejectionReason',
      'managerComment',
      'managerComments',
      'iban',
      'bankDetails',
    ],

    reason: 'Recorded reason',
    requestId: 'req',
    createdAt: new Date('2026-12-16T10:00:00Z'),
  } as unknown as LeanAuditLog;

  const result = serializeAuditDetails(audit);

  assert.equal(result.reason, 'Recorded reason');
  assert.equal(result.statusAfter, 'rejected');
  assert.equal(result.after.rejectedByType, 'manager');
  assert.deepEqual(result.before.orderProducts, ['Saved product x 2']);
  assert.deepEqual(result.changedFields, ['orderStatus']);

  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE|BANK|bankDetails|managerComment|iban/
  );
});
