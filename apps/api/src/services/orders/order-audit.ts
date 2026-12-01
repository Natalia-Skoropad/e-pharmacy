import { randomUUID } from 'node:crypto';
import type { ClientSession, Types } from 'mongoose';

import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import type { AdminAuditSnapshot } from '../../types/admin/audit/admin-audit';
import { appendAdminAuditLog } from '../admin/audit/admin-audit-write.service';

import type { OrderDocument } from './order-shared';

//===============================================================

function safeProductImage(value?: string): string | undefined {
  if (!value || value.length > 512) return undefined;

  // Store only known same-origin paths; no credentials, data URLs, or arbitrary remote URL.
  try {
    const path = new URL(value, 'https://audit.invalid').pathname;

    if (
      /^\/images\/seed\/products\/[a-zA-Z0-9_./-]+$/.test(path) &&
      !path.includes('..')
    )
      return path;

    if (/^\/api\/media\/[a-f0-9]{24}\/(?:thumb|medium|large)$/i.test(path))
      return path;
  } catch {
    return undefined;
  }

  return undefined;
}

//===============================================================

// Snapshots contain only order data, never bank details or authentication data.
export function snapshotOrder(order: OrderDocument): AdminAuditSnapshot {
  const products = order.items
    .map((item) =>
      JSON.stringify({
        productId: String(item.productId),
        offerId: String(item.productOfferId),
        name: item.productSnapshot.name,
        image: safeProductImage(item.productSnapshot.imageUrl),
        unitPrice: item.unitPrice,
        quantity: item.quantity,
      })
    )
    .sort();

  // Keep the audit string-array contract bounded without dropping valid lines.
  const productFields: Record<string, string[]> = {};

  for (let i = 0; i < products.length; i += 100) {
    productFields[i === 0 ? 'orderProducts' : `orderProducts.${i / 100 + 1}`] =
      products.slice(i, i + 100);
  }

  return {
    ...productFields,

    deliveryMethod:
      order.delivery.method === 'pickup'
        ? 'Pickup from pharmacy'
        : `Postal delivery (${order.delivery.details.recipientName}, ${order.delivery.details.recipientPhone}, ${order.delivery.details.address})`,

    paymentMethod:
      order.paymentMethod === 'cash'
        ? 'Cash on pickup / delivery'
        : 'Bank transfer',

    orderStatus: order.status,

    ...(order.status === 'rejected' &&
    (order.rejectedByType === 'manager' || order.rejectedByType === 'client')
      ? { rejectedByType: order.rejectedByType }
      : {}),

    ...(order.rejectionReason
      ? { rejectionReason: order.rejectionReason }
      : {}),
  };
}

//===============================================================

export async function appendOrderAudit(
  input: Readonly<{
    order: OrderDocument;
    actorUserId: string;

    action:
      | 'order.created'
      | 'order.updated'
      | 'order.status.changed'
      | 'order.comment.created'
      | 'order.comment.deleted';

    before: AdminAuditSnapshot;
    after: AdminAuditSnapshot;
    requestId?: string;
    session: ClientSession;
  }>
) {
  const changedFields = [
    ...new Set([...Object.keys(input.before), ...Object.keys(input.after)]),
  ].filter(
    (field) =>
      JSON.stringify(input.before[field]) !== JSON.stringify(input.after[field])
  );

  if (!changedFields.length) return;

  const pharmacy = await Pharmacy.findById(input.order.pharmacyId)
    .select('ownerId')
    .session(input.session)
    .lean<{ ownerId: Types.ObjectId } | null>();

  if (!pharmacy?.ownerId)
    throw new Error('Order audit owner could not be resolved.');

  await appendAdminAuditLog({
    actorUserId: input.actorUserId,
    action: input.action,
    section: 'orders',
    entityType: 'order',
    entityId: String(input.order._id),
    entityLabel: `Order ${input.order.orderNumber}`,
    scopeEntityType: 'pharmacyOwner',
    scopeEntityId: String(pharmacy.ownerId),
    pharmacyId: String(input.order.pharmacyId),
    before: input.before,
    after: input.after,
    changedFields,

    ...(input.action === 'order.status.changed' &&
    typeof input.after.rejectionReason === 'string'
      ? { reason: input.after.rejectionReason }
      : {}),

    requestId: input.requestId ?? randomUUID(),
    session: input.session,
  });
}
