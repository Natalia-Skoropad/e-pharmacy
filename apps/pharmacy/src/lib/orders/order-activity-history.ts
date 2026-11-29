import type {
  AdminAuditAction,
  AdminAuditDetails,
  AdminAuditSnapshot,
  ActivityUrlState,
} from '@e-pharmacy/validation/audit';

import type { PharmacyOrderDetails } from './orders';

//===================================================================

const actions = {
  product_added: 'order.product.added',
  product_removed: 'order.product.removed',
  quantity_increased: 'order.quantity.increased',
  quantity_decreased: 'order.quantity.decreased',
} as const satisfies Record<
  PharmacyOrderDetails['activityHistory'][number]['type'],
  AdminAuditAction
>;

//===================================================================

/** Project existing, authorized history. Local row keys are not audit IDs;
 * no fabricated request ID, actor name, or prior status. */
export function getOrderActivityRecords(
  order: PharmacyOrderDetails,
  actorName: (id: string) => string
): AdminAuditDetails[] {
  const base = (
    id: string,
    createdAt: string,
    actorUserId: string,
    action: AdminAuditAction,
    before: AdminAuditSnapshot,
    after: AdminAuditSnapshot
  ): AdminAuditDetails => ({
    id,
    createdAt,
    actorUserId,
    actorNameSnapshot: actorName(actorUserId),
    action,
    section: 'orders',
    entityType: 'order',
    entityId: order.id,
    entityLabelSnapshot: `Order ${order.orderNumber}`,
    pharmacyId: order.pharmacyId,
    before,
    after,

    changedFields: Object.keys(after).filter(
      (field) => before[field] !== after[field]
    ),

    requestId: '',
  });

  const statusHistory = [...order.statusHistory].sort(
    (a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt)
  );

  return [
    ...statusHistory.map((entry, index) => {
      const previous = statusHistory[index - 1];
      const earlier = statusHistory[index - 2];
      const next = statusHistory[index + 1];

      // Equal timestamps do not establish a reliable preceding status.
      const prior =
        previous &&
        Date.parse(previous.changedAt) < Date.parse(entry.changedAt) &&
        (!earlier || earlier.changedAt !== previous.changedAt) &&
        (!next || next.changedAt !== entry.changedAt)
          ? previous.status
          : undefined;

      const finalRejection =
        index === statusHistory.length - 1 &&
        entry.status === 'rejected' &&
        order.status === 'rejected';

      return {
        ...base(
          `status-${index}-${entry.changedAt}`,
          entry.changedAt,
          entry.changedBy,
          'order.status.changed',
          prior ? { orderStatus: prior } : {},
          { orderStatus: entry.status }
        ),

        statusBefore: prior,
        statusAfter: entry.status,

        reason:
          [
            entry.comment,
            finalRejection && order.rejectionReason
              ? `Rejection reason: ${order.rejectionReason}`
              : undefined,
            finalRejection && order.rejectedByType
              ? `Rejected by: ${order.rejectedByType}`
              : undefined,
          ]
            .filter(Boolean)
            .join('\n') || undefined,
      };
    }),

    ...order.activityHistory.map((entry, index) => ({
      ...base(
        `product-${index}-${entry.occurredAt}`,
        entry.occurredAt,
        entry.changedBy,
        actions[entry.type],
        {
          quantity: entry.previousQuantity,
          unitPrice: entry.previousUnitPrice,
        },
        { quantity: entry.quantity, unitPrice: entry.unitPrice }
      ),
      entityLabelSnapshot: entry.productName,
    })),
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

//===================================================================

export function filterOrderActivityRecords(
  records: readonly AdminAuditDetails[],
  state: ActivityUrlState
) {
  return records.filter((item) => {
    const day = new Date(item.createdAt).toISOString().slice(0, 10);

    return (
      (!state.dateFrom || day >= state.dateFrom) &&
      (!state.dateTo || day <= state.dateTo) &&
      (!state.action || item.action === state.action) &&
      (!state.section || state.section === item.section) &&
      (!state.employeeUserId || item.actorUserId === state.employeeUserId)
    );
  });
}
