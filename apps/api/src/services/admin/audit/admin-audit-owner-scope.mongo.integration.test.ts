import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import test from 'node:test';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import mongoose, { Types } from 'mongoose';

import { app } from '../../../app';
import { env } from '../../../config/env';

import { signToken } from '../../../utils/auth/jwt';
import { hashPassword } from '../../../utils/auth/password';
import { getBusinessCalendarDate } from '../../../utils/dates/date-range';

import type {
  AdminAuditListResponseDto,
  AdminAuditActorsResponseDto,
} from '../../../types/admin/audit/admin-audit';

import { ADMIN_PERMISSIONS } from '../../../constants/admin/access/admin-permissions';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
} from '../../../constants/admin/audit/admin-audit';

import { AdminAuditLog } from '../../../models/audit/adminAuditLog.model';
import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { AdminAccess } from '../../../models/admin/access/adminAccess.model';

import { PharmacyPosition } from '../../../models/settings/pharmacy-position.model';
import { Position } from '../../../models/settings/position.model';

import { User } from '../../../models/accounts/user.model';
import { Session } from '../../../models/accounts/session.model';

import {
  createOwnerPositionService,
  updateOwnerPositionService,
  deleteOwnerPositionService,
  listOwnerPositionsService,
} from '../../owners/owner-position.service';

import {
  getOwnerAuditLogService,
  listOwnerAuditActorsService,
  listOwnerAuditLogsService,
} from '../../owners/owner-audit-read.service';

import { updateUserProfileService } from '../../auth/auth-profile.service';

import { appendAdminAuditLog } from './admin-audit-write.service';
import { listAdminAuditActorsService } from './admin-audit-actors.service';

import {
  getAdminAuditLogService,
  listAdminAuditLogsService,
} from './admin-audit-read.service';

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

async function cleanup(userIds: readonly Types.ObjectId[]): Promise<void> {
  const ownerIds = userIds.map(String);

  await Promise.all([
    AdminAuditLog.deleteMany({
      $or: [
        { actorUserId: { $in: userIds } },
        { entityId: { $in: ownerIds } },
        { scopeEntityId: { $in: ownerIds } },
      ],
    }),

    Pharmacy.deleteMany({ ownerId: { $in: userIds } }),
  ]);

  await User.deleteMany({ _id: { $in: userIds } });
}

//===============================================================

test(
  'owner profile changes are globally visible, owner-scoped, and actor options only include users with audit rows',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const ownerIdentity = uniqueIdentity('audit-owner-scope');
    const nextOwnerIdentity = uniqueIdentity('audit-owner-scope-next');
    const adminIdentity = uniqueIdentity('audit-owner-scope-admin');
    const clientIdentity = uniqueIdentity('audit-owner-scope-client');

    // Preallocate fixture IDs so failed inserts cannot bypass cleanup.
    const ownerId = new Types.ObjectId();
    const adminId = new Types.ObjectId();
    const clientId = new Types.ObjectId();
    const foreignOwnerId = new Types.ObjectId();
    const adminSessionId = new Types.ObjectId();

    try {
      // Sequential writes avoid racing an unfinished insert against cleanup.
      const owner = await User.create({
        _id: ownerId,
        name: 'Owner Before',
        email: ownerIdentity.email,
        phone: ownerIdentity.phone,
        password: await hashPassword(TEST_PASSWORD),
        role: 'pharmacy',
        status: 'active',
      });

      const admin = await User.create({
        _id: adminId,
        name: 'Audit Admin',
        email: adminIdentity.email,
        phone: adminIdentity.phone,
        password: await hashPassword(TEST_PASSWORD),
        role: 'admin',
        status: 'active',
      });

      const client = await User.create({
        _id: clientId,
        name: 'Audit Client',
        ...clientIdentity,
        password: await hashPassword(TEST_PASSWORD),
        role: 'client',
        status: 'active',
      });

      const pharmacy = await Pharmacy.create({
        ownerId: owner._id,
        managerUserIds: [],
        documents: [],
        name: 'Owner scoped pharmacy',
        status: 'new',
      });

      const profileRequestId = `owner-profile-${new Types.ObjectId().toHexString()}`;

      const updated = await updateUserProfileService(
        String(owner._id),
        {
          name: 'Owner After',
          phone: nextOwnerIdentity.phone,
          address: '12 Owner Street, Odesa',
          pictureUrl: 'https://example.com/owner-profile.png',
          expectedRevision: owner.updatedAt.toISOString(),
        },

        profileRequestId
      );

      const firstActivity = await listAdminAuditLogsService({
        page: 1,
        perPage: 20,
        actorUserId: String(ownerId),
      });

      assert.equal(firstActivity.total, 1);
      assert.equal(firstActivity.items.length, 1);

      const combined = firstActivity.items[0];

      assert.ok(combined);

      assert.equal(
        combined.action,
        ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED
      );

      assert.equal(combined.requestId, profileRequestId);

      assert.deepEqual(combined.changedFields, [
        'address',
        'name',
        'phone',
        'profilePhotoChanged',
      ]);

      const details = await getAdminAuditLogService(combined.id);

      assert.deepEqual(details.before, {
        address: null,
        name: 'Owner Before',
        phone: ownerIdentity.phone,
        profilePhotoChanged: false,
      });

      assert.deepEqual(details.after, {
        address: '12 Owner Street, Odesa',
        name: 'Owner After',
        phone: nextOwnerIdentity.phone,
        profilePhotoChanged: true,
      });

      assert.doesNotMatch(
        JSON.stringify(details),
        /owner-profile\.png|pictureUrl/i
      );

      // A later independent photo operation still has its own audit entry.
      const photoRequestId = `owner-photo-${new Types.ObjectId().toHexString()}`;

      const updatedPhoto = await updateUserProfileService(
        String(ownerId),
        {
          pictureUrl: 'https://example.com/owner-profile-next.png',
          expectedRevision: updated.revision,
        },
        photoRequestId
      );

      // A no-op creates no additional event.
      await updateUserProfileService(
        String(ownerId),
        {
          pictureUrl: 'https://example.com/owner-profile-next.png',
          expectedRevision: updatedPhoto.revision,
        },
        `owner-noop-${new Types.ObjectId().toHexString()}`
      );

      const globalActivity = await listAdminAuditLogsService({
        page: 1,
        perPage: 20,
        actorUserId: String(owner._id),
      });

      assert.deepEqual(
        new Set(globalActivity.items.map((item) => item.action)),

        new Set([
          ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED,
          ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PHOTO_UPDATED,
        ])
      );

      const ownerActivity = await listAdminAuditLogsService({
        page: 1,
        perPage: 20,
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
        scopeEntityId: String(owner._id),
      });

      assert.equal(ownerActivity.total, 2);

      assert.equal(
        ownerActivity.items.every(
          (item) =>
            item.scopeEntityType === ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER &&
            item.scopeEntityId === String(owner._id)
        ),
        true
      );

      const ownerActorActivity = await listAdminAuditLogsService({
        page: 1,
        perPage: 20,
        actorType: 'pharmacyOwner',
        actorUserId: String(owner._id),
      });

      const groupedAdminActivity = await listAdminAuditLogsService({
        page: 1,
        perPage: 20,
        actorType: 'pharmacyEmployee',
        actorUserId: String(ownerId),
      });

      assert.equal(groupedAdminActivity.total, 2);

      const employeeActorActivity = await listAdminAuditLogsService({
        page: 1,
        perPage: 20,
        actorType: 'employee',
        actorUserId: String(owner._id),
      });

      assert.equal(ownerActorActivity.total, 2);
      assert.equal(employeeActorActivity.total, 0);

      const groupedOwnerActivity = await listOwnerAuditLogsService(
        String(owner._id),
        {
          page: 1,
          perPage: 20,
          actorType: 'pharmacyEmployee',
          actorUserId: String(owner._id),
        }
      );

      assert.equal(groupedOwnerActivity.total, 2);

      const storedOwnerLogs = await AdminAuditLog.find({
        actorUserId: owner._id,
      })
        .select('action before after changedFields requestId')
        .lean<
          Array<{
            action: string;
            before: Record<string, unknown>;
            after: Record<string, unknown>;
            changedFields: string[];
            requestId: string;
          }>
        >();

      const photoLog = storedOwnerLogs.find(
        (log) => log.action === ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PHOTO_UPDATED
      );

      assert.equal(storedOwnerLogs.length, 2);
      assert.ok(photoLog);
      assert.equal(photoLog.requestId, photoRequestId);
      assert.deepEqual(photoLog.before, { profilePhotoChanged: false });
      assert.deepEqual(photoLog.after, { profilePhotoChanged: true });
      assert.deepEqual(photoLog.changedFields, ['profilePhotoChanged']);
      assert.doesNotMatch(JSON.stringify(photoLog), /example\.com|pictureUrl/i);

      const actors = await listAdminAuditActorsService();

      const ownerActor = actors.items.find(
        (item) => item.id === String(owner._id)
      );

      const adminActor = actors.items.find(
        (item) => item.id === String(admin._id)
      );

      assert.equal(ownerActor?.actorType, 'pharmacyOwner');
      assert.equal(ownerActor?.role, 'pharmacy');
      assert.equal(adminActor, undefined);

      assert.equal(
        actors.items.some((actor) => actor.id === String(clientId)),
        false
      );

      const scopedActors = await listAdminAuditActorsService({
        ownerId: String(ownerId),
      });

      assert.deepEqual(
        scopedActors.items.map((actor) => actor.id),
        [String(ownerId)]
      );

      await appendAdminAuditLog({
        actorUserId: String(clientId),
        action: ADMIN_AUDIT_ACTIONS.ORDER_STATUS_CHANGED,
        section: 'orders',
        entityType: ADMIN_AUDIT_ENTITY_TYPES.ORDER,
        entityId: new Types.ObjectId().toHexString(),
        entityLabel: 'Audit fixture order',
        before: { status: 'new' },
        after: { status: 'rejected' },
        changedFields: ['status'],
        requestId: new Types.ObjectId().toHexString(),
      });

      const withClient = await listAdminAuditActorsService();

      const clientActor = withClient.items.find(
        (actor) => actor.id === String(clientId)
      );

      assert.equal(clientActor?.actorType, 'client');
      assert.equal(clientActor?.name, client.name);
      assert.equal(clientActor?.email, '');
      assert.equal(clientActor?.phone, '');

      const clientActivity = await listAdminAuditLogsService({
        page: 1,
        perPage: 20,
        actorType: 'client',
        actorUserId: String(clientId),
      });

      assert.equal(clientActivity.total, 1);

      assert.equal(
        (
          await listAdminAuditActorsService({ ownerId: String(ownerId) })
        ).items.some((actor) => actor.id === String(clientId)),
        false
      );

      await User.deleteOne({ _id: clientId });

      const historical = await listAdminAuditActorsService();

      assert.equal(
        historical.items.some((actor) => actor.id === String(clientId)),
        false
      );

      assert.deepEqual(
        historical.historicalActors?.find(
          (actor) => actor.id === String(clientId)
        ),

        { id: String(clientId), name: client.name }
      );

      // Use actual registered routes, an active session and a non-platform admin.
      // Owner visibility is independent from global audit permission.
      await User.create({
        _id: foreignOwnerId,
        name: 'Foreign owner',
        ...uniqueIdentity('foreign-owner-activity'),
        password: await hashPassword(TEST_PASSWORD),
        role: 'pharmacy',
        status: 'active',
      });

      await appendAdminAuditLog({
        actorUserId: String(adminId),
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_STATUS_CHANGED,
        section: 'pharmacyOwners',
        entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
        entityId: String(foreignOwnerId),
        entityLabel: 'Foreign owner',
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
        scopeEntityId: String(foreignOwnerId),
        before: { status: 'new' },
        after: { status: 'active' },
        changedFields: ['status'],
        requestId: String(new Types.ObjectId()),
      });

      await appendAdminAuditLog({
        actorUserId: String(adminId),
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_STATUS_CHANGED,
        section: 'pharmacies',
        entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY,
        entityId: String(pharmacy._id),
        entityLabel: pharmacy.name,
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_OWNER,
        scopeEntityId: String(ownerId),
        before: { status: 'new' },
        after: { status: 'active' },
        changedFields: ['status'],
        requestId: String(new Types.ObjectId()),
      });

      const pharmacyLog = await AdminAuditLog.findOne({
        entityId: String(pharmacy._id),
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_STATUS_CHANGED,
      }).lean();

      assert.ok(pharmacyLog);

      const foreignLog = await AdminAuditLog.findOne({
        scopeEntityId: String(foreignOwnerId),
      }).lean();

      assert.ok(foreignLog);

      const ownLog = ownerActivity.items[0];

      assert.ok(ownLog);

      const now = new Date();

      await AdminAccess.collection.insertOne({
        userId: adminId,
        status: 'active',
        isPlatformOwner: false,
        permissions: [ADMIN_PERMISSIONS.pharmacyOwners.view],
        createdAt: now,
        updatedAt: now,
      });

      await Session.collection.insertOne({
        _id: adminSessionId,
        userId: adminId,
        refreshTokenHash: String(new Types.ObjectId()),
        roleAtLogin: 'admin',
        expiresAt: new Date(now.getTime() + 3600000),
        absoluteExpiresAt: new Date(now.getTime() + 3600000),
        lastUsedAt: now,
        createdAt: now,
        updatedAt: now,
      });

      const server = app.listen(0, '127.0.0.1');

      try {
        await once(server, 'listening');

        const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

        const bearer = signToken({
          userId: String(adminId),
          role: 'admin',
          sessionId: String(adminSessionId),
        });

        const request = (path: string, method = 'GET') =>
          fetch(origin + path, {
            method,

            headers: {
              Authorization: `Bearer ${bearer}`,

              ...(method === 'PATCH'
                ? {
                    Origin: env.TRUSTED_APP_ORIGINS[0]!,
                    'Content-Type': 'application/json',
                  }
                : {}),
            },

            ...(method === 'PATCH'
              ? {
                  body: JSON.stringify({
                    status: 'blocked',
                    reason: 'Access denied fixture',
                  }),
                }
              : {}),
          });

        const ownerPath = `/admin/pharmacy-owners/${ownerId}`;
        const ownerResponse = await request(ownerPath);

        assert.equal(ownerResponse.status, 200);

        const { data: ownerData } = (await ownerResponse.json()) as {
          data: {
            overviewStatistics: unknown;
            tabCounts: Record<string, unknown>;
            statusActivity: unknown;
          };
        };

        assert.deepEqual(ownerData.overviewStatistics, {});
        assert.equal(ownerData.statusActivity, null);

        const foreignDetailResponse = await request(
          `/admin/pharmacy-owners/${foreignOwnerId}`
        );

        assert.equal(foreignDetailResponse.status, 200);

        const { data: foreignDetail } =
          (await foreignDetailResponse.json()) as {
            data: {
              statusActivity: {
                created: boolean;
                before: string;
                after: string;
                actorName: string;
              };
            };
          };

        assert.equal(foreignDetail.statusActivity.created, false);
        assert.equal(foreignDetail.statusActivity.before, 'new');
        assert.equal(foreignDetail.statusActivity.after, 'active');
        assert.equal(foreignDetail.statusActivity.actorName, admin.name);
        assert.ok(!('pharmacyStatistics' in ownerData));
        assert.ok(!('pharmacies' in ownerData.tabCounts));

        await AdminAccess.updateOne(
          { userId: adminId },
          {
            $set: {
              permissions: [
                ADMIN_PERMISSIONS.pharmacyOwners.view,
                ADMIN_PERMISSIONS.pharmacies.view,
                ADMIN_PERMISSIONS.orders.view,
              ],
            },
          }
        );

        const permittedResponse = await request(ownerPath);

        assert.equal(permittedResponse.status, 200);

        const { data: permittedData } = (await permittedResponse.json()) as {
          data: {
            overviewStatistics: unknown;
            tabCounts: Record<string, unknown>;
          };
        };

        assert.deepEqual(permittedData.overviewStatistics, {
          pharmacies: 1,
          orders: { count: 0, amount: 0 },
        });

        assert.equal(permittedData.tabCounts.pharmacies, 1);

        await AdminAccess.updateOne(
          { userId: adminId },
          { $set: { permissions: [ADMIN_PERMISSIONS.pharmacyOwners.view] } }
        );

        const path = `/admin/pharmacy-owners/${ownerId}/activity`;
        const listResponse = await request(path);

        assert.equal(listResponse.status, 200);

        const { data: list } = (await listResponse.json()) as {
          data: AdminAuditListResponseDto;
        };

        assert.equal(list.total, 2);

        assert.deepEqual(
          new Set(list.items.map((row) => row.id)),
          new Set(ownerActivity.items.map((row) => row.id))
        );

        assert.deepEqual(list.availableActions, [
          ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED,
        ]);

        const filtered = await request(
          `${path}?action=pharmacyOwner.photo.updated&actorUserId=${ownerId}`
        );

        assert.equal(filtered.status, 200);

        assert.equal(
          ((await filtered.json()) as { data: AdminAuditListResponseDto }).data
            .total,
          2
        );

        const nextPage = await request(`${path}?page=2&perPage=20`);

        assert.equal(nextPage.status, 200);

        const { data: empty } = (await nextPage.json()) as {
          data: AdminAuditListResponseDto;
        };

        assert.equal(empty.total, 2);
        assert.deepEqual(empty.items, []);

        const actorResponse = await request(`${path}/actors`);

        assert.equal(actorResponse.status, 200);

        const { data: scoped } = (await actorResponse.json()) as {
          data: AdminAuditActorsResponseDto;
        };

        assert.deepEqual(
          scoped.items.map((actor) => actor.id),
          [String(ownerId)]
        );

        const detailPath = `${path}/${ownLog.id}`;

        assert.equal((await request(detailPath)).status, 200);
        assert.equal((await request(`${path}/${foreignLog._id}`)).status, 404);
        assert.equal((await request(`${path}/${pharmacyLog._id}`)).status, 404);

        const privateAction = await request(
          `${path}?action=order.comment.created`
        );

        assert.equal(privateAction.status, 200);

        assert.equal(
          ((await privateAction.json()) as { data: AdminAuditListResponseDto })
            .data.total,
          0
        );

        assert.equal(
          (
            await request(
              `/admin/pharmacy-owners/${foreignOwnerId}/activity/${ownLog.id}`
            )
          ).status,
          404
        );

        for (const query of [
          `scopeEntityId=${foreignOwnerId}`,
          `ownerUserId=${foreignOwnerId}`,
          `orderId=${foreignLog._id}`,
          'section=orders',
        ]) {
          assert.equal((await request(`${path}?${query}`)).status, 400);
        }

        for (const endpoint of [
          `/admin/products?ownerId=${ownerId}`,
          `/admin/clients?ownerId=${ownerId}`,
          `/admin/orders?scope=owner&scopeId=${ownerId}`,
          `/admin/product-requests?ownerId=${ownerId}`,
        ]) {
          assert.equal((await request(endpoint)).status, 403);
        }

        assert.equal((await request('/admin/audit')).status, 403);
        assert.equal((await request('/admin/audit/actors')).status, 403);
        assert.equal((await request(`/admin/audit/${ownLog.id}`)).status, 403);

        // Historical writer pairs must be read as one logical change before
        // counting, filtering, or paging. The immutable originals remain intact.
        const historicalBase = {
          actorUserId: ownerId,
          actorNameSnapshot: 'Owner After',
          section: 'pharmacyOwners',
          entityType: 'pharmacyOwner',
          entityId: String(ownerId),
          entityLabelSnapshot: 'Owner After',
          scopeEntityType: 'pharmacyOwner',
          scopeEntityId: String(ownerId),
        } as const;

        const registrationRequest = `legacy-registration-${new Types.ObjectId()}`;
        const legacyProfileRequest = `legacy-profile-${new Types.ObjectId()}`;
        const separateRequest = `independent-${new Types.ObjectId()}`;
        const registrationId = new Types.ObjectId();
        const registrationDocsId = new Types.ObjectId();
        const foreignDocsId = new Types.ObjectId();
        const early = new Date(Date.now() - 2 * 86_400_000);
        const late = new Date(Date.now() - 86_400_000);

        const account = {
          ...historicalBase,
          action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_ACCOUNT_CREATED,
          before: {},
          after: { status: 'new', name: 'Owner Before' },
          changedFields: ['status', 'name'],
          requestId: registrationRequest,
          createdAt: early,
        };

        const documents = {
          ...historicalBase,

          action:
            ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_REGISTRATION_DOCUMENTS_ATTACHED,

          before: { documentCount: 0 },
          after: { registrationDocuments: ['license.pdf'], documentCount: 1 },
          changedFields: ['registrationDocuments', 'documentCount'],
          requestId: registrationRequest,
          createdAt: late,
        };

        const profile = {
          ...historicalBase,

          action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED,
          before: { name: 'Old' },
          after: { name: 'New' },
          changedFields: ['name'],
          requestId: legacyProfileRequest,
          createdAt: early,
        };

        const photo = {
          ...historicalBase,

          action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PHOTO_UPDATED,
          before: { profilePhotoChanged: false },
          after: { profilePhotoChanged: true },
          changedFields: ['profilePhotoChanged'],
          requestId: legacyProfileRequest,
          createdAt: late,
        };

        await AdminAuditLog.create([
          { ...account, _id: registrationId },
          { ...documents, _id: registrationDocsId },

          {
            ...documents,
            _id: foreignDocsId,
            entityId: String(foreignOwnerId),
            scopeEntityId: String(foreignOwnerId),
          },

          profile,
          photo,

          { ...profile, requestId: separateRequest },
          { ...photo, actorUserId: adminId, requestId: separateRequest },

          ...Array.from({ length: 20 }, () => ({
            ...historicalBase,
            entityType: 'pharmacyOwnerDocument',
            entityId: String(new Types.ObjectId()),
            action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_DOCUMENT_UPLOADED,
            before: {},
            after: { name: 'later.pdf' },
            changedFields: ['name'],
            requestId: registrationRequest,
            createdAt: late,
          })),
        ]);

        const registrationQuery = {
          page: 1,
          perPage: 20,
          requestId: registrationRequest,
        } as const;

        const ownerScope = { ownerId: String(ownerId) };

        const firstPage = await listAdminAuditLogsService(
          registrationQuery,
          ownerScope,
          false,
          false
        );

        const secondPage = await listAdminAuditLogsService(
          { ...registrationQuery, page: 2 },
          ownerScope,
          false,
          false
        );

        assert.equal(firstPage.total, 21);
        assert.equal(secondPage.total, 21);
        assert.equal(firstPage.totalPages, 2);
        assert.equal(firstPage.items.length, 20);

        assert.deepEqual(
          secondPage.items.map((item) => item.id),
          [String(registrationId)]
        );

        assert.equal(
          new Set(
            [...firstPage.items, ...secondPage.items].map((item) => item.id)
          ).size,
          21
        );

        assert.equal(
          (await listAdminAuditLogsService(registrationQuery)).total,
          22
        );

        assert.equal(
          await AdminAuditLog.countDocuments({
            requestId: registrationRequest,
          }),
          23
        );

        for (const action of [account.action, documents.action]) {
          const response = await request(`${path}?action=${action}`);

          assert.equal(response.status, 200);

          const { data } = (await response.json()) as {
            data: AdminAuditListResponseDto;
          };

          assert.equal(data.total, 1);
          assert.equal(data.items[0]?.id, String(registrationId));

          assert.deepEqual(data.items[0]?.changedFields, [
            'documentCount',
            'name',
            'registrationDocuments',
            'status',
          ]);
        }

        const earlyDay = getBusinessCalendarDate(early);

        assert.ok(earlyDay);

        const dateFiltered = await listAdminAuditLogsService(
          {
            ...registrationQuery,
            dateFrom: earlyDay,
            dateTo: earlyDay,
          },
          ownerScope,
          false,
          false
        );

        assert.equal(dateFiltered.total, 1);
        assert.equal(dateFiltered.items[0]?.id, String(registrationId));

        const mergedDetails = await getAdminAuditLogService(
          String(registrationId),
          ownerScope,
          false,
          false
        );

        assert.deepEqual(mergedDetails.after.registrationDocuments, [
          'license.pdf',
        ]);

        assert.equal(mergedDetails.after.documentCount, 1);
        assert.equal(mergedDetails.after.status, 'new');

        const legacyDetails = await getAdminAuditLogService(
          String(registrationDocsId),
          ownerScope,
          false,
          false
        );

        assert.deepEqual(legacyDetails, {
          ...mergedDetails,
          id: String(registrationDocsId),
        });

        assert.deepEqual(
          await getAdminAuditLogService(String(registrationDocsId)),
          legacyDetails
        );

        assert.equal((await request(`${path}/${foreignDocsId}`)).status, 404);

        const profileList = await listAdminAuditLogsService(
          {
            ...registrationQuery,
            requestId: legacyProfileRequest,
          },

          ownerScope,
          false,
          false
        );

        assert.equal(profileList.total, 1);

        assert.deepEqual(profileList.items[0]?.changedFields, [
          'name',
          'profilePhotoChanged',
        ]);

        assert.equal(
          (
            await listAdminAuditLogsService(
              {
                ...registrationQuery,
                requestId: separateRequest,
              },

              ownerScope,
              false,
              false
            )
          ).total,
          2
        );

        // Removing edit rights must block a submission with the same session.
        const statusPath = `/admin/pharmacy-owners/${ownerId}/status`;

        assert.equal((await request(statusPath, 'PATCH')).status, 403);

        await AdminAccess.updateOne(
          { userId: adminId },
          {
            $set: {
              permissions: [
                ADMIN_PERMISSIONS.pharmacyOwners.view,
                ADMIN_PERMISSIONS.pharmacyOwners.edit,
              ],
            },
          }
        );

        await AdminAccess.updateOne(
          { userId: adminId },
          {
            $set: { permissions: [ADMIN_PERMISSIONS.pharmacyOwners.view] },
          }
        );

        assert.equal((await request(statusPath, 'PATCH')).status, 403);
        assert.equal((await User.findById(ownerId).lean())?.status, 'active');

        // Revocation of view permission invalidates all three scoped endpoints.
        await AdminAccess.updateOne(
          { userId: adminId },
          { $set: { permissions: [] } }
        );

        for (const endpoint of [
          ownerPath,
          path,
          `${path}/actors`,
          detailPath,
        ]) {
          assert.equal((await request(endpoint)).status, 403);
        }
      } finally {
        await new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve()))
        );
      }
    } finally {
      try {
        await Promise.all([
          Session.deleteOne({ _id: adminSessionId }),
          AdminAccess.deleteOne({ userId: adminId }),
        ]);

        await cleanup([ownerId, adminId, clientId, foreignOwnerId]);
      } finally {
        await mongoose.disconnect();
      }
    }
  }
);

//===============================================================

test(
  'owner activity list, details and actors share tenant and visibility constraints',
  { skip: shouldSkip },

  async (context) => {
    context.after(() => mongoose.disconnect());

    await mongoose.connect(getTestMongoUri());

    const ownerId = new Types.ObjectId();
    const foreignId = new Types.ObjectId();
    const adminId = new Types.ObjectId();
    const deletedPharmacyId = new Types.ObjectId();
    const deletedRequestId = new Types.ObjectId();
    const ownLogId = new Types.ObjectId();
    const foreignLogId = new Types.ObjectId();
    const privateLogId = new Types.ObjectId();
    const requestLogId = new Types.ObjectId();
    const legacyLogId = new Types.ObjectId();
    const currentPharmacyId = new Types.ObjectId();

    try {
      for (const id of [ownerId, foreignId, adminId]) {
        await User.create({
          _id: id,
          name: 'Audit Fixture',

          ...uniqueIdentity('owner-activity'),

          password: await hashPassword(TEST_PASSWORD),
          role: id.equals(adminId) ? 'admin' : 'pharmacy',
          status: 'active',

          ...(id.equals(adminId)
            ? { pictureUrl: `/api/media/${adminId}/large` }
            : {}),
        });
      }

      await Pharmacy.create({
        _id: currentPharmacyId,
        ownerId,
        managerUserIds: [foreignId],
        documents: [],
        name: 'Owner activity pharmacy',
        status: 'new',
      });

      const common = {
        actorUserId: adminId,
        actorNameSnapshot: 'Audit Admin',
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: String(ownerId),
        entityType: 'pharmacy',
        entityId: String(deletedPharmacyId),
        entityLabelSnapshot: 'Deleted pharmacy',
        action: 'pharmacy.deleted',
        section: 'pharmacies',
        before: { exists: true, 'payment.iban': 'hidden' },
        after: { exists: false },
        changedFields: ['exists', 'payment.iban'],
        requestId: String(new Types.ObjectId()),
      };

      await AdminAuditLog.create([
        { ...common, _id: ownLogId },
        { ...common, _id: foreignLogId, scopeEntityId: String(foreignId) },
        {
          ...common,

          _id: privateLogId,
          entityType: 'pharmacyOwnerComment',
          action: 'pharmacyOwner.comment.created',
          section: 'pharmacyOwners',
          actorUserId: foreignId,
        },
        {
          ...common,

          _id: requestLogId,
          entityType: 'productRequest',
          entityId: String(deletedRequestId),
          action: 'productRequest.deleted',
          section: 'productRequests',
        },
        {
          ...common,

          _id: legacyLogId,
          scopeEntityType: undefined,
          scopeEntityId: undefined,
          entityId: String(currentPharmacyId),
          action: 'pharmacy.created',
          before: {},
          after: { exists: true, status: 'new' },
          changedFields: ['exists', 'status'],
        },
      ]);

      const query = { page: 1, perPage: 20 } as const;
      const result = await listOwnerAuditLogsService(String(ownerId), query);

      assert.equal(result.total, 3);

      assert.deepEqual(
        new Set(result.items.map((item) => item.id)),
        new Set([String(ownLogId), String(requestLogId), String(legacyLogId)])
      );

      const pharmacyActivity = await listOwnerAuditLogsService(
        String(ownerId),
        { ...query, pharmacyId: String(currentPharmacyId) }
      );

      assert.equal(pharmacyActivity.total, 1);
      assert.equal(pharmacyActivity.items[0]?.id, String(legacyLogId));
      assert.deepEqual(pharmacyActivity.availableSections, ['pharmacies']);

      await assert.rejects(
        () =>
          listOwnerAuditLogsService(String(foreignId), {
            ...query,
            pharmacyId: String(currentPharmacyId),
          }),

        { status: 404 }
      );

      await assert.rejects(
        () =>
          getOwnerAuditLogService(String(foreignId), String(legacyLogId), {}),
        { status: 404 }
      );

      const details = await getOwnerAuditLogService(
        String(ownerId),
        String(ownLogId),
        {}
      );

      assert.deepEqual(details.changedFields, ['exists']);
      assert.equal(details.before['payment.iban'], undefined);

      for (const id of [foreignLogId, privateLogId]) {
        await assert.rejects(
          () => getOwnerAuditLogService(String(ownerId), String(id), {}),
          { status: 404 }
        );
      }

      const scoped = await listOwnerAuditLogsService(String(ownerId), {
        ...query,
        productRequestId: String(deletedRequestId),
      });

      assert.equal(scoped.total, 1);

      const foreign = await listOwnerAuditLogsService(String(foreignId), query);

      assert.equal(foreign.total, 1);
      assert.equal(foreign.items[0]?.id, String(foreignLogId));

      const actors = await listOwnerAuditActorsService(String(ownerId), {});

      assert.deepEqual(
        actors.items.map((actor) => actor.id),
        [String(adminId)]
      );

      assert.equal('email' in actors.items[0], false);
      assert.equal(actors.items[0]?.role, 'admin');
      assert.equal(actors.items[0]?.actorType, 'employee');
      assert.equal('phone' in actors.items[0], false);
      assert.equal(actors.items[0]?.pictureUrl, `/api/media/${adminId}/large`);

      assert.equal(
        (
          await listOwnerAuditLogsService(String(ownerId), {
            ...query,
            actorType: 'employee',
            actorUserId: String(adminId),
          })
        ).total,
        3
      );

      assert.equal(
        (
          await listOwnerAuditLogsService(String(ownerId), {
            ...query,
            actorType: 'pharmacyEmployee',
          })
        ).total,
        0
      );

      assert.equal(
        (
          await listOwnerAuditLogsService(String(ownerId), {
            ...query,
            actorType: 'client',
          })
        ).total,
        0
      );

      await assert.rejects(
        () =>
          listOwnerAuditLogsService(String(ownerId), {
            ...query,
            pharmacyId: String(new Types.ObjectId()),
          }),

        { status: 404 }
      );
    } finally {
      await cleanup([ownerId, foreignId, adminId]);
    }
  }
);

//===============================================================

// Stage 14.18.285: real Mongo uniqueness, transactions, and audit visibility.
test(
  'owner positions are isolated, audited atomically and independent of pharmacies and Admin positions',
  { skip: shouldSkip },

  async (context) => {
    context.after(() => mongoose.disconnect());

    await mongoose.connect(getTestMongoUri());

    const ownerId = new Types.ObjectId();
    const foreignId = new Types.ObjectId();
    const adminId = new Types.ObjectId();
    const globalPositionId = new Types.ObjectId();
    const key = () => String(new Types.ObjectId());
    const owner = String(ownerId);
    const foreign = String(foreignId);
    const query = { page: 1, perPage: 20 } as const;

    // Unique per run, letters only, valid under the actual name contract.
    const name = `Pharmacist ${owner.slice(-12).replace(/[0-9]/g, (digit) => String.fromCharCode(97 + Number(digit)))}`;

    try {
      await Promise.all([
        PharmacyPosition.init(),
        Position.init(),
        AdminAuditLog.init(),
      ]);

      for (const id of [ownerId, foreignId, adminId]) {
        await User.create({
          _id: id,
          name: 'Positions Fixture',

          ...uniqueIdentity('owner-positions'),

          password: await hashPassword(TEST_PASSWORD),
          role: id.equals(adminId) ? 'admin' : 'pharmacy',
          status: id.equals(ownerId) ? 'new' : 'active',
        });
      }

      await Position.create({
        _id: globalPositionId,
        name,
        createdBy: adminId,
        updatedBy: adminId,
      });

      await appendAdminAuditLog({
        actorUserId: String(adminId),
        action: 'position.created',
        section: 'positions',
        entityType: 'position',
        entityId: String(globalPositionId),
        entityLabel: name,
        before: { exists: false },
        after: { exists: true, name },
        changedFields: ['exists', 'name'],
        requestId: key(),
      });

      // An audit failure rolls back the newly inserted position.
      await assert.rejects(() =>
        createOwnerPositionService(owner, { name: 'Rollback Manager' }, '')
      );

      assert.equal(
        await PharmacyPosition.countDocuments({ ownerUserId: ownerId }),
        0
      );

      const first = await createOwnerPositionService(owner, { name }, key());
      const other = await createOwnerPositionService(foreign, { name }, key());

      assert.notEqual(first.id, other.id);
      assert.deepEqual(first.usage, { employeesCount: 0, total: 0 });

      const attempts = await Promise.allSettled([
        createOwnerPositionService(owner, { name: 'Senior Pharmacist' }, key()),

        createOwnerPositionService(
          owner,
          { name: 'Senior  PHARMACIST' },
          key()
        ),
      ]);

      assert.equal(
        attempts.filter((item) => item.status === 'fulfilled').length,
        1
      );

      const rejected = attempts.find((item) => item.status === 'rejected');

      assert.equal(rejected?.reason.status, 409);

      await assert.rejects(
        () =>
          createOwnerPositionService(
            owner,
            { name: name.toUpperCase() },
            key()
          ),

        { status: 409 }
      );

      assert.equal((await listOwnerPositionsService(owner, query)).total, 2);
      assert.equal((await listOwnerPositionsService(foreign, query)).total, 1);

      const filtered = await listOwnerPositionsService(owner, {
        ...query,
        keyword: name,
        createdFrom: '2000-01-01',
        createdTo: '2099-12-31',
      });

      assert.deepEqual(
        filtered.items.map((item) => item.id),
        [first.id]
      );

      assert.ok(filtered.earliestCreatedAt);

      assert.equal(
        (await listOwnerPositionsService(owner, { ...query, perPage: 1 })).items
          .length,
        1
      );

      for (const id of [other.id, String(globalPositionId)]) {
        await assert.rejects(
          () =>
            updateOwnerPositionService(owner, id, { name: 'Manager' }, key()),
          { status: 404 }
        );

        await assert.rejects(
          () => deleteOwnerPositionService(owner, id, key()),
          { status: 404 }
        );
      }

      await assert.rejects(
        () =>
          updateOwnerPositionService(
            owner,
            first.id,
            { name: 'Senior Pharmacist' },
            key()
          ),

        { status: 409 }
      );

      await updateOwnerPositionService(
        owner,
        first.id,
        { name: 'Manager' },
        key()
      );

      await updateOwnerPositionService(
        owner,
        first.id,
        { name: 'Manager' },
        key()
      );

      await deleteOwnerPositionService(owner, first.id, key());

      const audit = await listOwnerAuditLogsService(owner, {
        ...query,
        section: 'positions',
      });

      assert.equal(audit.total, 4);

      const firstLogs = audit.items.filter((log) => log.entityId === first.id);

      assert.equal(firstLogs.length, 3);

      assert.deepEqual(
        new Set(firstLogs.map((log) => log.action)),
        new Set(['position.created', 'position.updated', 'position.deleted'])
      );

      assert.ok(firstLogs.every((log) => log.scopeEntityId === owner));

      const deleted = firstLogs.find(
        (log) => log.action === 'position.deleted'
      );

      assert.ok(deleted);

      const detail = await getOwnerAuditLogService(owner, deleted.id, {});

      assert.equal(detail.before.name, 'Manager');
      assert.equal(detail.after.exists, false);

      await assert.rejects(
        () => getOwnerAuditLogService(foreign, deleted.id, {}),
        { status: 404 }
      );

      assert.equal(
        (
          await listOwnerAuditLogsService(foreign, {
            ...query,
            section: 'positions',
          })
        ).total,
        1
      );

      assert.ok(await Position.exists({ _id: globalPositionId }));

      assert.ok(
        await PharmacyPosition.exists({ _id: other.id, ownerUserId: foreignId })
      );

      await assert.rejects(
        () => listOwnerPositionsService(String(adminId), query),
        { status: 403 }
      );

      await User.updateOne({ _id: ownerId }, { $set: { status: 'blocked' } });

      await assert.rejects(() => listOwnerPositionsService(owner, query), {
        status: 403,
      });

      await assert.rejects(
        () =>
          createOwnerPositionService(owner, { name: 'Blocked Manager' }, key()),
        { status: 403 }
      );
    } finally {
      await PharmacyPosition.deleteMany({
        ownerUserId: { $in: [ownerId, foreignId] },
      });

      await Position.deleteOne({ _id: globalPositionId });
      await cleanup([ownerId, foreignId, adminId]);
    }
  }
);
