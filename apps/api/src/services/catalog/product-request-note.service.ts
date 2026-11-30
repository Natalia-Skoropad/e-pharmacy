import mongoose, { Types, type ClientSession } from 'mongoose';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
} from '../../constants/admin/audit/admin-audit';

import { USER_ROLES } from '../../constants/auth/auth';
import { HTTP_STATUS } from '../../constants/http/httpStatus';

import { ProductRequest } from '../../models/catalog/productRequest.model';
import { PharmacyNote } from '../../models/pharmacies/pharmacyNote.model';
import { User } from '../../models/accounts/user.model';

import type { CreatePharmacyNoteInput } from '../../schemas/pharmacies/pharmacy-note.schema';
import type { PharmacyInternalNotesActor } from '../pharmacies/pharmacy-membership.service';

import { httpError } from '../../utils/http/httpError';
import { hasMongoDuplicateKeyCode } from '../../utils/database/mongoError';

import { appendAdminAuditLog } from '../admin/audit/admin-audit-write.service';

import { getProductRequestOwnerScope } from './product-request-access';

//===============================================================

async function resolveScope(
  actor: PharmacyInternalNotesActor,
  requestId: string,
  mutate: boolean,
  session?: ClientSession
) {
  if (
    actor.role !== USER_ROLES.PHARMACY ||
    !Types.ObjectId.isValid(requestId)
  ) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product request was not found.');
  }

  const owner = await getProductRequestOwnerScope(actor.id);
  const requestObjectId = new Types.ObjectId(requestId);

  const request = await ProductRequest.findOne({
    _id: requestObjectId,
    ...owner.filter,
  })
    .select('status reviewState')
    .session(session ?? null)
    .lean<{ status: string; reviewState?: string } | null>();

  if (!request)
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product request was not found.');

  if (
    mutate &&
    !(
      request.status === 'new' ||
      (request.status === 'on_moderation' &&
        request.reviewState === 'changes_requested')
    )
  ) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Comments may be edited only in New or Needs changes.'
    );
  }

  const filter = {
    entityType: 'product_request' as const,
    entityId: requestObjectId,

    $or: [
      { ownerId: owner.ownerId },
      {
        ownerId: { $exists: false },
        pharmacyId: { $in: owner.legacyPharmacyIds },
      },
    ],
  };

  return { filter, ownerId: owner.ownerId, requestObjectId };
}

//===============================================================

type LeanNote = {
  _id: Types.ObjectId;
  text: string;
  createdAt: Date;
  createdBy: Types.ObjectId;
  authorDisplayName?: string;
};

//===============================================================

function serialize(note: LeanNote, pictureUrl?: string) {
  return {
    id: String(note._id),
    text: note.text,
    createdAt: note.createdAt.toISOString(),

    author: {
      userId: String(note.createdBy),
      displayName: note.authorDisplayName?.trim() || 'Pharmacy owner',
      ...(pictureUrl ? { pictureUrl } : {}),
    },
  };
}

//===============================================================

export async function getOwnerProductRequestNotesService(
  actor: PharmacyInternalNotesActor,
  requestId: string,
  page: number,
  perPage: number
) {
  const { filter } = await resolveScope(actor, requestId, false);
  const total = await PharmacyNote.countDocuments(filter);
  const totalPages = Math.ceil(total / perPage);
  const safePage = totalPages ? Math.min(page, totalPages) : 1;

  const notes = await PharmacyNote.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip((safePage - 1) * perPage)
    .limit(perPage)
    .lean<LeanNote[]>();

  const authors = await User.find({
    _id: { $in: notes.map((note) => note.createdBy) },
  })
    .select('_id pictureUrl')
    .lean<Array<{ _id: Types.ObjectId; pictureUrl?: string }>>();

  const pictures = new Map(
    authors.map((author) => [String(author._id), author.pictureUrl])
  );

  return {
    items: notes.map((note) =>
      serialize(note, pictures.get(String(note.createdBy)))
    ),

    page: safePage,
    perPage,
    total,
    totalPages,
  };
}

//===============================================================

export async function createOwnerProductRequestNoteService(
  actor: PharmacyInternalNotesActor,
  requestId: string,
  input: CreatePharmacyNoteInput,
  auditRequestId: string
) {
  const { ownerId, requestObjectId } = await resolveScope(
    actor,
    requestId,
    true
  );

  const text = input.text.trim();

  const replayFilter = {
    ownerId,
    entityType: 'product_request' as const,
    entityId: requestObjectId,
    createdBy: new Types.ObjectId(actor.id),
    clientRequestId: input.clientRequestId,
  };

  const existing = await PharmacyNote.findOne(
    replayFilter
  ).lean<LeanNote | null>();

  if (existing) {
    if (existing.text !== text)
      throw httpError(HTTP_STATUS.CONFLICT, 'Comment key was already used.');

    return { note: serialize(existing) };
  }

  const author = await User.findById(actor.id)
    .select('name email pictureUrl')
    .lean<{ name?: string; email?: string; pictureUrl?: string } | null>();

  await PharmacyNote.init();

  const session = await mongoose.startSession();

  try {
    const result = await session.withTransaction(async () => {
      await resolveScope(actor, requestId, true, session);

      const replay = await PharmacyNote.findOne(replayFilter)
        .session(session)
        .lean<LeanNote | null>();

      if (replay) {
        if (replay.text !== text)
          throw httpError(
            HTTP_STATUS.CONFLICT,
            'Comment key was already used.'
          );

        return serialize(replay, author?.pictureUrl);
      }

      const [note] = await PharmacyNote.create(
        [
          {
            ...replayFilter,
            text,
            authorDisplayName:
              author?.name?.trim() || author?.email?.trim() || 'Pharmacy owner',
          },
        ],
        { session }
      );

      await appendPharmacyCommentAudit(
        actor.id,
        String(ownerId),
        String(requestObjectId),
        note,
        true,
        auditRequestId,
        session
      );

      return serialize(note, author?.pictureUrl);
    });

    if (!result)
      throw new Error('Product request note transaction did not commit.');

    return { note: result };
  } catch (error) {
    if (!hasMongoDuplicateKeyCode(error)) throw error;

    const replay = await PharmacyNote.findOne(
      replayFilter
    ).lean<LeanNote | null>();

    if (!replay) throw error;

    if (replay.text !== text)
      throw httpError(HTTP_STATUS.CONFLICT, 'Comment key was already used.');

    return { note: serialize(replay) };
  } finally {
    await session.endSession();
  }
}

//===============================================================

export async function deleteOwnerProductRequestNoteService(
  actor: PharmacyInternalNotesActor,
  requestId: string,
  noteId: string,
  auditRequestId: string
) {
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const { filter, ownerId, requestObjectId } = await resolveScope(
        actor,
        requestId,
        true,
        session
      );

      const removed = await PharmacyNote.findOneAndDelete(
        {
          _id: noteId,
          ...filter,
        },
        { session }
      );

      if (!removed)
        throw httpError(HTTP_STATUS.NOT_FOUND, 'Comment not found.');

      await appendPharmacyCommentAudit(
        actor.id,
        String(ownerId),
        String(requestObjectId),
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

//===============================================================

// Private Pharmacy comments have a distinct entity/action contract. Persist
// ownership and the exact request scope so deleted notes stay auditable.
async function appendPharmacyCommentAudit(
  actorId: string,
  ownerId: string,
  requestId: string,
  note: LeanNote,
  created: boolean,
  auditRequestId: string,
  session: ClientSession
) {
  const metadata = {
    exists: true,
    ownerUserId: ownerId,
    productRequestId: requestId,
    createdBy: String(note.createdBy),
    authorName: note.authorDisplayName || 'Pharmacy owner',
    text: note.text,
    createdAt: note.createdAt.toISOString(),
  };

  await appendAdminAuditLog({
    actorUserId: actorId,

    action: created
      ? ADMIN_AUDIT_ACTIONS.PRODUCT_REQUEST_PHARMACY_COMMENT_CREATED
      : ADMIN_AUDIT_ACTIONS.PRODUCT_REQUEST_PHARMACY_COMMENT_DELETED,

    section: ADMIN_AUDIT_SECTIONS.PRODUCT_REQUESTS,
    entityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST_PHARMACY_COMMENT,
    entityId: String(note._id),
    entityLabel: 'Product request Pharmacy comment',
    scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_REQUEST,
    scopeEntityId: requestId,
    before: created ? { exists: false } : metadata,
    after: created ? metadata : { exists: false },
    changedFields: Object.keys(metadata),
    requestId: auditRequestId,
    session,
  });
}
