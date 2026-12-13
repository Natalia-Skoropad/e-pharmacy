import type { OrderCreatedByType, OrderStatus } from '@e-pharmacy/types/orders';

import type {
  ProductStockMovement,
  StockMovementEventType,
  StockMovementSource,
} from '@e-pharmacy/types/products';

import type {
  DateFilterValue,
  SelectOption,
  RowsPerPageValue,
} from '@e-pharmacy/ui/forms';

import { ORDER_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';

import { formatShortDate } from '@e-pharmacy/utils/date';
import { formatAmount } from '@e-pharmacy/utils/money';

//===================================================================

export type ResourceStatus = 'idle' | 'loading' | 'success' | 'error';

//===================================================================

export type StockMovementFilters = Readonly<{
  date: DateFilterValue;
  eventType: 'all' | StockMovementEventType;
  source: 'all' | StockMovementSource;
  orderStatus: 'all' | OrderStatus;
}>;

//===================================================================

export type StockMovementRow = Readonly<{
  id: string;
  orderId?: string;
  date: string;
  dateValue: string;
  eventType: string;
  eventTypeValue: StockMovementEventType;
  quantity: string;
  quantityValue: number;
  price: string;
  totalAmount: string;
  orderNumber: string;
  orderStatus?: OrderStatus;
  rejectedByType?: OrderCreatedByType;
  source: string;
  sourceValue: StockMovementSource;
  comment: string;
}>;

//===================================================================

export const DEFAULT_STOCK_MOVEMENT_FILTERS: StockMovementFilters = {
  date: { from: '', to: '' },
  eventType: 'all',
  source: 'all',
  orderStatus: 'all',
};

//===================================================================

export const ORDER_STATUS_OPTIONS: Array<SelectOption<'all' | OrderStatus>> = [
  { value: 'all', label: 'All' },
  { value: 'new', label: ORDER_STATUS_PRESENTATION.new.label },
  { value: 'in_progress', label: ORDER_STATUS_PRESENTATION.in_progress.label },
  { value: 'successful', label: ORDER_STATUS_PRESENTATION.successful.label },
  { value: 'rejected', label: ORDER_STATUS_PRESENTATION.rejected.label },
];

//===================================================================

export const PRODUCT_TAB_ROWS_PER_PAGE_OPTIONS: RowsPerPageValue[] = [
  20, 50, 100,
];

//===================================================================

const STOCK_EVENT_LABELS: Record<StockMovementEventType, string> = {
  arrival: 'Stock arrival',
  reserve: 'Reserved in order',
  release: 'Reserve released',
  write_off: 'Stock write-off',
  adjustment: 'Stock adjustment',
};

const STOCK_SOURCE_LABELS: Record<StockMovementSource, string> = {
  pharmacy_stock: 'Pharmacy stock',
  client_order: 'Client order',
};

//===================================================================

export function getStockMovementRows(
  movements: ProductStockMovement[],
  filters: StockMovementFilters
): StockMovementRow[] {
  return movements
    .map((movement): StockMovementRow => {
      const quantityValue = ['release', 'write_off'].includes(
        movement.eventType
      )
        ? -movement.quantity
        : movement.quantity;

      return {
        id: movement.id,
        ...(movement.orderId ? { orderId: movement.orderId } : {}),

        date: formatShortDate(movement.occurredAt) ?? '—',
        dateValue: movement.occurredAt,
        eventType: STOCK_EVENT_LABELS[movement.eventType],
        eventTypeValue: movement.eventType,
        quantity: `${quantityValue > 0 ? '+' : ''}${quantityValue}`,
        quantityValue,
        price: formatAmount(movement.unitPrice) ?? '—',
        totalAmount: formatAmount(movement.movementValue) ?? '—',
        orderNumber: movement.orderNumber ?? '—',

        ...(movement.orderStatus ? { orderStatus: movement.orderStatus } : {}),

        ...(movement.orderStatus === 'rejected' && movement.rejectedByType
          ? { rejectedByType: movement.rejectedByType }
          : {}),

        source: STOCK_SOURCE_LABELS[movement.source],
        sourceValue: movement.source,
        comment: movement.comment,
      };
    })
    .filter((row) => {
      if (
        filters.eventType !== 'all' &&
        row.eventTypeValue !== filters.eventType
      )
        return false;

      if (filters.source !== 'all' && row.sourceValue !== filters.source)
        return false;

      if (
        filters.orderStatus !== 'all' &&
        row.orderStatus !== filters.orderStatus
      )
        return false;

      if (filters.date.from && row.dateValue < filters.date.from) return false;

      if (filters.date.to && row.dateValue > `${filters.date.to}T23:59:59.999Z`)
        return false;

      return true;
    })
    .sort(
      (a, b) =>
        new Date(b.dateValue).getTime() - new Date(a.dateValue).getTime()
    );
}

//===================================================================

export function paginateRows<T>(rows: T[], page: number, perPage: number): T[] {
  return rows.slice((page - 1) * perPage, page * perPage);
}

//===================================================================

export function getTotalPages(total: number, perPage: number): number {
  return Math.ceil(total / perPage);
}
