'use client';

import { useMemo, type CSSProperties } from 'react';

import type {
  DeliveryMethod,
  OrderCreatedByType,
  OrderStatus,
  PaymentMethod,
} from '@e-pharmacy/types/orders';

import { formatAmount } from '@e-pharmacy/utils/money';

import {
  DataTable,
  formatInitials,
  TableDateTime,
  TableHeaderTitle,
  type DataTableColumn,
} from '../../data-display';

import { TableImagePreview } from '../../media';
import { TextActionButton } from '../../primitives';

import {
  OrderRejectionSourceBadge,
  StatusBadge,
  type StatusBadgeProps,
} from '../../statistics';

//===================================================================

// The cabinets adapt their own DTOs, image URLs and authorized destinations.
// This is presentation only; it cannot resolve or grant entity access.
type RegistryRelation = Readonly<{ name: string; href?: string }>;

//===================================================================

export type OrderRegistryRow = Readonly<{
  id: string;
  orderDate: string;
  orderNumber: string;
  orderHref: string;
  owner?: RegistryRelation | null;
  ownerPhotoSrc?: string;
  pharmacy: RegistryRelation;
  client: RegistryRelation;
  clientPhotoSrc?: string;
  deliveryMethod: DeliveryMethod;
  paymentMethod: PaymentMethod;
  clientComment?: string;
  totalQuantity: number;
  totalAmount: number;
  createdByType: OrderCreatedByType;
  status: OrderStatus;
  rejectedByType?: OrderCreatedByType;

  productSelection?: Readonly<{
    unitPrice: number | null;
    quantity: number;
    amount: number;
  }>;
}>;

//===================================================================

export type OrderRegistryPresentation = Readonly<{
  deliveryLabels: Readonly<Record<DeliveryMethod, string>>;
  paymentLabels: Readonly<Record<PaymentMethod, string>>;
  createdByLabels: Readonly<Record<OrderCreatedByType, string>>;
  statusPresentation: Readonly<Record<OrderStatus, StatusBadgeProps>>;
}>;

//===================================================================

type OrderRegistryTableProps = Readonly<{
  orders: readonly OrderRegistryRow[];
  presentation: OrderRegistryPresentation;
  emptyMessage: string;
  isLoading?: boolean;
  showPharmacy?: boolean;
  showOwner?: boolean;
  productScoped?: boolean;
  clientScoped?: boolean;
  hideClient?: boolean;
  hideClientComment?: boolean;
}>;

//===================================================================

const breakableNameStyle = {
  display: 'inline-block',
  minWidth: 0,
  maxWidth: '100%',
  overflowWrap: 'anywhere',
  whiteSpace: 'normal',
} satisfies CSSProperties;

//===================================================================

function RelationName({
  relation,
}: Readonly<{ relation: RegistryRelation | null | undefined }>) {
  if (!relation) return '—';

  return (
    <span style={{ overflowWrap: 'anywhere' }}>
      {relation.href ? (
        <TextActionButton href={relation.href} style={breakableNameStyle}>
          {relation.name}
        </TextActionButton>
      ) : (
        relation.name
      )}
    </span>
  );
}

//===================================================================

function truncateComment(value?: string): string {
  const normalized = value?.trim() ?? '';

  if (!normalized) return '—';
  if (normalized.length <= 20) return normalized;

  return `${normalized.slice(0, 20)}…`;
}

//===================================================================

export function OrderRegistryTable({
  orders,
  presentation,
  emptyMessage,
  isLoading = false,
  showPharmacy = false,
  showOwner = false,
  productScoped = false,
  clientScoped = false,
  hideClient = false,
  hideClientComment = false,
}: OrderRegistryTableProps) {
  const columns = useMemo<Array<DataTableColumn<OrderRegistryRow>>>(() => {
    const allColumns: Array<DataTableColumn<OrderRegistryRow>> = [
      {
        key: 'orderDate',
        title: <TableHeaderTitle parts={['Order', 'date']} />,
        render: (order) => <TableDateTime value={order.orderDate} />,
        width: '60px',
      },
      {
        key: 'orderNumber',
        title: <TableHeaderTitle parts={['Order', 'number']} />,
        width: '120px',

        render: (order) => (
          <TextActionButton
            href={order.orderHref}
            prefetch={false}
            style={{ ...breakableNameStyle, maxWidth: '110px' }}
          >
            {order.orderNumber}
          </TextActionButton>
        ),
      },

      ...(showOwner
        ? [
            {
              key: 'owner',

              title: (
                <TableHeaderTitle
                  parts={
                    clientScoped ? ["Owner's", 'name'] : ['Pharmacy', 'owner']
                  }
                />
              ),

              width: '120px',

              render: (order) =>
                (productScoped || clientScoped) && order.owner ? (
                  <span
                    style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                  >
                    <TableImagePreview
                      src={order.ownerPhotoSrc}
                      alt={`${order.owner.name} photo`}
                      fallback={formatInitials(order.owner.name, 'O')}
                      size={30}
                    />

                    <RelationName relation={order.owner} />
                  </span>
                ) : (
                  <RelationName relation={order.owner} />
                ),
            } satisfies DataTableColumn<OrderRegistryRow>,
          ]
        : []),

      ...(showPharmacy
        ? [
            {
              key: 'pharmacy',
              title: <TableHeaderTitle parts={['Pharmacy', 'name']} />,
              width: '120px',
              render: (order) => <RelationName relation={order.pharmacy} />,
            } satisfies DataTableColumn<OrderRegistryRow>,
          ]
        : []),
      {
        key: 'clientPhoto',
        title: <TableHeaderTitle parts={['Client', 'photo']} />,

        render: (order) => (
          <TableImagePreview
            src={order.clientPhotoSrc}
            alt={`${order.client.name} photo`}
            fallback={formatInitials(order.client.name, 'C')}
          />
        ),
      },
      {
        key: 'client',
        title: <TableHeaderTitle parts={['Client', 'name']} />,
        width: '110px',
        render: (order) => <RelationName relation={order.client} />,
      },
      {
        key: 'deliveryMethod',
        title: <TableHeaderTitle parts={['Delivery', 'method']} />,
        render: (order) => presentation.deliveryLabels[order.deliveryMethod],
      },
      {
        key: 'paymentMethod',
        title: <TableHeaderTitle parts={['Payment', 'method']} />,
        render: (order) => presentation.paymentLabels[order.paymentMethod],
      },
      {
        key: 'clientComment',
        title: <TableHeaderTitle parts={['Client', 'comment']} />,
        render: (order) => truncateComment(order.clientComment),
      },

      ...(productScoped
        ? [
            {
              key: 'fixedUnitPrice',
              title: <TableHeaderTitle parts={['Fixed unit', 'price, ₴']} />,
              render: (order) => {
                const price = order.productSelection?.unitPrice;
                return price == null ? '—' : (formatAmount(price) ?? '—');
              },
            } satisfies DataTableColumn<OrderRegistryRow>,
          ]
        : []),
      {
        key: 'totalQuantity',

        title: (
          <TableHeaderTitle
            parts={
              productScoped ? ['Product', 'quantity'] : ['Total', 'quantity']
            }
          />
        ),

        render: (order) =>
          productScoped
            ? (order.productSelection?.quantity ?? '—')
            : order.totalQuantity,
      },
      {
        key: 'totalAmount',

        title: (
          <TableHeaderTitle
            parts={
              productScoped ? ['Product', 'amount, ₴'] : ['Total', 'amount, ₴']
            }
          />
        ),

        render: (order) => {
          const amount = productScoped
            ? order.productSelection?.amount
            : order.totalAmount;

          return amount === undefined ? '—' : (formatAmount(amount) ?? '—');
        },
      },
      {
        key: 'createdByType',
        title: <TableHeaderTitle parts={['Created', 'by']} />,
        render: (order) => presentation.createdByLabels[order.createdByType],
      },
      {
        key: 'status',
        title: <TableHeaderTitle parts={['Order', 'status']} />,

        render: (order) => (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap',
            }}
          >
            <StatusBadge {...presentation.statusPresentation[order.status]} />

            <OrderRejectionSourceBadge
              status={order.status}
              rejectedByType={order.rejectedByType}
            />
          </span>
        ),
      },
    ];

    return allColumns.filter((column) => {
      const key = String(column.key);

      if (hideClient && (key === 'clientPhoto' || key === 'client'))
        return false;

      if (hideClientComment && key === 'clientComment') return false;

      if (
        productScoped &&
        ['deliveryMethod', 'paymentMethod', 'createdByType'].includes(key)
      )
        return false;

      return true;
    });
  }, [
    clientScoped,
    hideClient,
    hideClientComment,
    presentation,
    productScoped,
    showOwner,
    showPharmacy,
  ]);

  return (
    <DataTable
      columns={columns}
      items={orders}
      getItemKey={(order) => order.id}
      isLoading={isLoading}
      minWidth={960}
      labels={{
        loading: 'Loading orders...',
        empty: emptyMessage,
      }}
    />
  );
}
