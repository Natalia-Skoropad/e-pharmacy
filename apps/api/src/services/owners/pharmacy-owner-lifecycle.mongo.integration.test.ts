import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import { hashPassword } from '../../utils/auth/password';

import { ADMIN_AUDIT_ACTIONS } from '../../constants/admin/audit/admin-audit';
import { AUTH_ERROR_CODES } from '../../constants/auth/auth';

import {
  PHARMACY_OWNER_AUTO_ACTIVATION_REASON,
  PHARMACY_OWNER_LIFECYCLE_ERROR_CODES,
} from '../../constants/owners/pharmacy-owner-lifecycle';

import { AdminAuditLog } from '../../models/audit/adminAuditLog.model';
import { Client } from '../../models/clients/client.model';
import { Order } from '../../models/orders/order.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';

import { Session } from '../../models/accounts/session.model';
import { User } from '../../models/accounts/user.model';

import {
  adminPharmacyOwnerActivityQuerySchema,
  adminPharmacyOwnerPharmaciesQuerySchema,
} from '../../schemas/admin/owners/admin-pharmacy-owner.schema';

import { getAdminPharmacyOwnerDetailService } from '../admin/owners/admin-pharmacy-owner-detail.service';
import { listAdminPharmacyOwnerSessionsService } from '../admin/owners/admin-pharmacy-owner-sessions.service';
import { listAdminPharmacyOwnerActivityService } from '../admin/owners/admin-pharmacy-owner-activity.service';
import { listAdminPharmacyOwnerPharmaciesService } from '../admin/owners/admin-pharmacy-owner-pharmacies.service';

import { updatePharmacyStatusByAdminService } from '../admin/pharmacies/admin.service';
import { updateAdminClientStatusService } from '../admin/clients/admin-client-status.service';
import { appendAdminAuditLog } from '../admin/audit/admin-audit-write.service';

import { loginUserService } from '../auth/auth-login.service';

import {
  assertActiveSessionService,
  refreshAuthSessionService,
} from '../auth/auth-sessions.service';

import { updatePharmacyOwnerStatusByAdminService } from './pharmacy-owner-lifecycle.service';

//===============================================================

const TEST_MONGODB_URI = process.env.E_PHARMACY_TEST_MONGODB_URI;
const shouldSkip = !TEST_MONGODB_URI;
const TEST_PASSWORD = 'SecurePassword123!';

//===============================================================

function getTestMongoUri(): string {
  if (!TEST_MONGODB_URI) {
    throw new Error(
      'E_PHARMACY_TEST_MONGODB_URI is required for Mongo integration tests.'
    );
  }

  return TEST_MONGODB_URI;
}

//===============================================================

function uniqueIdentity(prefix: string) {
  const suffix = new Types.ObjectId().toHexString();
  const maxEmailPrefixLength = 64 - suffix.length - '-@example.com'.length;

  return {
    email: `${prefix.slice(0, maxEmailPrefixLength)}-${suffix}@example.com`,
    phone: `+380${randomInt(100_000_000, 1_000_000_000)}`,
  };
}

//===============================================================

async function createUser(
  role: 'admin' | 'client' | 'pharmacy',
  status: 'new' | 'active' | 'blocked',
  prefix: string
) {
  const identity = uniqueIdentity(prefix);

  const user = await User.create({
    name: `${prefix} user`,
    email: identity.email,
    phone: identity.phone,
    password: await hashPassword(TEST_PASSWORD),
    role,
    status,
  });

  return { user, identity };
}

//===============================================================

async function cleanupUsersAndOwnerData(userIds: readonly Types.ObjectId[]) {
  const pharmacyIds = await Pharmacy.find({
    ownerId: { $in: userIds },
  }).distinct('_id');

  const defaultClientUsers = await User.find({
    defaultClientPharmacyId: { $in: pharmacyIds },
    isDefaultPharmacyClient: true,
  })
    .select('_id')
    .lean<Array<{ _id: Types.ObjectId }>>();

  const allUserIds = [
    ...userIds,
    ...defaultClientUsers.map((user) => user._id),
  ];

  await Promise.all([
    Order.deleteMany({
      $or: [
        { pharmacyId: { $in: pharmacyIds } },
        { userId: { $in: allUserIds } },
      ],
    }),

    Client.deleteMany({ userId: { $in: allUserIds } }),
    Session.deleteMany({ userId: { $in: allUserIds } }),

    AdminAuditLog.deleteMany({
      $or: [
        { actorUserId: { $in: allUserIds } },
        { entityId: { $in: userIds.map(String) } },
        { entityId: { $in: pharmacyIds.map(String) } },
      ],
    }),

    Pharmacy.deleteMany({ _id: { $in: pharmacyIds } }),
  ]);

  await User.deleteMany({ _id: { $in: allUserIds } });
}

//===============================================================

function createActiveOrder(
  pharmacyId: Types.ObjectId,
  clientUserId: Types.ObjectId,
  status: 'new' | 'in_progress'
) {
  const productId = new Types.ObjectId();
  const productOfferId = new Types.ObjectId();

  return Order.create({
    pharmacyId,
    userId: clientUserId,
    pharmacySnapshot: { name: 'Owner lifecycle pharmacy' },

    items: [
      {
        productId,
        productOfferId,

        productSnapshot: {
          name: 'Owner lifecycle product',
          article: `OWNER-${productId.toHexString()}`,
        },

        quantity: 1,
        unitPrice: 100,
        totalPrice: 100,
      },
    ],

    totalItems: 1,
    totalPrice: 100,
    currency: '₴',
    paymentMethod: 'cash',
    delivery: { method: 'pickup' },
    status,
    statusHistory: [],
    activityHistory: [],
    managerComments: [],
    orderNumber: `OWNER-${new Types.ObjectId().toHexString()}`,
    createdByType: 'client',
  });
}

//===============================================================

test(
  'first pharmacy activation activates a new owner once and second activation does not duplicate the owner event',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const createdUserIds: Types.ObjectId[] = [];

    try {
      const { user: owner } = await createUser(
        'pharmacy',
        'new',
        'owner-auto-activation'
      );

      createdUserIds.push(owner._id);

      const { user: admin } = await createUser(
        'admin',
        'active',
        'owner-auto-activation-admin'
      );

      createdUserIds.push(admin._id);

      const authorization = {
        userId: String(admin._id),
        status: 'active' as const,
        isPlatformOwner: true,
        permissions: [],
      };

      assert.equal(
        (
          await getAdminPharmacyOwnerDetailService(
            String(owner._id),
            authorization
          )
        ).statusActivity,
        null
      );

      const [firstPharmacy, secondPharmacy] = await Pharmacy.create([
        {
          ownerId: owner._id,
          managerUserIds: [],
          documents: [],
          name: 'Owner lifecycle first pharmacy',
          status: 'on_moderation',
        },
        {
          ownerId: owner._id,
          managerUserIds: [],
          documents: [],
          name: 'Owner lifecycle second pharmacy',
          status: 'on_moderation',
        },
      ]);

      await updatePharmacyStatusByAdminService(
        String(firstPharmacy._id),

        {
          status: 'active',
          reason: 'Verified and approved',
          expectedRevision: firstPharmacy.updatedAt.toISOString(),
        },

        String(admin._id),
        `owner-auto-first-${new Types.ObjectId().toHexString()}`
      );

      assert.equal(
        (await User.findById(owner._id).select('status').lean())?.status,
        'active'
      );

      assert.equal(
        await AdminAuditLog.countDocuments({
          action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED,
          entityId: String(owner._id),
        }),
        1
      );

      const autoActivation = await AdminAuditLog.findOne({
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED,
        entityId: String(owner._id),
      }).lean();

      assert.ok(autoActivation);

      const expectedStatusActivity = {
        created: false,
        before: 'new',
        after: 'active',
        actorName: admin.name,
        reason: PHARMACY_OWNER_AUTO_ACTIVATION_REASON,
        createdAt: autoActivation.createdAt.toISOString(),
      };

      assert.deepEqual(
        (
          await getAdminPharmacyOwnerDetailService(
            String(owner._id),
            authorization
          )
        ).statusActivity,

        expectedStatusActivity
      );

      // A registration snapshot imported after activation must not replace
      // the recorded transition, even when its audit timestamp is newer.
      await appendAdminAuditLog({
        actorUserId: String(owner._id),
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_ACCOUNT_CREATED,
        section: 'pharmacyOwners',
        entityType: 'pharmacyOwner',
        entityId: String(owner._id),
        entityLabel: owner.name,
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: String(owner._id),
        before: {},
        after: { status: 'new' },
        changedFields: ['status'],
        requestId: `owner-late-registration-${new Types.ObjectId().toHexString()}`,
      });

      // Later account-name and pharmacy changes cannot rewrite the owner event.
      await User.updateOne(
        { _id: admin._id },
        { $set: { name: 'Renamed administrator' } }
      );

      await updatePharmacyStatusByAdminService(
        String(secondPharmacy._id),

        {
          status: 'active',
          reason: 'Verified and approved',
          expectedRevision: secondPharmacy.updatedAt.toISOString(),
        },

        String(admin._id),
        `owner-auto-second-${new Types.ObjectId().toHexString()}`
      );

      assert.equal(
        await AdminAuditLog.countDocuments({
          action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED,
          entityId: String(owner._id),
        }),
        1
      );

      assert.deepEqual(
        (
          await getAdminPharmacyOwnerDetailService(
            String(owner._id),
            authorization
          )
        ).statusActivity,

        expectedStatusActivity
      );
    } finally {
      try {
        await cleanupUsersAndOwnerData(createdUserIds);
      } finally {
        await mongoose.disconnect();
      }
    }
  }
);

//===============================================================

test('new pharmacy owner can authenticate', { skip: shouldSkip }, async () => {
  await mongoose.connect(getTestMongoUri());

  const createdUserIds: Types.ObjectId[] = [];

  try {
    const { user: owner, identity } = await createUser(
      'pharmacy',
      'new',
      'new-owner-login'
    );

    createdUserIds.push(owner._id);

    const auth = await loginUserService({
      email: identity.email,
      password: TEST_PASSWORD,
      application: 'pharmacy',
    });

    assert.equal(auth.user.role, 'pharmacy');
    assert.equal(auth.user.status, 'new');
  } finally {
    try {
      await cleanupUsersAndOwnerData(createdUserIds);
    } finally {
      await mongoose.disconnect();
    }
  }
});

//===============================================================

test(
  'owner with active order cannot be blocked; after orders clear blocking revokes sessions and cascades to every pharmacy while reactivation leaves pharmacies blocked',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const createdUserIds: Types.ObjectId[] = [];

    try {
      const { user: owner, identity: ownerIdentity } = await createUser(
        'pharmacy',
        'active',
        'owner-manual-lifecycle'
      );

      createdUserIds.push(owner._id);

      const { user: admin } = await createUser(
        'admin',
        'active',
        'owner-manual-lifecycle-admin'
      );

      createdUserIds.push(admin._id);

      const { user: client } = await createUser(
        'client',
        'active',
        'owner-manual-lifecycle-client'
      );

      createdUserIds.push(client._id);

      const [
        firstPharmacy,
        secondPharmacy,
        previouslyBlocked,
        legacyBlocked,
        unattributedBlocked,
      ] = await Pharmacy.create([
        {
          ownerId: owner._id,
          managerUserIds: [],
          documents: [],
          name: 'Owner lifecycle active pharmacy',
          status: 'active',
        },
        {
          ownerId: owner._id,
          managerUserIds: [],
          documents: [],
          name: 'Owner lifecycle moderation pharmacy',
          status: 'on_moderation',
        },
        {
          ownerId: owner._id,
          managerUserIds: [],
          documents: [],
          name: 'Previously owner-deactivated pharmacy',
          status: 'blocked',
          blockSource: 'owner_deactivated',
          statusReason: 'Previous owner decision',
        },
        {
          ownerId: owner._id,
          managerUserIds: [],
          documents: [],
          name: 'Legacy owner-deactivated pharmacy',
          status: 'blocked',
        },
        {
          ownerId: owner._id,
          managerUserIds: [],
          documents: [],
          name: 'Legacy pharmacy without blocking history',
          status: 'blocked',
        },
      ]);

      await appendAdminAuditLog({
        actorUserId: String(owner._id),
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_STATUS_CHANGED,
        section: 'pharmacies',
        entityType: 'pharmacy',
        entityId: String(legacyBlocked._id),
        entityLabel: legacyBlocked.name,
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: String(owner._id),
        before: { status: 'active' },
        after: { status: 'blocked' },
        changedFields: ['status'],
        requestId: `legacy-owner-block-${new Types.ObjectId().toHexString()}`,
      });

      const auth = await loginUserService({
        email: ownerIdentity.email,
        password: TEST_PASSWORD,
        application: 'pharmacy',
      });

      const activeSession = await Session.findOne({
        userId: owner._id,
        revokedAt: undefined,
      });

      assert.ok(activeSession);

      const order = await createActiveOrder(
        secondPharmacy._id,
        client._id,
        'in_progress'
      );

      await assert.rejects(
        () =>
          updatePharmacyOwnerStatusByAdminService(
            String(owner._id),
            { status: 'blocked', reason: 'Compliance review.' },
            String(admin._id),
            `owner-block-guard-${new Types.ObjectId().toHexString()}`
          ),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === PHARMACY_OWNER_LIFECYCLE_ERROR_CODES.HAS_ACTIVE_ORDERS
      );

      assert.equal(
        (await User.findById(owner._id).select('status').lean())?.status,
        'active'
      );

      assert.equal(
        (await Pharmacy.findById(firstPharmacy._id).select('status').lean())
          ?.status,
        'active'
      );

      assert.equal(
        (await Session.findById(activeSession._id).lean())?.revokedAt,
        undefined
      );

      await Order.deleteOne({ _id: order._id });

      const blockRequestId = `owner-block-${new Types.ObjectId().toHexString()}`;

      const blocked = await updatePharmacyOwnerStatusByAdminService(
        String(owner._id),
        { status: 'blocked', reason: '  Compliance review.  ' },

        String(admin._id),
        blockRequestId
      );

      assert.equal(blocked.status, 'blocked');
      assert.equal(blocked.blockedPharmacies, 2);

      const [blockedOwner, linkedPharmacies, revokedSession] =
        await Promise.all([
          User.findById(owner._id).select('status').lean(),

          Pharmacy.find({ ownerId: owner._id })
            .select('status blockSource statusReason')
            .sort({ _id: 1 })
            .lean(),

          Session.findById(activeSession._id).lean(),
        ]);

      assert.equal(blockedOwner?.status, 'blocked');

      assert.deepEqual(
        linkedPharmacies.map((pharmacy) => pharmacy.status),
        ['blocked', 'blocked', 'blocked', 'blocked', 'blocked']
      );

      const byId = new Map(
        linkedPharmacies.map((pharmacy) => [String(pharmacy._id), pharmacy])
      );

      for (const pharmacy of [firstPharmacy, secondPharmacy]) {
        assert.equal(
          byId.get(String(pharmacy._id))?.blockSource,
          'admin_blocked'
        );
      }

      assert.equal(
        byId.get(String(previouslyBlocked._id))?.blockSource,
        'owner_deactivated'
      );

      assert.equal(
        byId.get(String(previouslyBlocked._id))?.statusReason,
        'Previous owner decision'
      );

      assert.equal(byId.get(String(legacyBlocked._id))?.blockSource, undefined);

      assert.equal(
        byId.get(String(unattributedBlocked._id))?.blockSource,
        undefined
      );

      const cascadeAudits = await AdminAuditLog.find({
        requestId: blockRequestId,
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_STATUS_CHANGED,
      }).lean();

      assert.deepEqual(
        cascadeAudits.map((audit) => audit.entityId).sort(),
        [String(firstPharmacy._id), String(secondPharmacy._id)].sort()
      );

      for (const audit of cascadeAudits) {
        assert.equal(audit.before?.blockSource, null);

        assert.equal(
          audit.before?.status,

          audit.entityId === String(firstPharmacy._id)
            ? 'active'
            : 'on_moderation'
        );

        assert.equal(audit.after?.status, 'blocked');
        assert.equal(audit.after?.blockSource, 'admin_blocked');
        assert.deepEqual(audit.changedFields, ['blockSource', 'status']);
      }

      const ownerBlockAudit = await AdminAuditLog.findOne({
        requestId: blockRequestId,
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED,
      }).lean();

      assert.equal(ownerBlockAudit?.reason, 'Compliance review.');

      const registry = await listAdminPharmacyOwnerPharmaciesService(
        String(owner._id),
        adminPharmacyOwnerPharmaciesQuerySchema.parse({ page: 1, perPage: 20 })
      );

      assert.equal(registry.total, 5);
      assert.ok(registry.items.every((item) => item.status === 'blocked'));
      assert.equal(registry.statistics.blocked, 5);

      const authorization = {
        userId: String(admin._id),
        status: 'active' as const,
        isPlatformOwner: true,
        permissions: [],
      };

      // The actual Admin read services must reflect a committed lifecycle
      // change immediately, independently of any preceding UI snapshot.
      const [refreshedDetail, refreshedSessions, refreshedActivity] =
        await Promise.all([
          getAdminPharmacyOwnerDetailService(String(owner._id), authorization),
          listAdminPharmacyOwnerSessionsService(String(owner._id)),

          listAdminPharmacyOwnerActivityService(
            String(owner._id),

            adminPharmacyOwnerActivityQuerySchema.parse({
              page: 1,
              perPage: 20,
              action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED,
            })
          ),
        ]);

      assert.equal(refreshedDetail.status, 'blocked');
      assert.ok(ownerBlockAudit);

      assert.deepEqual(refreshedDetail.statusActivity, {
        created: false,
        before: 'active',
        after: 'blocked',
        actorName: admin.name,
        reason: 'Compliance review.',
        createdAt: ownerBlockAudit.createdAt.toISOString(),
      });

      assert.equal(refreshedDetail.overviewStatistics.pharmacies, 5);

      assert.equal(
        refreshedSessions.sessions.find(
          (session) => session.id === String(activeSession._id)
        )?.revokedReason,
        'user_blocked'
      );

      assert.ok(
        refreshedActivity.items.some(
          (item) =>
            item.requestId === blockRequestId && item.statusAfter === 'blocked'
        )
      );

      const registryById = new Map(
        registry.items.map((item) => [item.id, item])
      );

      assert.equal(
        registryById.get(String(firstPharmacy._id))?.blockSource,
        'admin_blocked'
      );

      assert.equal(
        registryById.get(String(previouslyBlocked._id))?.blockSource,
        'owner_deactivated'
      );

      assert.equal(
        registryById.get(String(legacyBlocked._id))?.blockSource,
        'owner_deactivated'
      );

      assert.equal(
        registryById.get(String(unattributedBlocked._id))?.blockSource,
        undefined
      );

      assert.equal(
        (
          await Pharmacy.findById(legacyBlocked._id)
            .select('blockSource')
            .lean()
        )?.blockSource,

        undefined
      );

      await assert.rejects(
        () =>
          updatePharmacyOwnerStatusByAdminService(
            String(owner._id),
            { status: 'blocked', reason: 'Repeated block' },
            String(admin._id),
            `owner-repeat-block-${new Types.ObjectId().toHexString()}`
          ),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === PHARMACY_OWNER_LIFECYCLE_ERROR_CODES.INVALID_TRANSITION
      );

      assert.ok(revokedSession?.revokedAt);
      assert.equal(revokedSession?.revokedReason, 'user_blocked');

      await assert.rejects(
        () =>
          loginUserService({
            email: ownerIdentity.email,
            password: TEST_PASSWORD,
            application: 'pharmacy',
          }),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === AUTH_ERROR_CODES.USER_BLOCKED
      );

      const reactivationRequestId = `owner-reactivate-${new Types.ObjectId().toHexString()}`;

      const reactivated = await updatePharmacyOwnerStatusByAdminService(
        String(owner._id),

        {
          status: 'active',
          reasonCode: 'issue_resolved',
          reason: 'Compliance review completed.',
        },

        String(admin._id),
        reactivationRequestId
      );

      assert.equal(reactivated.status, 'active');
      assert.equal(reactivated.blockedPharmacies, 0);

      const activeDetail = await getAdminPharmacyOwnerDetailService(
        String(owner._id),
        authorization
      );

      assert.equal(activeDetail.status, 'active');
      assert.equal(activeDetail.overviewStatistics.pharmacies, 5);

      const reactivatedRegistry = await listAdminPharmacyOwnerPharmaciesService(
        String(owner._id),
        adminPharmacyOwnerPharmaciesQuerySchema.parse({ page: 1, perPage: 20 })
      );

      assert.equal(reactivatedRegistry.statistics.blocked, 5);

      const sessionsAfterReactivation =
        await listAdminPharmacyOwnerSessionsService(String(owner._id));

      assert.equal(
        sessionsAfterReactivation.sessions.find(
          (session) => session.id === String(activeSession._id)
        )?.revokedReason,
        'user_blocked'
      );

      assert.equal(
        (await User.findById(owner._id).select('status').lean())?.status,
        'active'
      );

      assert.deepEqual(
        (
          await Pharmacy.find({ ownerId: owner._id })
            .select('status')
            .sort({ _id: 1 })
            .lean()
        ).map((pharmacy) => pharmacy.status),

        ['blocked', 'blocked', 'blocked', 'blocked', 'blocked']
      );

      const reactivatedPharmacies = await Pharmacy.find({ ownerId: owner._id })
        .select('status blockSource statusReason')
        .sort({ _id: 1 })
        .lean();

      assert.deepEqual(reactivatedPharmacies, linkedPharmacies);

      const ownerReactivationAudit = await AdminAuditLog.findOne({
        requestId: reactivationRequestId,
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED,
      }).lean();

      assert.equal(
        ownerReactivationAudit?.reason,
        'issue_resolved: Compliance review completed.'
      );

      assert.ok(ownerReactivationAudit);

      const reactivatedDetail = await getAdminPharmacyOwnerDetailService(
        String(owner._id),
        authorization
      );

      assert.equal(reactivatedDetail.status, 'active');

      assert.deepEqual(reactivatedDetail.statusActivity, {
        created: false,
        before: 'blocked',
        after: 'active',
        actorName: admin.name,
        reason: ownerReactivationAudit.reason,
        createdAt: ownerReactivationAudit.createdAt.toISOString(),
      });

      assert.equal(
        await AdminAuditLog.countDocuments({
          requestId: reactivationRequestId,
          action: ADMIN_AUDIT_ACTIONS.PHARMACY_STATUS_CHANGED,
        }),
        0
      );

      // The initial login result is deliberately referenced so the compiler
      // verifies the new-owner/active-owner auth result remains a valid shape.
      assert.equal(auth.user.id, String(owner._id));
    } finally {
      try {
        await cleanupUsersAndOwnerData(createdUserIds);
      } finally {
        await mongoose.disconnect();
      }
    }
  }
);

//===============================================================

test(
  'client lifecycle revokes sessions, preserves unfinished orders, rejects stale revisions and Walk-in mutations',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const ids: Types.ObjectId[] = [];

    try {
      const { user: admin } = await createUser(
        'admin',
        'active',
        'client-lifecycle-admin'
      );

      ids.push(admin._id);

      const { user: owner } = await createUser(
        'pharmacy',
        'active',
        'client-lifecycle-owner'
      );

      ids.push(owner._id);

      const { user: client, identity } = await createUser(
        'client',
        'active',
        'client-lifecycle'
      );

      ids.push(client._id);

      const pharmacy = await Pharmacy.create({
        ownerId: owner._id,
        name: 'Client lifecycle pharmacy',
        status: 'active',
      });

      const { user: walkIn } = await createUser(
        'client',
        'active',
        'client-lifecycle-walk-in'
      );

      ids.push(walkIn._id);
      walkIn.isDefaultPharmacyClient = true;
      walkIn.defaultClientPharmacyId = pharmacy._id;

      await walkIn.save();

      const order = await createActiveOrder(
        pharmacy._id,
        client._id,
        'in_progress'
      );

      const credentials = {
        email: identity.email,
        password: TEST_PASSWORD,
        application: 'client' as const,
      };

      const first = await loginUserService(credentials);

      await loginUserService(credentials);

      const sessions = await Session.find({ userId: client._id });

      assert.equal(sessions.length, 2);

      const block = {
        status: 'blocked' as const,
        expectedRevision: client.updatedAt.toISOString(),
        reasonCode: 'policy_violation' as const,
        explanation: '',
      };

      const mutate = (
        id: string,
        payload: Parameters<typeof updateAdminClientStatusService>[1]
      ) =>
        updateAdminClientStatusService(
          id,
          payload,
          String(admin._id),
          `client-status-${new Types.ObjectId()}`
        );

      await assert.rejects(
        mutate(String(walkIn._id), {
          ...block,
          expectedRevision: walkIn.updatedAt.toISOString(),
        })
      );

      await mutate(String(client._id).toUpperCase(), block);

      const blocked = await User.findById(client._id);

      assert.equal(blocked?.status, 'blocked');
      assert.equal(blocked?.statusReason, 'Violation of platform rules');

      assert.equal(
        await Session.countDocuments({
          userId: client._id,
          revokedReason: 'user_blocked',
        }),
        2
      );

      assert.equal((await Order.findById(order._id))?.status, 'in_progress');

      await assert.rejects(loginUserService(credentials));

      await assert.rejects(
        refreshAuthSessionService(first.tokens.refreshToken)
      );

      await assert.rejects(mutate(String(client._id), block));

      await mutate(String(client._id).toUpperCase(), {
        status: 'active',
        expectedRevision: blocked!.updatedAt.toISOString(),
        reasonCode: 'issue_resolved',
        explanation: '',
      });

      assert.equal((await User.findById(client._id))?.status, 'active');

      for (const revoked of sessions)
        await assert.rejects(
          assertActiveSessionService(String(revoked._id), String(client._id))
        );

      await assert.rejects(
        refreshAuthSessionService(first.tokens.refreshToken)
      );

      await loginUserService(credentials);

      assert.equal(
        await Session.countDocuments({
          userId: client._id,
          revokedAt: undefined,
        }),
        1
      );

      assert.equal(
        await AdminAuditLog.countDocuments({
          entityId: String(client._id),
          scopeEntityId: String(client._id),
          action: ADMIN_AUDIT_ACTIONS.CLIENT_STATUS_CHANGED,
        }),
        2
      );

      assert.equal((await Order.findById(order._id))?.status, 'in_progress');
    } finally {
      try {
        await cleanupUsersAndOwnerData(ids);
      } finally {
        await mongoose.disconnect();
      }
    }
  }
);
