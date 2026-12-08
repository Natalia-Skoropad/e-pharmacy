import { createHash } from 'node:crypto';
import { Types, type ClientSession } from 'mongoose';

import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_ENTITY_TYPES,
  ADMIN_AUDIT_SECTIONS,
  type AdminAuditAction,
} from '../../../constants/admin/audit/admin-audit';

import type {
  AdminAuditSnapshot,
  AdminAuditValue,
} from '../../../types/admin/audit/admin-audit';

import type { ProductEntity } from '../../../types/catalog/product';

import { appendAdminAuditLog } from '../audit/admin-audit-write.service';

//===================================================================

function text(value?: string): AdminAuditValue {
  if (!value) return null;

  return value.length <= 2000 ? value : (value.match(/[\s\S]{1,2000}/g) ?? []);
}

//===================================================================

export function productAuditSnapshot(
  product: ProductEntity
): AdminAuditSnapshot {
  return {
    exists: true,
    name: text(product.name),
    article: product.article ?? null,
    categoryId: product.categoryId ? String(product.categoryId) : null,

    sourceRequestId: product.sourceRequestId
      ? String(product.sourceRequestId)
      : null,

    customCategory: text(product.customCategory),
    status: product.status,
    brand: text(product.brand),
    series: text(product.series),
    manufacturer: text(product.manufacturer),
    releaseForm: text(product.releaseForm),
    activeIngredients: text(product.activeIngredients),
    activeIngredientCount: text(product.activeIngredientCount),
    description: text(product.description),
    noteForAdmin: text(product.noteForAdmin),
    productImageName: text(product.productImage?.name),

    productImageFingerprint: product.productImage?.mediaId
      ? createHash('sha256').update(product.productImage.mediaId).digest('hex')
      : product.imageUrl
        ? createHash('sha256').update(product.imageUrl).digest('hex')
        : null,

    additionalFiles: (product.additionalFiles ?? []).map(
      (file) =>
        `${file.name} (${file.type}, ${file.size} bytes) ${file.documentId}`
    ),
  };
}

//===================================================================

export function productChangedFields(
  before: AdminAuditSnapshot,
  after: AdminAuditSnapshot
): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key])
  );
}

//===================================================================

export async function auditProductMutation(input: {
  actorUserId: string;
  entityId: string;
  entityLabel: string;
  action: AdminAuditAction;
  before: AdminAuditSnapshot;
  after: AdminAuditSnapshot;
  session: ClientSession;
  requestId?: string;
  reason?: string;
}): Promise<void> {
  const changedFields = productChangedFields(input.before, input.after).filter(
    (field) =>
      field !== 'sourceRequestId' ||
      Boolean(input.before.sourceRequestId || input.after.sourceRequestId)
  );

  if (!changedFields.length) return;

  await appendAdminAuditLog({
    ...input,
    section: ADMIN_AUDIT_SECTIONS.PRODUCTS,
    entityType: ADMIN_AUDIT_ENTITY_TYPES.PRODUCT,
    changedFields,
    requestId: input.requestId ?? String(new Types.ObjectId()),
  });
}

//===================================================================

export { ADMIN_AUDIT_ACTIONS };
