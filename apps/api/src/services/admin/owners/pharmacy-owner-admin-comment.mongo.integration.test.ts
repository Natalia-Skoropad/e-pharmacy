import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import { hashPassword } from '../../../utils/auth/password';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
} from '../../../constants/admin/audit/admin-audit';

import { AdminAuditLog } from '../../../models/audit/adminAuditLog.model';
import { User } from '../../../models/accounts/user.model';

import { PharmacyOwnerAdminComment } from '../../../models/admin/comments/pharmacyOwnerAdminComment.model';
import { ClientAdminComment } from '../../../models/admin/comments/clientAdminComment.model';

import {
  getAdminAuditLogService,
  listAdminAuditLogsService,
} from '../audit/admin-audit-read.service';

import { listAdminAuditActorsService } from '../audit/admin-audit-actors.service';
import { appendAdminAuditLog } from '../audit/admin-audit-write.service';

import {
  createClientAdminCommentService,
  deleteClientAdminCommentService,
  listClientAdminCommentsService,
} from '../clients/client-admin-comment.service';

import {
  createPharmacyOwnerAdminCommentService,
  deletePharmacyOwnerAdminCommentService,
  listPharmacyOwnerAdminCommentsService,
} from './pharmacy-owner-admin-comment.service';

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

  return {
    email: `${prefix}-${suffix}@example.com`,
    phone: `+380${randomInt(100_000_000, 1_000_000_000)}`,
  };
}

//===============================================================

async function createUser(
  role: 'admin' | 'pharmacy' | 'client',
  prefix: string,
  userId: Types.ObjectId
) {
  const identity = uniqueIdentity(prefix);

  return User.create({
    _id: userId,
    name: `${prefix} user`,
    email: identity.email,
    phone: identity.phone,
    password: await hashPassword(TEST_PASSWORD),
    role,
    status: 'active',
  });
}

//===============================================================

async function cleanup(userIds: readonly Types.ObjectId[]): Promise<void> {
  const stringIds = userIds.map(String);

  await Promise.all([
    PharmacyOwnerAdminComment.deleteMany({
      $or: [
        { ownerUserId: { $in: userIds } },
        { createdByAdminUserId: { $in: userIds } },
      ],
    }),

    AdminAuditLog.deleteMany({
      $or: [
        { actorUserId: { $in: userIds } },
        { scopeEntityId: { $in: stringIds } },
      ],
    }),
  ]);

  await User.deleteMany({ _id: { $in: userIds } });
}

//===============================================================

test(
  'owner admin comments are idempotent, owner-scoped, admin-visible, and delete audit preserves author/deleter/text',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    // Allocate IDs first so cleanup also works if a fixture creation fails.
    const userIds = {
      ownerA: new Types.ObjectId(),
      ownerB: new Types.ObjectId(),
      creator: new Types.ObjectId(),
      deleter: new Types.ObjectId(),
    };

    const trackedUsers = Object.values(userIds);

    try {
      await PharmacyOwnerAdminComment.syncIndexes();

      // Sequential setup prevents unfinished fixture writes racing with cleanup.
      const ownerA = await createUser(
        'pharmacy',
        'owner-comment-a',
        userIds.ownerA
      );

      const ownerB = await createUser(
        'pharmacy',
        'owner-comment-b',
        userIds.ownerB
      );

      const creator = await createUser(
        'admin',
        'owner-comment-creator',
        userIds.creator
      );

      const deleter = await createUser(
        'admin',
        'owner-comment-deleter',
        userIds.deleter
      );

      const clientRequestId = randomUUID();
      const text = 'Internal verification note for this pharmacy owner.';

      const first = await createPharmacyOwnerAdminCommentService(
        String(ownerA._id),
        String(creator._id),
        { text, clientRequestId },
        randomUUID()
      );

      const replay = await createPharmacyOwnerAdminCommentService(
        String(ownerA._id),
        String(creator._id),
        { text, clientRequestId },
        randomUUID()
      );

      assert.equal(replay.id, first.id);

      assert.equal(
        await PharmacyOwnerAdminComment.countDocuments({
          ownerUserId: ownerA._id,
        }),
        1
      );

      assert.equal(
        await AdminAuditLog.countDocuments({
          action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_COMMENT_CREATED,
          entityId: first.id,
        }),
        1
      );

      const ownerAComments = await listPharmacyOwnerAdminCommentsService(
        String(ownerA._id)
      );

      const ownerBComments = await listPharmacyOwnerAdminCommentsService(
        String(ownerB._id)
      );

      assert.equal(ownerAComments.length, 1);
      assert.equal(ownerAComments[0]?.text, text);
      assert.equal(ownerAComments[0]?.id, first.id);
      assert.equal(ownerAComments[0]?.author.userId, String(creator._id));
      assert.deepEqual(ownerBComments, []);

      await assert.rejects(() =>
        deletePharmacyOwnerAdminCommentService(
          String(ownerB._id),
          first.id,
          String(deleter._id),
          randomUUID()
        )
      );

      assert.equal(
        await PharmacyOwnerAdminComment.countDocuments({ _id: first.id }),
        1
      );

      await deletePharmacyOwnerAdminCommentService(
        String(ownerA._id),
        first.id,
        String(deleter._id),
        randomUUID()
      );

      assert.equal(
        await PharmacyOwnerAdminComment.countDocuments({ _id: first.id }),
        0
      );

      // Read-only retry after a confirmed DELETE sees the new list without
      // needing to repeat the mutation or produce an additional audit record.
      assert.deepEqual(
        await listPharmacyOwnerAdminCommentsService(String(ownerA._id)),
        []
      );

      assert.deepEqual(
        await listPharmacyOwnerAdminCommentsService(String(ownerB._id)),
        []
      );

      assert.equal(
        await AdminAuditLog.countDocuments({
          action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_COMMENT_DELETED,
          entityId: first.id,
        }),
        1
      );

      const deletedAudit = await AdminAuditLog.findOne({
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_COMMENT_DELETED,
        entityId: first.id,
      })
        .select(
          'actorUserId entityType scopeEntityType scopeEntityId before after'
        )

        .lean<{
          actorUserId: Types.ObjectId;
          entityType: string;
          scopeEntityType?: string;
          scopeEntityId?: string;
          before: Record<string, unknown>;
          after: Record<string, unknown>;
        } | null>();

      assert.ok(deletedAudit);
      assert.equal(String(deletedAudit.actorUserId), String(deleter._id));

      assert.equal(
        deletedAudit.entityType,
        ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER_COMMENT
      );

      assert.equal(
        deletedAudit.scopeEntityType,
        ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER
      );

      assert.equal(deletedAudit.scopeEntityId, String(ownerA._id));
      assert.equal(deletedAudit.before.text, text);

      assert.equal(
        deletedAudit.before.createdByAdminUserId,
        String(creator._id)
      );

      assert.deepEqual(deletedAudit.after, { exists: false });
    } finally {
      try {
        await cleanup(trackedUsers);
      } finally {
        await mongoose.disconnect();
      }
    }
  }
);

//===============================================================

test(
  'Admin client comments are independent, idempotent and scoped to the exact client',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const clientA = new Types.ObjectId();
    const clientB = new Types.ObjectId();
    const adminId = new Types.ObjectId();
    const ownerId = new Types.ObjectId();
    const trackedUsers = [clientA, clientB, adminId, ownerId];

    try {
      await ClientAdminComment.syncIndexes();
      await createUser('client', 'admin-note-client-a', clientA);
      await createUser('client', 'admin-note-client-b', clientB);
      await createUser('admin', 'admin-client-note-author', adminId);
      await createUser('pharmacy', 'admin-client-note-owner', ownerId);

      const input = {
        text: 'Private Admin client note',
        clientRequestId: randomUUID(),
      };

      const first = await createClientAdminCommentService(
        String(clientA).toUpperCase(),
        String(adminId),
        input,
        randomUUID()
      );

      const replay = await createClientAdminCommentService(
        String(clientA),
        String(adminId),
        input,
        randomUUID()
      );

      assert.equal(first.id, replay.id);

      const uppercaseReplay = await createClientAdminCommentService(
        String(clientA).toUpperCase(),
        String(adminId),
        input,
        randomUUID()
      );

      assert.equal(first.id, uppercaseReplay.id);

      await assert.rejects(
        () =>
          createClientAdminCommentService(
            String(clientA),
            String(adminId),
            { ...input, text: 'Different text' },
            randomUUID()
          ),

        { status: 409 }
      );

      await assert.rejects(
        () =>
          deleteClientAdminCommentService(
            String(clientA),
            first.id,
            String(ownerId),
            randomUUID()
          ),

        { status: 403 }
      );

      assert.equal(
        (await listClientAdminCommentsService(String(clientA))).length,
        1
      );

      assert.deepEqual(
        await listClientAdminCommentsService(String(clientB)),
        []
      );

      await assert.rejects(
        () =>
          createClientAdminCommentService(
            String(clientB),
            String(adminId),
            input,
            randomUUID()
          ),

        { status: 409 }
      );

      await assert.rejects(
        () =>
          createClientAdminCommentService(
            String(clientA),
            String(ownerId),
            input,
            randomUUID()
          ),

        { status: 403 }
      );

      await assert.rejects(
        () =>
          deleteClientAdminCommentService(
            String(clientB),
            first.id,
            String(adminId),
            randomUUID()
          ),

        { status: 404 }
      );

      assert.equal(
        await ClientAdminComment.countDocuments({ _id: first.id }),
        1
      );

      await deleteClientAdminCommentService(
        String(clientA).toUpperCase(),
        first.id,
        String(adminId),
        randomUUID()
      );

      assert.deepEqual(
        await listClientAdminCommentsService(String(clientA)),
        []
      );

      const audit = await AdminAuditLog.find({
        entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT_ADMIN_COMMENT,
        entityId: first.id,
        scopeEntityId: String(clientA),
      }).lean();

      assert.equal(audit.length, 2);

      assert.deepEqual(
        new Set(audit.map((row) => row.action)),

        new Set([
          ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_CREATED,
          ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_DELETED,
        ])
      );

      for (const row of audit) {
        assert.equal(row.scopeEntityType, ADMIN_AUDIT_ENTITY_TYPES.CLIENT);

        assert.equal(
          (row.action.endsWith('.created') ? row.after : row.before).text,
          input.text
        );

        await assert.rejects(() => getAdminAuditLogService(String(row._id)), {
          status: 404,
        });
      }

      // 16.12.2: exercise real Mongo list/facets, actors and direct detail reads.
      const scope = { clientId: String(clientA) };
      const otherScope = { clientId: String(clientB) };

      const query = { page: 1, perPage: 20 } satisfies Parameters<
        typeof listAdminAuditLogsService
      >[0];

      const accountRequest = randomUUID();

      await appendAdminAuditLog({
        actorUserId: String(clientA),
        action: ADMIN_AUDIT_ACTIONS.CLIENT_PROFILE_UPDATED,
        section: 'clients',
        entityType: 'client',
        entityId: String(clientA),
        entityLabel: 'Client A',
        scopeEntityType: 'client',
        scopeEntityId: String(clientA),
        before: { name: 'Before' },
        after: { name: 'After' },
        changedFields: ['name'],
        requestId: accountRequest,
      });

      const privateRequest = randomUUID();

      await appendAdminAuditLog({
        actorUserId: String(ownerId),
        action: ADMIN_AUDIT_ACTIONS.CLIENT_COMMENT_CREATED,
        section: 'clients',
        entityType: 'clientComment',
        entityId: String(clientA),
        entityLabel: 'Private Pharmacy note',
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: String(ownerId),
        before: { exists: false },

        after: {
          exists: true,
          clientId: String(clientA),
          ownerUserId: String(ownerId),
          text: 'Owner-only note',
        },

        changedFields: ['exists', 'clientId', 'ownerUserId', 'text'],
        requestId: privateRequest,
      });

      const privateRow = await AdminAuditLog.findOne({
        requestId: privateRequest,
      }).orFail();

      const accountRow = await AdminAuditLog.findOne({
        requestId: accountRequest,
      }).orFail();

      // Simulate a malformed historical record with conflicting client identities.
      const malformed = await AdminAuditLog.create({
        actorUserId: ownerId,
        actorNameSnapshot: 'Historical actor',
        action: ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_CREATED,
        section: 'clients',
        entityType: 'clientAdminComment',
        entityId: String(new Types.ObjectId()),
        entityLabelSnapshot: 'Malformed comment',
        scopeEntityType: 'client',
        scopeEntityId: String(clientA),
        before: { exists: false },

        after: {
          exists: true,
          clientId: String(clientB),
          text: 'Must never be exposed',
        },

        changedFields: ['exists', 'clientId', 'text'],
        requestId: randomUUID(),
      });

      for (const target of [scope, otherScope]) {
        await assert.rejects(
          () => getAdminAuditLogService(String(malformed._id), target),
          { status: 404 }
        );
      }

      await assert.rejects(
        () =>
          getAdminAuditLogService(String(malformed._id), undefined, true, true),
        { status: 404 }
      );

      // A partially mislabeled historical row must not escape the Clients
      // visibility gate just because its action and entity look unrelated.
      for (const markers of [
        { section: 'clients' as const },
        {
          section: 'products' as const,
          scopeEntityType: 'client' as const,
          scopeEntityId: String(clientA),
        },
      ]) {
        const requestId = randomUUID();

        const mislabeled = await AdminAuditLog.create({
          actorUserId: ownerId,
          actorNameSnapshot: 'Historical actor',
          action: ADMIN_AUDIT_ACTIONS.PRODUCT_UPDATED,
          entityType: 'product',
          entityId: String(new Types.ObjectId()),
          entityLabelSnapshot: 'Mislabeled private data',
          before: {},
          after: { text: 'Must never be exposed' },
          changedFields: ['text'],
          requestId,
          ...markers,
        });

        for (const includeClients of [false, true]) {
          assert.equal(
            (
              await listAdminAuditLogsService(
                { ...query, requestId },
                undefined,
                true,
                includeClients
              )
            ).total,
            0
          );

          await assert.rejects(
            () =>
              getAdminAuditLogService(
                String(mislabeled._id),
                undefined,
                true,
                includeClients
              ),

            { status: 404 }
          );
        }
      }

      const list = await listAdminAuditLogsService(query, scope);

      assert.equal(list.total, 3);

      const uppercaseScope = { clientId: String(clientA).toUpperCase() };

      assert.deepEqual(
        await listAdminAuditLogsService(query, uppercaseScope),
        list
      );

      assert.deepEqual(
        (await listAdminAuditActorsService(uppercaseScope)).items
          .map((actor) => actor.id)
          .sort(),

        (await listAdminAuditActorsService(scope)).items
          .map((actor) => actor.id)
          .sort()
      );

      assert.equal(list.availableActions.length, 3);
      assert.deepEqual(list.availableSections, ['clients']);

      assert.equal(
        (await listAdminAuditLogsService(query, otherScope)).total,
        0
      );

      assert.equal(
        (
          await listAdminAuditLogsService(
            { ...query, action: 'client.comment.created' },
            scope
          )
        ).total,
        0
      );

      assert.equal(
        (
          await listAdminAuditLogsService(
            { ...query, actorUserId: String(clientA) },
            scope
          )
        ).total,
        1
      );

      const actors = await listAdminAuditActorsService(scope);

      assert.deepEqual(
        new Set(actors.items.map((actor) => actor.id)),
        new Set([String(clientA), String(adminId)])
      );

      assert.equal(
        actors.items.find((actor) => actor.id === String(clientA))?.email,
        ''
      );

      assert.deepEqual(
        (await listAdminAuditActorsService(otherScope)).items,
        []
      );

      for (const row of audit) {
        const details = await getAdminAuditLogService(String(row._id), scope);

        assert.deepEqual(
          await getAdminAuditLogService(String(row._id), uppercaseScope),
          details
        );

        assert.equal(
          (row.action.endsWith('.created') ? details.after : details.before)
            .text,
          input.text
        );

        await assert.rejects(
          () => getAdminAuditLogService(String(row._id), otherScope),
          { status: 404 }
        );

        assert.equal(
          (
            await getAdminAuditLogService(
              String(row._id),
              undefined,
              true,
              true
            )
          ).id,
          String(row._id)
        );
      }

      await assert.rejects(
        () => getAdminAuditLogService(String(privateRow._id), scope),
        { status: 404 }
      );

      await assert.rejects(
        () =>
          getAdminAuditLogService(
            String(privateRow._id),
            undefined,
            true,
            true
          ),

        { status: 404 }
      );

      await assert.rejects(
        () => getAdminAuditLogService(String(accountRow._id)),
        { status: 404 }
      );

      assert.equal(
        (await getAdminAuditLogService(String(accountRow._id), scope)).after
          .name,
        'After'
      );

      assert.equal(
        (
          await listAdminAuditLogsService({
            ...query,
            requestId: accountRequest,
          })
        ).total,
        0
      );

      assert.equal(
        (
          await listAdminAuditLogsService(
            { ...query, requestId: accountRequest },
            undefined,
            true,
            true
          )
        ).total,
        1
      );

      assert.equal(
        (
          await listAdminAuditLogsService(
            { ...query, requestId: privateRequest },
            undefined,
            true,
            true
          )
        ).total,
        0
      );

      assert.equal(
        (await listAdminAuditActorsService()).items.some(
          (actor) => actor.id === String(clientA)
        ),
        false
      );

      assert.equal(
        (await listAdminAuditActorsService(undefined, true, true)).items.some(
          (actor) => actor.id === String(clientA)
        ),
        true
      );
    } finally {
      try {
        await ClientAdminComment.deleteMany({
          clientId: { $in: trackedUsers },
        });

        await cleanup(trackedUsers);
      } finally {
        await mongoose.disconnect();
      }
    }
  }
);
