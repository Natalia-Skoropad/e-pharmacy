import mongoose, { Types, type ClientSession } from 'mongoose';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
} from '../../../constants/admin/audit/admin-audit';

import { USER_ROLES } from '../../../constants/auth/auth';
import { HTTP_STATUS } from '../../../constants/http/httpStatus';

import { Product } from '../../../models/catalog/product.model';
import { ProductAdminComment } from '../../../models/admin/comments/productAdminComment.model';
import { User } from '../../../models/accounts/user.model';

import type { CreatePharmacyAdminCommentInput } from '../../../schemas/admin/pharmacies/pharmacy-admin-comment.schema';
import type { PharmacyAdminCommentDto } from '../../../types/admin/pharmacies/pharmacy-admin-comment';

import { httpError } from '../../../utils/http/httpError';
import { hasMongoDuplicateKeyCode } from '../../../utils/database/mongoError';

import { appendAdminAuditLog } from '../audit/admin-audit-write.service';

//===================================================================

type ProductAdminCommentDto = Omit<PharmacyAdminCommentDto, 'pharmacyId'> & {
  productId: string;
};

//===================================================================

// Intentionally distinct from PharmacyNote and PharmacyOwnerAdminComment.
type CommentRecord = Readonly<{
  _id: Types.ObjectId;
  productId: Types.ObjectId;
  text: string;
  createdByAdminUserId: Types.ObjectId;
  authorNameSnapshot: string;
  createdAt: Date;
}>;

//===================================================================

function serialize(
  comment: CommentRecord,
  pictureUrl?: string
): ProductAdminCommentDto {
  return {
    id: String(comment._id),
    productId: String(comment.productId),
    text: comment.text,
    createdAt: comment.createdAt.toISOString(),

    author: {
      userId: String(comment.createdByAdminUserId),
      displayName: comment.authorNameSnapshot,
      ...(pictureUrl ? { pictureUrl } : {}),
    },
  };
}

//===================================================================

// This admin-only audit stores the comment text alongside its author and date.
// It must remain restricted to Admin audit permissions and never enter public APIs.
function auditMetadata(comment: CommentRecord) {
  return {
    exists: true,
    productId: String(comment.productId),
    createdByAdminUserId: String(comment.createdByAdminUserId),
    authorName: comment.authorNameSnapshot,
    text: comment.text,
    createdAt: comment.createdAt.toISOString(),
  };
}

//===================================================================

const auditFields = [
  'exists',
  'productId',
  'createdByAdminUserId',
  'authorName',
  'text',
  'createdAt',
] as const;

//===================================================================

async function assertProduct(productId: string, session?: ClientSession) {
  if (!Types.ObjectId.isValid(productId)) {
    throw httpError(HTTP_STATUS.NOT_FOUND, 'Product was not found.');
  }

  // A write to the product serializes comment creation/deletion with draft deletion.
  const exists = session
    ? (
        await Product.updateOne(
          { _id: productId },
          { $inc: { inventoryRevision: 1 } },
          { session, timestamps: false }
        )
      ).matchedCount > 0
    : Boolean(await Product.exists({ _id: productId }));

  if (!exists) throw httpError(HTTP_STATUS.NOT_FOUND, 'Product was not found.');
}

//===================================================================

async function resolveAuthor(adminUserId: string, session: ClientSession) {
  if (!Types.ObjectId.isValid(adminUserId)) {
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Admin account was not found.');
  }

  const author = await User.findOne({
    _id: adminUserId,
    role: USER_ROLES.ADMIN,
  })
    .select('_id name')
    .session(session)
    .lean<{ _id: Types.ObjectId; name: string } | null>();

  if (!author)
    throw httpError(HTTP_STATUS.FORBIDDEN, 'Admin account was not found.');

  return author;
}

//===================================================================

function findReplay(
  adminUserId: string,
  clientRequestId: string,
  session?: ClientSession
) {
  const query = ProductAdminComment.findOne({
    createdByAdminUserId: adminUserId,
    clientRequestId,
  }).select(
    '_id productId text createdByAdminUserId authorNameSnapshot createdAt'
  );

  if (session) query.session(session);

  return query.lean<CommentRecord | null>();
}

//===================================================================

function assertReplayMatches(
  comment: CommentRecord,
  productId: string,
  text: string
) {
  if (String(comment.productId) !== productId || comment.text !== text) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'Comment request key was already used for different content.'
    );
  }
}

//===================================================================

export async function listProductAdminCommentsService(
  productId: string
): Promise<ProductAdminCommentDto[]> {
  await assertProduct(productId);

  const comments = await ProductAdminComment.find({ productId })
    .select(
      '_id productId text createdByAdminUserId authorNameSnapshot createdAt'
    )
    .sort({ createdAt: -1, _id: -1 })
    .lean<CommentRecord[]>();

  const authorIds = [
    ...new Set(comments.map((comment) => String(comment.createdByAdminUserId))),
  ];

  const authors = await User.find({ _id: { $in: authorIds } })
    .select('_id pictureUrl')
    .lean<Array<{ _id: Types.ObjectId; pictureUrl?: string }>>();

  const pictureById = new Map(
    authors.map((author) => [String(author._id), author.pictureUrl])
  );

  return comments.map((comment) =>
    serialize(comment, pictureById.get(String(comment.createdByAdminUserId)))
  );
}

//===================================================================

export async function createProductAdminCommentService(
  productId: string,
  adminUserId: string,
  input: CreatePharmacyAdminCommentInput,
  auditRequestId: string
): Promise<ProductAdminCommentDto> {
  await ProductAdminComment.init(); // Unique idempotency index must exist before writes.

  const text = input.text.trim();
  const existing = await findReplay(adminUserId, input.clientRequestId);

  if (existing) {
    assertReplayMatches(existing, productId, text);

    return serialize(existing);
  }

  const session = await mongoose.startSession();

  let result: ProductAdminCommentDto | null = null;
  let duplicateKey = false;

  try {
    await session.withTransaction(async () => {
      const replay = await findReplay(
        adminUserId,
        input.clientRequestId,
        session
      );

      if (replay) {
        assertReplayMatches(replay, productId, text);
        result = serialize(replay);

        return;
      }

      await assertProduct(productId, session);

      const author = await resolveAuthor(adminUserId, session);

      const [created] = await ProductAdminComment.create(
        [
          {
            productId,
            text,
            createdByAdminUserId: author._id,
            authorNameSnapshot: author.name,
            clientRequestId: input.clientRequestId,
          },
        ],
        { session }
      );

      result = serialize(created);

      await appendAdminAuditLog({
        actorUserId: adminUserId,
        action: ADMIN_AUDIT_ACTIONS.PRODUCT_COMMENT_CREATED,
        section: ADMIN_AUDIT_SECTIONS.PRODUCTS,
        entityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_COMMENT,
        entityId: String(created._id),
        entityLabel: 'Product Admin comment',
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT,
        scopeEntityId: productId,
        before: { exists: false },
        after: auditMetadata(created),
        changedFields: auditFields,
        requestId: auditRequestId,
        session,
      });
    });
  } catch (error) {
    if (!hasMongoDuplicateKeyCode(error)) throw error;

    duplicateKey = true;
  } finally {
    await session.endSession();
  }

  if (duplicateKey) {
    const replay = await findReplay(adminUserId, input.clientRequestId);

    if (!replay)
      throw new Error(
        'Product comment idempotency replay could not be resolved.'
      );

    assertReplayMatches(replay, productId, text);

    return serialize(replay);
  }

  if (!result) throw new Error('Product comment transaction did not commit.');

  const saved: ProductAdminCommentDto = result;

  const author = await User.findById(adminUserId)
    .select('pictureUrl')
    .lean<{ pictureUrl?: string } | null>();

  return author?.pictureUrl
    ? { ...saved, author: { ...saved.author, pictureUrl: author.pictureUrl } }
    : saved;
}

//===================================================================

export async function deleteProductAdminCommentService(
  productId: string,
  commentId: string,
  adminUserId: string,
  auditRequestId: string
): Promise<void> {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await assertProduct(productId, session);
      await resolveAuthor(adminUserId, session);

      const comment = await ProductAdminComment.findOneAndDelete(
        { _id: commentId, productId },
        { session }
      );

      if (!comment)
        throw httpError(
          HTTP_STATUS.NOT_FOUND,
          'Product comment was not found.'
        );

      await appendAdminAuditLog({
        actorUserId: adminUserId,
        action: ADMIN_AUDIT_ACTIONS.PRODUCT_COMMENT_DELETED,
        section: ADMIN_AUDIT_SECTIONS.PRODUCTS,
        entityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT_COMMENT,
        entityId: String(comment._id),
        entityLabel: 'Product Admin comment',
        scopeEntityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT,
        scopeEntityId: productId,
        before: auditMetadata(comment),
        after: { exists: false },
        changedFields: auditFields,
        requestId: auditRequestId,
        session,
      });
    });
  } finally {
    await session.endSession();
  }
}
