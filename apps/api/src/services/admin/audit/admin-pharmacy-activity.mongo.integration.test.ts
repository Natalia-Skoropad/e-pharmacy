import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import { createHash } from 'node:crypto';

import {
  getBusinessCalendarDate,
  getStartOfBusinessDay,
  getEndOfBusinessDay,
} from '../../../utils/dates/date-range';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_SECTIONS,
  type AdminAuditAction,
  type AdminAuditSection,
} from '../../../constants/admin/audit/admin-audit';

import type { AdminAuditLogEntity } from '../../../types/admin/audit/admin-audit';

import { Pharmacy } from '../../../models/pharmacies/pharmacy.model';
import { User } from '../../../models/accounts/user.model';
import { AdminAuditLog } from '../../../models/audit/adminAuditLog.model';
import { AdminAuditPhoto } from '../../../models/audit/adminAuditPhoto.model';

import {
  getOwnerAuditLogService,
  getOwnerAuditPhotoService,
  listOwnerAuditLogsService,
} from '../../owners/owner-audit-read.service';

import {
  getAdminPharmacyActivityDetailsService,
  listAdminPharmacyActivityActorsService,
  listAdminPharmacyActivityService,
} from './admin-pharmacy-activity.service';

import {
  getAdminAuditLogService,
  listAdminAuditLogsService,
} from './admin-audit-read.service';

import { getAdminAuditPhotoService } from './admin-audit-photo.service';

//===============================================================

const uri = process.env.E_PHARMACY_TEST_MONGODB_URI;

//===============================================================

test(
  'Stage 14.7: same-owner pharmacies have isolated activity, facets and details while Owner Activity still sees both',
  { skip: !uri },

  async () => {
    await mongoose.connect(uri!);

    const ownerId = new Types.ObjectId();
    const pharmacyA = new Types.ObjectId();
    const pharmacyB = new Types.ObjectId();
    const reviewerId = new Types.ObjectId();
    const otherOwnerId = new Types.ObjectId();
    const legacyCommentId = new Types.ObjectId();
    const recordedIds: Types.ObjectId[] = [];

    const createLog = (payload: {
      pharmacyId?: string;
      entityType: 'pharmacy' | 'pharmacyAdminComment' | 'pharmacyOwner';
      entityId: string;
      scopeEntityType: 'pharmacyOwner' | 'pharmacy';
      scopeEntityId: string;
      action: AdminAuditAction;
      section?: AdminAuditSection;
    }): AdminAuditLogEntity & { _id: Types.ObjectId } => {
      const _id = new Types.ObjectId();

      recordedIds.push(_id);

      return {
        _id,
        actorUserId: reviewerId,
        actorNameSnapshot: 'Reviewer at the time',
        entityLabelSnapshot: payload.entityType,
        before: {},
        after: { changed: true },
        changedFields: ['changed'],
        requestId: String(_id),
        createdAt: new Date(),
        ...payload,
        section: payload.section ?? ADMIN_AUDIT_SECTIONS.PHARMACIES,
      };
    };

    try {
      await User.collection.insertMany([
        {
          _id: ownerId,
          role: 'pharmacy',
          name: 'Owner',
          email: `owner-${ownerId.toHexString()}@example.com`,

          phone: `+38050${String(
            Number.parseInt(ownerId.toHexString().slice(-6), 16) % 10_000_000
          ).padStart(7, '0')}`,

          status: 'active',
        },
        {
          _id: reviewerId,
          role: 'admin',
          name: 'Reviewer',
          email: `reviewer-${reviewerId.toHexString()}@example.com`,

          phone: `+38067${String(
            Number.parseInt(reviewerId.toHexString().slice(-6), 16) % 10_000_000
          ).padStart(7, '0')}`,

          status: 'active',
        },
      ]);

      await Pharmacy.collection.insertMany([
        { _id: pharmacyA, ownerId, name: 'A', status: 'new' },
        { _id: pharmacyB, ownerId, name: 'B', status: 'new' },
      ]);

      const auditA = createLog({
        entityType: 'pharmacy',
        entityId: String(pharmacyA),
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: String(ownerId),
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_REACTIVATION_REVIEWED,
      });

      const auditB = createLog({
        entityType: 'pharmacy',
        entityId: String(pharmacyB),
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: String(ownerId),
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_PROFILE_UPDATED,
      });

      const commentA = createLog({
        entityType: 'pharmacyAdminComment',
        entityId: String(legacyCommentId),
        scopeEntityType: 'pharmacy',
        scopeEntityId: String(pharmacyA),
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_COMMENT_CREATED,
      });

      const commentB = createLog({
        entityType: 'pharmacyAdminComment',
        entityId: String(new Types.ObjectId()),
        scopeEntityType: 'pharmacy',
        scopeEntityId: String(pharmacyB),
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_COMMENT_DELETED,
      });

      const ownerOnly = createLog({
        entityType: 'pharmacyOwner',
        entityId: String(ownerId),
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: String(ownerId),
        section: 'pharmacyOwners',
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED,
      });

      const modernA = createLog({
        pharmacyId: String(pharmacyA),
        entityType: 'pharmacyAdminComment',
        entityId: String(new Types.ObjectId()),
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: String(ownerId),
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_COMMENT_CREATED,
      });

      // Records on either side of Kyiv midnight must agree with the table date,
      // not the UTC calendar day. Use recent fixtures so TTL cannot remove them.
      const businessDay = getBusinessCalendarDate(
        new Date(Date.now() - 24 * 60 * 60 * 1000)
      )!;

      const midnight = getStartOfBusinessDay(businessDay).getTime();

      auditA.createdAt = new Date(midnight + 30 * 60 * 1000);
      commentA.createdAt = new Date(midnight - 1);
      modernA.createdAt = getEndOfBusinessDay(businessDay);

      await AdminAuditLog.collection.insertMany([
        auditA,
        auditB,
        commentA,
        commentB,
        ownerOnly,
        modernA,
      ]);

      const a = await listAdminPharmacyActivityService(String(pharmacyA), {
        page: 1,
        perPage: 20,
      });

      const b = await listAdminPharmacyActivityService(String(pharmacyB), {
        page: 1,
        perPage: 20,
      });

      assert.deepEqual(
        new Set(a.items.map((item) => item.id)),
        new Set([String(auditA._id), String(commentA._id), String(modernA._id)])
      );

      assert.deepEqual(
        new Set(b.items.map((item) => item.id)),
        new Set([String(auditB._id), String(commentB._id)])
      );

      assert.deepEqual(
        new Set(a.availableActions),

        new Set([
          ADMIN_AUDIT_ACTIONS.PHARMACY_REACTIVATION_REVIEWED,
          ADMIN_AUDIT_ACTIONS.PHARMACY_COMMENT_CREATED,
        ])
      );

      const actorsA = await listAdminPharmacyActivityActorsService(
        String(pharmacyA)
      );

      assert.deepEqual(
        actorsA.items.map((actor) => actor.id),
        [String(reviewerId)]
      );

      const secondPage = await listAdminPharmacyActivityService(
        String(pharmacyA),
        {
          page: 2,
          perPage: 20,
        }
      );

      assert.equal(secondPage.items.length, 0);
      assert.equal(secondPage.total, 3);
      assert.equal(a.total, 3);
      assert.equal(a.totalPages, 1);
      assert.equal(a.availableSections.includes('pharmacyOwners'), false);

      assert.equal(
        a.earliestCreatedAt,
        getBusinessCalendarDate(commentA.createdAt)
      );

      const dateQuery = {
        page: 1,
        perPage: 20 as const,
        dateFrom: businessDay,
        dateTo: businessDay,
      };

      const [adminDay, ownerDay, adminSettingsDay, ownerSettingsDay] =
        await Promise.all([
          listAdminPharmacyActivityService(String(pharmacyA), dateQuery),

          listOwnerAuditLogsService(String(ownerId), {
            ...dateQuery,
            pharmacyId: String(pharmacyA),
          }),

          listAdminAuditLogsService({
            ...dateQuery,
            ownerUserId: String(ownerId),
            actorUserId: String(reviewerId),
          }),

          listOwnerAuditLogsService(String(ownerId), dateQuery),
        ]);

      assert.deepEqual(
        new Set(adminDay.items.map((item) => item.id)),
        new Set([String(auditA._id), String(modernA._id)])
      );

      assert.equal(adminDay.total, 2);
      assert.equal(adminDay.earliestCreatedAt, a.earliestCreatedAt);

      assert.deepEqual(
        ownerDay.items.map((item) => item.id),
        [String(auditA._id)]
      );

      assert.equal(ownerDay.total, 1);
      assert.equal(ownerDay.earliestCreatedAt, businessDay);

      assert.deepEqual(
        new Set(adminSettingsDay.items.map((item) => item.id)),
        new Set([String(auditA._id), String(modernA._id)])
      );

      assert.equal(adminSettingsDay.total, 2);

      assert.deepEqual(
        ownerSettingsDay.items.map((item) => item.id),
        [String(auditA._id)]
      );

      assert.equal(ownerSettingsDay.total, 1);

      const filtered = await listAdminPharmacyActivityService(
        String(pharmacyA),
        {
          page: 1,
          perPage: 20,
          action: ADMIN_AUDIT_ACTIONS.PHARMACY_REACTIVATION_REVIEWED,
        }
      );

      assert.deepEqual(
        filtered.items.map((item) => item.id),
        [String(auditA._id)]
      );

      assert.equal(
        (
          await getAdminPharmacyActivityDetailsService(
            String(pharmacyA),
            String(commentA._id)
          )
        ).entityId,

        String(legacyCommentId)
      );

      await assert.rejects(
        getAdminPharmacyActivityDetailsService(
          String(pharmacyA),
          String(auditB._id)
        ),

        (error: unknown) =>
          error instanceof Error && 'status' in error && error.status === 404
      );

      await assert.rejects(
        getAdminPharmacyActivityDetailsService(
          String(pharmacyA),
          String(ownerOnly._id)
        ),

        (error: unknown) =>
          error instanceof Error && 'status' in error && error.status === 404
      );

      const ownerActivity = await listAdminAuditLogsService({
        page: 1,
        perPage: 20,
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: String(ownerId),
      });

      assert.equal(
        ownerActivity.items.some((item) => item.id === String(auditA._id)),
        true
      );

      assert.equal(
        ownerActivity.items.some((item) => item.id === String(auditB._id)),
        true
      );

      assert.equal(
        ownerActivity.items.some((item) => item.id === String(ownerOnly._id)),
        true
      );

      await assert.rejects(
        listAdminPharmacyActivityService(String(new Types.ObjectId()), {
          page: 1,
          perPage: 20,
        }),

        (error: unknown) =>
          error instanceof Error && 'status' in error && error.status === 404
      );

      // The same compact filter must retain lifecycle/document events in both
      // cabinets and in both global and entity-scoped views.
      const additional = (
        action: AdminAuditAction,
        pharmacyId: Types.ObjectId
      ) =>
        createLog({
          entityType: 'pharmacy',
          entityId: String(pharmacyId),
          scopeEntityType: 'pharmacyOwner',
          scopeEntityId: String(ownerId),
          action,
        });

      const status = additional('pharmacy.status.changed', pharmacyA);

      const docs = additional(
        'pharmacy.registrationDocuments.attached',
        pharmacyA
      );

      const created = additional('pharmacy.created', pharmacyA);

      const otherStatus = additional(
        'pharmacy.moderation.submitted',
        pharmacyB
      );

      await AdminAuditLog.collection.insertMany([
        status,
        docs,
        created,
        otherStatus,
      ]);

      for (const [action, scopedIds, globalIds] of [
        [
          'pharmacy.status.changed',
          [auditA._id, status._id],
          [auditA._id, status._id, otherStatus._id],
        ],
        ['pharmacy.profile.updated', [docs._id], [docs._id, auditB._id]],
        ['pharmacy.created', [created._id], [created._id]],
      ] as const) {
        const query = {
          page: 1,
          perPage: 20 as const,
          section: 'pharmacies' as const,
          action,
        };

        const scopedResults = await Promise.all([
          listAdminPharmacyActivityService(String(pharmacyA), query),

          listOwnerAuditLogsService(String(ownerId), {
            ...query,
            pharmacyId: String(pharmacyA),
          }),
        ]);

        const globalResults = await Promise.all([
          listAdminAuditLogsService({
            ...query,
            actorUserId: String(reviewerId),
          }),

          listOwnerAuditLogsService(String(ownerId), query),
        ]);

        for (const [results, ids] of [
          [scopedResults, scopedIds],
          [globalResults, globalIds],
        ] as const) {
          for (const result of results) {
            assert.equal(result.total, ids.length);

            assert.deepEqual(
              new Set(result.items.map((item) => item.id)),
              new Set(ids.map(String))
            );
          }
        }
      }

      // Owner account detail must match the same section and immutable scope as its list.
      assert.equal(
        (
          await getAdminAuditLogService(String(ownerOnly._id), {
            ownerId: String(ownerId),
          })
        ).id,
        String(ownerOnly._id)
      );

      await assert.rejects(
        getAdminAuditLogService(String(auditA._id), {
          ownerId: String(ownerId),
        }),
        { status: 404 }
      );

      await assert.rejects(
        getAdminAuditLogService(String(ownerOnly._id), {
          ownerId: String(otherOwnerId),
        }),
        { status: 404 }
      );

      // A historical photo may be served only after exact audience/scope authorization.
      // Reuse the existing fixture rather than adding a separate audit test file.
      const photoBytes = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2cAAAAASUVORK5CYII=',
        'base64'
      );

      const dataUrl = `data:image/png;base64,${photoBytes.toString('base64')}`;

      const fingerprint = createHash('sha256')
        .update(dataUrl)
        .digest('hex')
        .slice(0, 16);

      await AdminAuditLog.updateOne(
        { _id: auditA._id },
        {
          $set: {
            before: { photoFingerprint: fingerprint },
            after: { photoFingerprint: null },
            changedFields: ['photoFingerprint'],
          },
        }
      );

      await AdminAuditPhoto.create({
        auditLogId: auditA._id,
        side: 'before',
        mimeType: 'image/png',
        content: photoBytes,
      });

      await User.collection.insertOne({
        _id: otherOwnerId,
        role: 'pharmacy',
        name: 'Other owner',
        email: `other-${otherOwnerId}@example.com`,
        phone: `+38063${String(Number.parseInt(otherOwnerId.toHexString().slice(-6), 16) % 10_000_000).padStart(7, '0')}`,
        status: 'active',
      });

      const logId = String(auditA._id);
      const scope = { pharmacyId: String(pharmacyA) };

      const ownerDetails = await getOwnerAuditLogService(
        String(ownerId),
        logId,
        scope
      );

      assert.equal(
        ownerDetails.before.photoPreviewUrl,
        `/api/pharmacy-owners/me/activity/${logId}/photos/before?pharmacyId=${pharmacyA}`
      );

      assert.equal(ownerDetails.after.photoPreviewUrl, undefined);

      const frozen = await getOwnerAuditPhotoService(
        String(ownerId),
        logId,
        'before',
        scope
      );

      assert.equal(frozen.mimeType, 'image/png');
      assert.deepEqual(frozen.content, photoBytes);

      assert.deepEqual(
        (await getAdminAuditPhotoService(logId, 'before', String(pharmacyA)))
          .content,
        photoBytes
      );

      await assert.rejects(
        getOwnerAuditPhotoService(String(ownerId), logId, 'after', scope),
        { status: 404 }
      );

      await assert.rejects(
        getOwnerAuditPhotoService(String(ownerId), logId, 'before', {
          pharmacyId: String(pharmacyB),
        }),
        { status: 404 }
      );

      await assert.rejects(
        getOwnerAuditPhotoService(String(otherOwnerId), logId, 'before', {}),
        { status: 404 }
      );

      await assert.rejects(
        getOwnerAuditPhotoService(String(otherOwnerId), logId, 'before', scope),
        { status: 404 }
      );

      await assert.rejects(
        getOwnerAuditPhotoService(String(reviewerId), logId, 'before', {}),
        { status: 403 }
      );

      await assert.rejects(
        getOwnerAuditPhotoService(
          String(ownerId),
          String(ownerOnly._id),
          'before',
          {}
        ),
        { status: 404 }
      );

      // Legacy fallback must use matching fingerprints only, and only the current owner's data.
      await AdminAuditPhoto.deleteMany({ auditLogId: auditA._id });

      await Pharmacy.collection.updateOne(
        { _id: pharmacyA },
        { $set: { imageUrl: dataUrl } }
      );

      assert.deepEqual(
        (
          await getOwnerAuditPhotoService(
            String(ownerId),
            logId,
            'before',
            scope
          )
        ).content,
        photoBytes
      );

      await Pharmacy.collection.updateOne(
        { _id: pharmacyA },
        { $set: { ownerId: otherOwnerId } }
      );

      await assert.rejects(
        getOwnerAuditPhotoService(String(ownerId), logId, 'before', {}),
        { status: 404 }
      );

      await assert.rejects(
        getOwnerAuditPhotoService(String(otherOwnerId), logId, 'before', scope),
        { status: 404 }
      );
    } finally {
      await AdminAuditPhoto.deleteMany({ auditLogId: { $in: recordedIds } });
      await AdminAuditLog.collection.deleteMany({ _id: { $in: recordedIds } });

      await Pharmacy.collection.deleteMany({
        _id: { $in: [pharmacyA, pharmacyB] },
      });

      await User.collection.deleteMany({
        _id: { $in: [ownerId, reviewerId, otherOwnerId] },
      });

      await mongoose.disconnect();
    }
  }
);
