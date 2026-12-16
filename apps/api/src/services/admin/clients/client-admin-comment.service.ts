import mongoose, { Types, type ClientSession } from 'mongoose';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
} from '../../../constants/admin/audit/admin-audit';

import { USER_ROLES } from '../../../constants/auth/auth';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { ClientAdminComment } from '../../../models/admin/comments/clientAdminComment.model';
import { User } from '../../../models/accounts/user.model';

import type { CreateClientAdminCommentInput } from '../../../schemas/clients/client-admin-comment.schema';
import type { ClientAdminCommentDto } from '../../../types/clients/client-admin-comment';

import { httpError } from '../../../utils/http/httpError';
import { hasMongoDuplicateKeyCode } from '../../../utils/database/mongoError';

import { appendAdminAuditLog } from '../audit/admin-audit-write.service';

//===============================================================

type CommentRecord = Readonly<{
  _id: Types.ObjectId;
  clientId: Types.ObjectId;
  text: string;
  createdByAdminUserId: Types.ObjectId;
  authorNameSnapshot: string;
  createdAt: Date;
}>;

//===============================================================

function serializeComment(
  comment: CommentRecord,
  pictureUrl?: string
): ClientAdminCommentDto {
  return {
    id: String(comment._id),
    clientId: String(comment.clientId),
    text: comment.text,
    createdAt: comment.createdAt.toISOString(),

    author: {
      userId: String(comment.createdByAdminUserId),
      displayName: comment.authorNameSnapshot,

      ...(pictureUrl ? { pictureUrl } : {}),
    },
  };
}

//===============================================================

function auditSnapshot(comment: CommentRecord) {
  return {
    exists: true,
    clientId: String(comment.clientId),
    text: comment.text,
    createdByAdminUserId: String(comment.createdByAdminUserId),
    authorName: comment.authorNameSnapshot,
    createdAt: comment.createdAt.toISOString(),
  };
}

//===============================================================

async function assertClientAccount(
  clientId: string,
  session?: ClientSession
): Promise<void> {
  if (!Types.ObjectId.isValid(clientId)) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Client was not found.');
  }

  const query = User.exists({
    _id: clientId,
    role: USER_ROLES.CLIENT,
  });

  if (session) query.session(session);

  if (!(await query)) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Client was not found.');
  }
}

//===============================================================

async function resolveAdminAuthor(
  adminUserId: string,
  session?: ClientSession
): Promise<{ _id: Types.ObjectId; name: string }> {
  if (!Types.ObjectId.isValid(adminUserId)) {
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Admin account was not found.');
  }

  const admin = await User.findOne({
    _id: adminUserId,
    role: USER_ROLES.ADMIN,
    status: 'active',
  })
    .select('_id name')
    .session(session ?? null)
    .lean<{ _id: Types.ObjectId; name: string } | null>();

  if (!admin) {
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Admin account was not found.');
  }

  return admin;
}

//===============================================================

async function findCommentReplay(
  adminUserId: string,
  clientRequestId: string,
  session?: ClientSession
): Promise<CommentRecord | null> {
  const query = ClientAdminComment.findOne({
    createdByAdminUserId: adminUserId,
    clientRequestId,
  }).select(
    '_id clientId text createdByAdminUserId authorNameSnapshot createdAt'
  );

  if (session) query.session(session);

  return query.lean<CommentRecord | null>();
}

//===============================================================

function assertReplayMatches(
  comment: Pick<CommentRecord, 'clientId' | 'text'>,
  clientId: string,
  normalizedText: string
): void {
  if (
    String(comment.clientId) !== clientId.toLowerCase() ||
    comment.text !== normalizedText
  ) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Comment request key was already used for different content.'
    );
  }
}

//===============================================================

export async function listClientAdminCommentsService(
  clientId: string
): Promise<ClientAdminCommentDto[]> {
  await assertClientAccount(clientId);

  const comments = await ClientAdminComment.find({ clientId })
    .select(
      '_id clientId text createdByAdminUserId authorNameSnapshot createdAt'
    )

    .sort({ createdAt: -1, _id: -1 })
    .lean<CommentRecord[]>();

  const authorIds = [
    ...new Set(comments.map((comment) => String(comment.createdByAdminUserId))),
  ];

  const authors = await User.find({ _id: { $in: authorIds } })
    .select('_id pictureUrl')
    .lean<Array<{ _id: Types.ObjectId; pictureUrl?: string }>>();

  const avatarById = new Map(
    authors.map((author) => [String(author._id), author.pictureUrl])
  );

  return comments.map((comment) =>
    serializeComment(
      comment,
      avatarById.get(String(comment.createdByAdminUserId))
    )
  );
}

//===============================================================

export async function createClientAdminCommentService(
  clientId: string,
  adminUserId: string,
  input: CreateClientAdminCommentInput,
  auditRequestId: string
): Promise<ClientAdminCommentDto> {
  await assertClientAccount(clientId);
  await resolveAdminAuthor(adminUserId);
  await ClientAdminComment.init();

  const normalizedText = input.text.trim();
  const existing = await findCommentReplay(adminUserId, input.clientRequestId);

  if (existing) {
    assertReplayMatches(existing, clientId, normalizedText);
    return serializeComment(existing);
  }

  const session = await mongoose.startSession();

  let result: ClientAdminCommentDto | null = null;
  let duplicateKeyError = false;

  try {
    await session.withTransaction(async () => {
      await assertClientAccount(clientId, session);

      const author = await resolveAdminAuthor(adminUserId, session);

      const replay = await findCommentReplay(
        adminUserId,
        input.clientRequestId,
        session
      );

      if (replay) {
        assertReplayMatches(replay, clientId, normalizedText);
        result = serializeComment(replay);

        return;
      }

      const [createdComment] = await ClientAdminComment.create(
        [
          {
            clientId,
            text: normalizedText,
            createdByAdminUserId: author._id,
            authorNameSnapshot: author.name,
            clientRequestId: input.clientRequestId,
          },
        ],
        { session }
      );

      result = serializeComment(createdComment);

      await appendAdminAuditLog({
        actorUserId: adminUserId,
        action: ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_CREATED,
        section: ADMIN_AUDIT_SECTIONS.CLIENTS,
        entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT_ADMIN_COMMENT,
        entityId: String(createdComment._id),
        entityLabel: 'Client admin comment',
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT,
        scopeEntityId: String(createdComment.clientId),
        before: { exists: false },
        after: auditSnapshot(createdComment),

        changedFields: [
          'exists',
          'clientId',
          'text',
          'createdByAdminUserId',
          'authorName',
          'createdAt',
        ],

        requestId: auditRequestId,
        session,
      });
    });
  } catch (error) {
    if (!hasMongoDuplicateKeyCode(error)) throw error;

    duplicateKeyError = true;
  } finally {
    await session.endSession();
  }

  if (duplicateKeyError) {
    const replay = await findCommentReplay(adminUserId, input.clientRequestId);

    if (!replay) {
      throw new Error(
        'Client comment idempotency replay could not be resolved.'
      );
    }

    assertReplayMatches(replay, clientId, normalizedText);

    return serializeComment(replay);
  }

  if (!result) {
    throw new Error('Client comment transaction did not commit.');
  }

  const savedComment: ClientAdminCommentDto = result;

  const author = await User.findById(adminUserId)
    .select('pictureUrl')
    .lean<{ pictureUrl?: string } | null>();

  return author?.pictureUrl
    ? {
        ...savedComment,
        author: { ...savedComment.author, pictureUrl: author.pictureUrl },
      }
    : savedComment;
}

//===============================================================

export async function deleteClientAdminCommentService(
  clientId: string,
  commentId: string,
  adminUserId: string,
  auditRequestId: string
): Promise<void> {
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      await assertClientAccount(clientId, session);
      await resolveAdminAuthor(adminUserId, session);

      const comment = await ClientAdminComment.findOneAndDelete(
        {
          _id: commentId,
          clientId,
        },
        { session }
      );

      if (!comment) {
        throw httpError(HTTP_STATUS.NOT_FOUND, 'Client comment was not found.');
      }

      await appendAdminAuditLog({
        actorUserId: adminUserId,
        action: ADMIN_AUDIT_ACTIONS.CLIENT_ADMIN_COMMENT_DELETED,
        section: ADMIN_AUDIT_SECTIONS.CLIENTS,
        entityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT_ADMIN_COMMENT,
        entityId: String(comment._id),
        entityLabel: 'Client admin comment',
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.CLIENT,
        scopeEntityId: String(comment.clientId),
        before: auditSnapshot(comment),
        after: { exists: false },

        changedFields: [
          'exists',
          'clientId',
          'text',
          'createdByAdminUserId',
          'authorName',
          'createdAt',
        ],

        requestId: auditRequestId,
        session,
      });
    });
  } finally {
    await session.endSession();
  }
}
