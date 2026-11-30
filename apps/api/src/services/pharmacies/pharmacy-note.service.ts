import { randomUUID } from 'node:crypto';
import mongoose, { Types, type ClientSession } from 'mongoose';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
} from '../../constants/admin/audit/admin-audit';

import { appendAdminAuditLog } from '../admin/audit/admin-audit-write.service';

import { HTTP_STATUS } from '../../constants/http/httpStatus';

import { Order } from '../../models/orders/order.model';
import { PharmacyNote } from '../../models/pharmacies/pharmacyNote.model';
import { ProductOffer } from '../../models/inventory/productOffer.model';
import { ProductRequest } from '../../models/catalog/productRequest.model';
import { User } from '../../models/accounts/user.model';

import { httpError } from '../../utils/http/httpError';

import type { CreatePharmacyNoteInput } from '../../schemas/pharmacies/pharmacy-note.schema';

import {
  findPharmacyForInternalNotesAccess,
  type PharmacyInternalNotesActor,
} from './pharmacy-membership.service';

import { hasMongoDuplicateKeyCode } from '../../utils/database/mongoError';

//===============================================================

type PharmacyNoteEntityType =
  | 'client'
  | 'product'
  | 'pharmacy'
  | 'product_request';

//===============================================================

type PharmacyNoteAuthorUser = {
  name?: string;
  email?: string;
};

//===============================================================

function getPharmacyNoteAuthorDisplayName(
  user?: PharmacyNoteAuthorUser | null
): string {
  return user?.name?.trim() || user?.email?.trim() || 'Pharmacy member';
}

//===============================================================

async function assertEntityAccess(
  pharmacyId: Types.ObjectId,
  entityType: PharmacyNoteEntityType,
  entityId: string,
  requireDraft = false
) {
  const objectId = new Types.ObjectId(entityId);

  if (entityType === 'pharmacy') {
    if (!pharmacyId.equals(objectId)) {
      throw httpError(HTTP_STATUS.NOT_FOUND, 'Pharmacy was not found.');
    }

    return;
  }

  if (entityType === 'client') {
    const [clientHasOrders, isDefaultClient] = await Promise.all([
      Order.exists({ pharmacyId, userId: objectId }),

      User.exists({
        _id: objectId,
        isDefaultPharmacyClient: true,
        defaultClientPharmacyId: pharmacyId,
      }),
    ]);

    if (!clientHasOrders && !isDefaultClient) {
      throw httpError(HTTP_STATUS.NOT_FOUND, 'Client was not found.');
    }

    return;
  }

  if (entityType === 'product') {
    const offerExists = await ProductOffer.exists({
      pharmacyId,
      productId: objectId,
    });

    if (!offerExists) {
      throw httpError(
        HTTP_STATUS.FORBIDDEN,
        'Add this product to your pharmacy before creating comments.'
      );
    }

    return;
  }

  const request = await ProductRequest.findOne({
    _id: objectId,
    pharmacyId,
  })
    .select('status reviewState')
    .lean<{ status: string; reviewState?: 'changes_requested' } | null>();

  if (!request) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product request was not found.');
  }

  if (
    requireDraft &&
    !(
      request.status === 'new' ||
      (request.status === 'on_moderation' &&
        request.reviewState === 'changes_requested')
    )
  ) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Product request comments can be edited only for New requests or requests needing corrections.'
    );
  }
}

//===============================================================

function serializePharmacyNote(
  note: {
    _id: unknown;
    text: string;
    createdAt: Date;
    createdBy: unknown;
    authorDisplayName?: string;
  },

  pictureUrl?: string
) {
  return {
    id: String(note._id),
    text: note.text,
    createdAt: note.createdAt.toISOString(),

    author: {
      userId: String(note.createdBy),
      displayName: note.authorDisplayName?.trim() || 'Pharmacy member',

      ...(pictureUrl ? { pictureUrl } : {}),
    },
  };
}

//===============================================================

function assertPharmacyNoteReplayMatches(
  note: { text: string },
  normalizedText: string
): void {
  if (note.text !== normalizedText) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Comment request key was already used for different content.'
    );
  }
}

//===============================================================

async function findPharmacyNoteReplay(input: {
  pharmacyId: Types.ObjectId;
  actorId: string;
  entityType: PharmacyNoteEntityType;
  entityId: string;
  clientRequestId: string;
}) {
  return PharmacyNote.findOne({
    pharmacyId: input.pharmacyId,
    entityType: input.entityType,
    entityId: new Types.ObjectId(input.entityId),
    createdBy: input.actorId,
    clientRequestId: input.clientRequestId,
  }).lean();
}

//===============================================================

export async function getPharmacyNotesService(
  actor: PharmacyInternalNotesActor,
  entityType: PharmacyNoteEntityType,
  entityId: string,
  page: number,
  perPage: number
) {
  const { pharmacy } = await findPharmacyForInternalNotesAccess(
    actor,
    'read_internal_notes',
    undefined,
    entityType === 'pharmacy' ? entityId : undefined
  );

  const pharmacyId = pharmacy._id;

  await assertEntityAccess(pharmacyId, entityType, entityId);

  const filter = {
    pharmacyId,
    entityType,
    entityId: new Types.ObjectId(entityId),
  };

  const total = await PharmacyNote.countDocuments(filter);
  const totalPages = Math.ceil(total / perPage);
  const safePage = totalPages === 0 ? 1 : Math.min(page, totalPages);

  const notes = await PharmacyNote.find(filter)
    .sort({ createdAt: -1 })
    .skip((safePage - 1) * perPage)
    .limit(perPage)
    .lean();

  const authorIds = [...new Set(notes.map((note) => String(note.createdBy)))];

  const authors = await User.find({ _id: { $in: authorIds } })
    .select('_id pictureUrl')
    .lean<Array<{ _id: Types.ObjectId; pictureUrl?: string }>>();

  const avatars = new Map(
    authors.map((author) => [String(author._id), author.pictureUrl])
  );

  return {
    items: notes.map((note) =>
      serializePharmacyNote(note, avatars.get(String(note.createdBy)))
    ),

    page: safePage,
    perPage,
    total,
    totalPages,
  };
}

//===============================================================

export async function createPharmacyNoteService(
  actor: PharmacyInternalNotesActor,
  entityType: PharmacyNoteEntityType,
  entityId: string,
  input: CreatePharmacyNoteInput,
  auditRequestId: string = randomUUID()
) {
  const { pharmacy } = await findPharmacyForInternalNotesAccess(
    actor,
    'manage_internal_notes',
    undefined,
    entityType === 'pharmacy' ? entityId : undefined
  );

  const pharmacyId = pharmacy._id;
  const normalizedText = input.text.trim();

  const replayInput = {
    pharmacyId,
    actorId: actor.id,
    entityType,
    entityId,
    clientRequestId: input.clientRequestId,
  };

  const existing = await findPharmacyNoteReplay(replayInput);

  if (existing) {
    assertPharmacyNoteReplayMatches(existing, normalizedText);
    return { note: serializePharmacyNote(existing) };
  }

  await assertEntityAccess(
    pharmacyId,
    entityType,
    entityId,
    entityType === 'product_request'
  );

  const author = await User.findById(actor.id)
    .select('name email pictureUrl')
    .lean<(PharmacyNoteAuthorUser & { pictureUrl?: string }) | null>();

  const authorDisplayName = getPharmacyNoteAuthorDisplayName(author);

  try {
    if (entityType === 'pharmacy') {
      await PharmacyNote.init();

      const session = await mongoose.startSession();

      try {
        const result = await session.withTransaction(async () => {
          const { pharmacy: currentPharmacy } =
            await findPharmacyForInternalNotesAccess(
              actor,
              'manage_internal_notes',
              session,
              entityId
            );

          const replay = await PharmacyNote.findOne({
            pharmacyId,
            entityType,
            entityId,
            createdBy: actor.id,
            clientRequestId: input.clientRequestId,
          }).session(session);
          if (replay) {
            assertPharmacyNoteReplayMatches(replay, normalizedText);

            return serializePharmacyNote(replay, author?.pictureUrl);
          }

          const [note] = await PharmacyNote.create(
            [
              {
                pharmacyId,
                entityType,
                entityId,
                text: normalizedText,
                createdBy: actor.id,
                authorDisplayName,
                clientRequestId: input.clientRequestId,
              },
            ],
            { session }
          );

          await appendPrivatePharmacyNoteAudit(
            actor.id,
            String(currentPharmacy.ownerId),
            String(pharmacyId),
            note,
            true,
            auditRequestId,
            session
          );

          return serializePharmacyNote(note, author?.pictureUrl);
        });
        if (!result)
          throw new Error('Pharmacy note transaction did not commit.');

        return { note: result };
      } finally {
        await session.endSession();
      }
    }

    const note = await PharmacyNote.create({
      pharmacyId,
      entityType,
      entityId,
      text: normalizedText,
      createdBy: actor.id,
      authorDisplayName,
      clientRequestId: input.clientRequestId,
    });

    return { note: serializePharmacyNote(note, author?.pictureUrl) };
  } catch (error) {
    if (!hasMongoDuplicateKeyCode(error)) throw error;

    const replay = await findPharmacyNoteReplay(replayInput);

    if (!replay) throw error;

    assertPharmacyNoteReplayMatches(replay, normalizedText);

    return { note: serializePharmacyNote(replay) };
  }
}

//===============================================================

export async function deletePharmacyNoteService(
  actor: PharmacyInternalNotesActor,
  entityType: PharmacyNoteEntityType,
  entityId: string,
  noteId: string,
  auditRequestId: string = randomUUID()
) {
  const { pharmacy } = await findPharmacyForInternalNotesAccess(
    actor,
    'manage_internal_notes',
    undefined,
    entityType === 'pharmacy' ? entityId : undefined
  );

  const pharmacyId = pharmacy._id;

  await assertEntityAccess(
    pharmacyId,
    entityType,
    entityId,
    entityType === 'product_request'
  );

  if (entityType === 'pharmacy') {
    const session = await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        const { pharmacy: currentPharmacy } =
          await findPharmacyForInternalNotesAccess(
            actor,
            'manage_internal_notes',
            session,
            entityId
          );

        const removed = await PharmacyNote.findOneAndDelete(
          { _id: noteId, pharmacyId, entityType, entityId },
          { session }
        );

        if (!removed)
          throw httpError(HTTP_STATUS.NOT_FOUND, 'Comment was not found');

        await appendPrivatePharmacyNoteAudit(
          actor.id,
          String(currentPharmacy.ownerId),
          String(pharmacyId),
          removed,
          false,
          auditRequestId,
          session
        );
      });

      return { message: 'Comment deleted successfully.' };
    } finally {
      await session.endSession();
    }
  }

  const deleted = await PharmacyNote.findOneAndDelete({
    _id: noteId,
    pharmacyId,
    entityType,
    entityId,
  });

  if (!deleted) throw httpError(HTTP_STATUS.NOT_FOUND, 'Comment was not found');

  return { message: 'Comment deleted successfully.' };
}

//===============================================================

async function appendPrivatePharmacyNoteAudit(
  actorId: string,
  ownerId: string,
  pharmacyId: string,

  note: {
    _id: unknown;
    text: string;
    createdAt: Date;
    createdBy: unknown;
    authorDisplayName?: string;
  },

  created: boolean,
  requestId: string,
  session: ClientSession
) {
  const metadata = {
    exists: true,
    ownerUserId: ownerId,
    pharmacyId,
    createdBy: String(note.createdBy),
    authorName: note.authorDisplayName || 'Pharmacy member',
    text: note.text,
    createdAt: note.createdAt.toISOString(),
  };

  await appendAdminAuditLog({
    actorUserId: actorId,

    action: created
      ? ADMIN_AUDIT_ACTIONS.PHARMACY_PRIVATE_COMMENT_CREATED
      : ADMIN_AUDIT_ACTIONS.PHARMACY_PRIVATE_COMMENT_DELETED,

    section: ADMIN_AUDIT_SECTIONS.PHARMACIES,
    entityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY_PRIVATE_COMMENT,
    entityId: String(note._id),
    entityLabel: 'Pharmacy internal comment',
    scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PHARMACY,
    scopeEntityId: pharmacyId,
    before: created ? { exists: false } : metadata,
    after: created ? metadata : { exists: false },
    changedFields: Object.keys(metadata),
    requestId,
    session,
  });
}
