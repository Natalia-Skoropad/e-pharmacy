import type {
  AdminOrderRelation,
  AdminOrderRow,
} from '@e-pharmacy/types/admin';

import type { OrderRegistryRow } from '@e-pharmacy/ui/cabinet';

import { buildAdminClientDetailPath } from '@/lib/clients/admin-clients-paths';
import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';
import { buildAdminOrderDetailPath } from '@/lib/orders/admin-orders-paths';

import { ADMIN_ROUTES } from '@/lib/routes';

//===================================================================

// Access comes from the validated registry response. Preserve historical
// names even when the related entity was removed or is not accessible.
function relation(
  value: AdminOrderRelation,
  buildHref: (id: string) => string
) {
  return {
    name: value.name,
    ...(value.exists && value.canOpen ? { href: buildHref(value.id) } : {}),
  };
}

//===================================================================

export function toAdminOrderTableRow(order: AdminOrderRow): OrderRegistryRow {
  return {
    id: order.id,
    orderDate: order.createdAt,
    orderNumber: order.orderNumber,
    orderHref: buildAdminOrderDetailPath(order.id),

    owner: order.owner
      ? relation(order.owner, (id) => `${ADMIN_ROUTES.PHARMACY_OWNERS}/${id}`)
      : null,

    ...(order.owner?.photoUrl
      ? { ownerPhotoSrc: getProductRequestImageSrc(order.owner.photoUrl) }
      : {}),

    pharmacy: relation(
      order.pharmacy,
      (id) => `${ADMIN_ROUTES.PHARMACIES}/${id}`
    ),

    ...(order.pharmacy.photoUrl
      ? { pharmacyPhotoSrc: getProductRequestImageSrc(order.pharmacy.photoUrl) }
      : {}),

    client: relation(order.client, buildAdminClientDetailPath),
    clientPhotoSrc: getProductRequestImageSrc(order.client.photoUrl),
    deliveryMethod: order.deliveryMethod,
    paymentMethod: order.paymentMethod,
    clientComment: order.clientComment,
    totalQuantity: order.totalItems,
    totalAmount: order.totalPrice,
    createdByType: order.createdByType,
    status: order.status,
    rejectedByType: order.rejectedByType,

    ...(order.productSelection
      ? {
          productSelection: {
            unitPrice: order.productSelection.unitPrice,
            quantity: order.productSelection.quantity,
            amount: order.productSelection.amount,
          },
        }
      : {}),
  };
}
