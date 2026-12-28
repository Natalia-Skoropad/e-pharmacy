import { useMemo } from 'react';

import {
  DELIVERY_METHOD_LABELS,
  ORDER_CREATED_BY_LABELS,
  ORDER_STATUS_PRESENTATION,
  PAYMENT_METHOD_LABELS,
} from '@e-pharmacy/config/presentation';

import {
  OrderRegistryTable,
  type OrderRegistryPresentation,
  type OrderRegistryRow,
} from '@e-pharmacy/ui/cabinet';

import {
  getOrderProductSelection,
  type PharmacyOrderRow,
} from '@/lib/orders/orders';

import { getProductImageSrc } from '@/lib/products/product-images';

import {
  getPharmacyClientPath,
  getPharmacyOrderPath,
  getOwnedPharmacyPath,
} from '@/lib/routes';

//===================================================================

type OrdersTableProps = Readonly<{
  orders: readonly PharmacyOrderRow[];
  emptyMessage: string;
  isLoading?: boolean;
  showPharmacy?: boolean;
  productId?: string;
  hideClient?: boolean;
}>;

//===================================================================

const presentation = {
  deliveryLabels: DELIVERY_METHOD_LABELS,
  paymentLabels: PAYMENT_METHOD_LABELS,
  createdByLabels: ORDER_CREATED_BY_LABELS,
  statusPresentation: ORDER_STATUS_PRESENTATION,
} satisfies OrderRegistryPresentation;

//===================================================================

function OrdersTable({
  orders,
  emptyMessage,
  isLoading = false,
  showPharmacy = false,
  productId,
  hideClient = false,
}: OrdersTableProps) {
  const rows = useMemo(
    () =>
      orders.map((order): OrderRegistryRow => {
        const productSelection = productId
          ? getOrderProductSelection(order.items, productId)
          : undefined;

        return {
          id: order.id,
          orderDate: order.orderDate,
          orderNumber: order.orderNumber,
          orderHref: getPharmacyOrderPath(order.id),

          pharmacy: {
            name: order.pharmacyName,
            href: order.pharmacyId
              ? getOwnedPharmacyPath(order.pharmacyId)
              : undefined,
          },

          pharmacyPhotoSrc: getProductImageSrc(order.pharmacyImageUrl),

          client: {
            name: order.client,
            href: order.clientId
              ? getPharmacyClientPath(order.clientId)
              : undefined,
          },

          clientPhotoSrc: getProductImageSrc(order.clientPhotoUrl ?? undefined),
          deliveryMethod: order.deliveryMethod,
          paymentMethod: order.paymentMethod,
          clientComment: order.clientComment,
          totalQuantity: order.totalQuantity,
          totalAmount: order.totalAmount,
          createdByType: order.createdByType,
          status: order.status,
          rejectedByType: order.rejectedByType,

          ...(productSelection ? { productSelection } : {}),
        };
      }),
    [orders, productId]
  );

  return (
    <OrderRegistryTable
      orders={rows}
      presentation={presentation}
      emptyMessage={emptyMessage}
      isLoading={isLoading}
      showPharmacy={showPharmacy}
      productScoped={Boolean(productId)}
      hideClient={hideClient}
    />
  );
}

export default OrdersTable;
export { OrdersTable };
