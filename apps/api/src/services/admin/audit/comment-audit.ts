import type {
  AdminAuditSnapshot,
  AdminAuditValue,
} from '../../../types/admin/audit/admin-audit';

//===============================================================

interface CommentAuditSource {
  action: string;
  actorUserId: unknown;
  actorNameSnapshot: string;
  entityId: string;
  scopeEntityType?: string;
  scopeEntityId?: string;
  pharmacyId?: string;
  before: AdminAuditSnapshot;
  after: AdminAuditSnapshot;
}

//===============================================================

// One field order and vocabulary for all comment events, including legacy logs.
const COMMENT_TARGETS: Readonly<Record<string, string>> = {
  'pharmacy.comment': 'pharmacyId',
  'pharmacy.pharmacyComment': 'pharmacyId',
  'pharmacyOwner.comment': 'ownerUserId',
  'product.comment': 'productId',
  'productRequest.comment': 'productRequestId',
  'productRequest.pharmacyComment': 'productRequestId',
  'client.adminComment': 'clientId',
  'client.comment': 'clientId',
  'ownProduct.comment': 'productId',
  'pharmacyEmployee.comment': 'employeeId',
  'order.comment': 'orderId',
};

//===============================================================

export function commentAuditTarget(action: string): string | undefined {
  if (!/\.(created|deleted)$/.test(action)) return undefined;

  const key = action.replace(/\.(created|deleted)$/, '');

  return Object.hasOwn(COMMENT_TARGETS, key) ? COMMENT_TARGETS[key] : undefined;
}

//===============================================================

export function snapshotAuditComment(
  input: Readonly<{
    authorName?: string;
    createdAt?: Date;
    createdBy?: string;
    text?: string;
    ownerUserId?: string;
  }>
): AdminAuditSnapshot {
  return {
    exists: true,
    ...(input.authorName ? { authorName: input.authorName } : {}),
    ...(input.createdAt ? { createdAt: input.createdAt.toISOString() } : {}),
    ...(input.createdBy ? { createdBy: input.createdBy } : {}),
    ...(input.ownerUserId ? { ownerUserId: input.ownerUserId } : {}),
    ...(input.text !== undefined ? { text: input.text } : {}),
  };
}

//===============================================================

/** Projection only: never alter historical snapshots, or infer the author of
 * a deleted comment from the employee who deleted it. */
export function projectCommentAudit(
  log: CommentAuditSource,
  audience: 'admin' | 'owner'
) {
  const target = commentAuditTarget(log.action);

  if (!target) return undefined;

  const created = log.action.endsWith('.created');
  const stored = (created ? log.after : log.before) ?? {};

  const stringValue = (value: unknown): string | null =>
    typeof value === 'string' && value.trim() ? value : null;

  const ownerId =
    stringValue(stored.ownerUserId) ??
    (log.scopeEntityType === 'pharmacyOwner'
      ? stringValue(log.scopeEntityId)
      : null);

  const targetId =
    stringValue(stored[target]) ??
    (target === 'orderId'
      ? stringValue(log.entityId)
      : target === 'pharmacyId'
        ? (stringValue(log.pharmacyId) ??
          (log.scopeEntityType === 'pharmacy'
            ? stringValue(log.scopeEntityId)
            : null))
        : target === 'productRequestId' &&
            log.scopeEntityType === 'productRequest'
          ? stringValue(log.scopeEntityId)
          : target === 'ownerUserId'
            ? ownerId
            : null);

  const privateText =
    (audience === 'owner' &&
      (log.action.startsWith('product.comment.') ||
        log.action.startsWith('client.adminComment.'))) ||
    (audience === 'admin' &&
      (log.action.startsWith('order.comment.') ||
        log.action.startsWith('client.comment.') ||
        log.action.startsWith('ownProduct.comment.') ||
        log.action.startsWith('pharmacyEmployee.comment.') ||
        log.action.startsWith('pharmacy.pharmacyComment.') ||
        log.action.startsWith('productRequest.pharmacyComment.')));

  const authorName =
    stringValue(stored.authorName) ??
    (created ? stringValue(log.actorNameSnapshot) : null);

  const values: Record<string, AdminAuditValue> = {
    authorName:
      audience === 'owner' && authorName?.includes('@') ? null : authorName,

    createdAt: stringValue(stored.createdAt),

    createdBy:
      stringValue(stored.createdBy) ??
      stringValue(stored.createdByAdminUserId) ??
      (created
        ? (stringValue(stored.actorId) ?? String(log.actorUserId))
        : null),

    ownerUserId: ownerId,

    ...(target !== 'ownerUserId' ? { [target]: targetId } : {}),

    text: privateText ? 'Private comment' : stringValue(stored.text),
  };
  // An absent side represents a non-existent comment, not a change of author.
  return {
    before: created ? {} : values,
    after: created ? values : {},
    changedFields: Object.keys(values),
  };
}
