import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
} from '../../constants/admin/audit/admin-audit';

import { USER_ROLES } from '../../constants/auth/auth';

import { AdminAuditLog } from '../../models/audit/adminAuditLog.model';
import { User } from '../../models/accounts/user.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { OwnerProductSelection } from '../../models/catalog/ownerProductSelection.model';
import { PharmacyNote } from '../../models/pharmacies/pharmacyNote.model';

import { ownerAuditListQuerySchema } from '../../schemas/owners/owner-audit.schema';

import {
  createOwnerProductNoteService,
  deleteOwnerProductNoteService,
  getOwnerProductNotesService,
} from '../products/owner-product-note.service';

import { getAdminAuditLogService } from '../admin/audit/admin-audit-read.service';

import {
  getOwnerAuditLogService,
  listOwnerAuditActorsService,
  listOwnerAuditLogsService,
} from '../owners/owner-audit-read.service';

import { seedIntegrationPharmacyActors } from '../__tests__/fixtures/pharmacy-integration-actors.helper';

import {
  createClientCardNoteService,
  deleteClientCardNoteService,
  getClientCardNotesService,
} from './client-note.service';

//===============================================================

const uri = process.env.E_PHARMACY_TEST_MONGODB_URI;

//===============================================================

test(
  'client comments can be created/deleted and are audited without exposing private text',
  { skip: !uri },

  async () => {
    await mongoose.connect(uri!);
    const ownerId = new Types.ObjectId();
    const otherOwnerId = new Types.ObjectId();
    const pharmacyId = new Types.ObjectId();
    const siblingPharmacyId = new Types.ObjectId();
    const foreignPharmacyId = new Types.ObjectId();
    const clientId = new Types.ObjectId();
    const productId = new Types.ObjectId();
    const testPhone = `+38050${String(Number.parseInt(clientId.toHexString().slice(-6), 16) % 10000000).padStart(7, '0')}`;
    const actor = { id: String(ownerId), role: USER_ROLES.PHARMACY };
    const otherActor = { id: String(otherOwnerId), role: USER_ROLES.PHARMACY };

    try {
      await seedIntegrationPharmacyActors([ownerId, otherOwnerId]);

      await Pharmacy.create([
        {
          _id: pharmacyId,
          ownerId,
          name: 'Comments integration pharmacy',
          status: 'active',
          documents: [],
        },
        {
          _id: siblingPharmacyId,
          ownerId,
          name: 'Same-owner sibling pharmacy',
          status: 'active',
          documents: [],
        },
        {
          _id: foreignPharmacyId,
          ownerId: otherOwnerId,
          name: 'Foreign-owner pharmacy',
          status: 'active',
          documents: [],
        },
      ]);

      await User.create({
        _id: clientId,
        name: 'Walk-in client',
        email: `client-note-${clientId}@example.com`,
        phone: testPhone,
        password: 'test-password-hash',
        role: USER_ROLES.CLIENT,
        status: 'active',
        isDefaultPharmacyClient: true,
        defaultClientPharmacyId: pharmacyId,
      });

      const key = randomUUID();

      const text =
        'Private client information — never include in the activity log';

      const created = await createClientCardNoteService(
        actor,
        String(clientId),
        { text, clientRequestId: key }
      );

      const replay = await createClientCardNoteService(
        actor,
        String(clientId),
        { text, clientRequestId: key }
      );

      assert.equal(created.note.id, replay.note.id);

      const listed = await getClientCardNotesService(
        actor,
        String(clientId),
        1,
        10
      );

      assert.equal(listed.total, 1);
      assert.equal(listed.items[0]?.text, text);

      // The client comment belongs to the owner, not to the pharmacy containing
      // the walk-in profile or the currently selected pharmacy.
      const persisted = await PharmacyNote.findById(created.note.id).lean();

      assert.equal(String(persisted?.ownerId), String(ownerId));
      assert.equal(persisted?.pharmacyId, undefined);

      await assert.rejects(
        getClientCardNotesService(otherActor, String(clientId), 1, 10),

        (error: unknown) => (error as { status?: number }).status === 404
      );

      await deleteClientCardNoteService(
        actor,
        String(clientId),
        created.note.id
      );

      const after = await getClientCardNotesService(
        actor,
        String(clientId),
        1,
        10
      );

      assert.equal(after.total, 0);

      const audit = await AdminAuditLog.find({
        entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT_COMMENT,
        entityId: created.note.id,
        scopeEntityId: String(ownerId),
      }).lean();

      assert.deepEqual(
        new Set(audit.map((row) => row.action)),

        new Set([
          ADMIN_AUDIT_ACTIONS.CLIENT_COMMENT_CREATED,
          ADMIN_AUDIT_ACTIONS.CLIENT_COMMENT_DELETED,
        ])
      );

      for (const row of audit) {
        await assert.rejects(() => getAdminAuditLogService(String(row._id)), {
          status: 404,
        });

        const own = await getOwnerAuditLogService(
          String(ownerId),
          String(row._id),
          { clientId: String(clientId) }
        );

        assert.equal(
          (row.action.endsWith('.created') ? own.after : own.before).text,
          text
        );

        assert.equal(own.changedFields.includes('exists'), false);

        await assert.rejects(
          () =>
            getOwnerAuditLogService(String(otherOwnerId), String(row._id), {}),
          { status: 404 }
        );

        assert.equal(row.pharmacyId, undefined);
        assert.equal(row.section, 'clients');
      }

      // The same private audit contract applies to own-product comments.
      await OwnerProductSelection.create({ ownerId, productId });

      const productInput = {
        text: 'Private product note',
        clientRequestId: randomUUID(),
      };

      const product = await createOwnerProductNoteService(
        actor,
        String(productId),
        productInput
      );

      const productReplay = await createOwnerProductNoteService(
        actor,
        String(productId),
        productInput
      );

      assert.equal(productReplay.note.id, product.note.id);

      await deleteOwnerProductNoteService(
        actor,
        String(productId),
        product.note.id
      );

      const productAudit = await AdminAuditLog.find({
        entityType: ADMIN_AUDIT_ENTITY_TYPES.OWN_PRODUCT_COMMENT,
        entityId: product.note.id,
        scopeEntityId: String(ownerId),
      }).lean();
      assert.equal(productAudit.length, 2);

      assert.deepEqual(
        new Set(productAudit.map((row) => row.action)),

        new Set([
          ADMIN_AUDIT_ACTIONS.OWN_PRODUCT_COMMENT_CREATED,
          ADMIN_AUDIT_ACTIONS.OWN_PRODUCT_COMMENT_DELETED,
        ])
      );

      for (const row of productAudit) {
        const detail = await getOwnerAuditLogService(
          String(ownerId),
          String(row._id),
          { productId: String(productId) }
        );

        assert.equal(
          (row.action.endsWith('.created') ? detail.after : detail.before).text,
          productInput.text
        );

        await assert.rejects(() => getAdminAuditLogService(String(row._id)), {
          status: 404,
        });

        await assert.rejects(
          () =>
            getOwnerAuditLogService(String(ownerId), String(row._id), {
              clientId: String(clientId),
            }),
          { status: 404 }
        );

        await assert.rejects(
          () =>
            getOwnerAuditLogService(String(otherOwnerId), String(row._id), {}),
          { status: 404 }
        );
      }

      // Product-note authorization denies an unselected product with 403;
      // client-note authorization hides unrelated clients with 404.
      await assert.rejects(
        () => getOwnerProductNotesService(otherActor, String(productId), 1, 10),
        { status: 403 }
      );

      // Changed by and the audit list use the same exact scope as comments.
      for (const { scope, deniedStatus } of [
        { scope: { clientId: String(clientId) }, deniedStatus: 404 },
        { scope: { productId: String(productId) }, deniedStatus: 403 },
      ]) {
        const authors = await listOwnerAuditActorsService(
          String(ownerId),
          scope
        );

        assert.deepEqual(
          authors.items.map((item) => item.id),
          [String(ownerId)]
        );

        const matching = await listOwnerAuditLogsService(
          String(ownerId),

          ownerAuditListQuerySchema.parse({
            ...scope,
            actorUserId: String(ownerId),
          })
        );

        assert.equal(matching.total, 2);

        const unmatched = await listOwnerAuditLogsService(
          String(ownerId),

          ownerAuditListQuerySchema.parse({
            ...scope,
            actorUserId: String(otherOwnerId),
          })
        );

        assert.equal(unmatched.total, 0);

        await assert.rejects(
          () => listOwnerAuditActorsService(String(otherOwnerId), scope),
          { status: deniedStatus }
        );

        await assert.rejects(
          () =>
            listOwnerAuditLogsService(
              String(otherOwnerId),
              ownerAuditListQuerySchema.parse(scope)
            ),
          { status: deniedStatus }
        );
      }

      // Even when both owners select the same global product, neither the
      // comments nor their audit records/authors are shared across tenants.
      await OwnerProductSelection.create({ ownerId: otherOwnerId, productId });

      const productScope = { productId: String(productId) };

      const foreignNotes = await getOwnerProductNotesService(
        otherActor,
        String(productId),
        1,
        10
      );

      assert.equal(foreignNotes.total, 0);

      const foreignAuthors = await listOwnerAuditActorsService(
        String(otherOwnerId),
        productScope
      );

      assert.deepEqual(foreignAuthors.items, []);
      assert.deepEqual(foreignAuthors.historicalActors, []);

      const foreignLogs = await listOwnerAuditLogsService(
        String(otherOwnerId),
        ownerAuditListQuerySchema.parse(productScope)
      );

      assert.equal(foreignLogs.total, 0);
      assert.deepEqual(foreignLogs.items, []);

      for (const row of productAudit) {
        await assert.rejects(
          () =>
            getOwnerAuditLogService(
              String(otherOwnerId),
              String(row._id),
              productScope
            ),
          { status: 404 }
        );
      }

      // Regression: older imported pharmacy owners may have no name field.
      // The audit must still resolve a truthful actor label from the stored
      // email instead of throwing a TypeError on undefined.trim().
      await User.collection.updateOne(
        { _id: ownerId },
        { $unset: { name: '' } }
      );

      const legacyText = 'Legacy actor comment text must stay private';

      const legacy = await createClientCardNoteService(
        actor,
        String(clientId),
        {
          text: legacyText,
          clientRequestId: randomUUID(),
        }
      );

      const legacyAudit = await AdminAuditLog.findOne({
        entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT_COMMENT,
        entityId: legacy.note.id,
        action: ADMIN_AUDIT_ACTIONS.CLIENT_COMMENT_CREATED,
      }).lean();

      assert.equal(
        legacyAudit?.actorNameSnapshot,
        `integration-pharmacy-${ownerId.toHexString()}@example.com`
      );

      assert.ok(legacyAudit);

      await assert.rejects(
        () => getAdminAuditLogService(String(legacyAudit._id)),
        { status: 404 }
      );

      await deleteClientCardNoteService(
        actor,
        String(clientId),
        legacy.note.id
      );
    } finally {
      await AdminAuditLog.deleteMany({
        scopeEntityId: String(ownerId),

        entityType: {
          $in: [
            ADMIN_AUDIT_ENTITY_TYPES.CLIENT_COMMENT,
            ADMIN_AUDIT_ENTITY_TYPES.OWN_PRODUCT_COMMENT,
          ],
        },
      });

      await OwnerProductSelection.deleteMany({
        ownerId: { $in: [ownerId, otherOwnerId] },
        productId,
      });

      await PharmacyNote.deleteMany({ $or: [{ ownerId }, { pharmacyId }] });

      await User.deleteMany({
        _id: { $in: [ownerId, otherOwnerId, clientId] },
      });

      await Pharmacy.deleteMany({
        _id: { $in: [pharmacyId, siblingPharmacyId, foreignPharmacyId] },
      });

      await mongoose.disconnect();
    }
  }
);
