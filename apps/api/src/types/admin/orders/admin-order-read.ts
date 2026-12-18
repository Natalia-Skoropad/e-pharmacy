import type {
  Currency,
  DeliveryMethod,
  OrderCreatedByType,
  OrderStatus,
  PaymentMethod,
} from '../../orders/order';

import type { CalendarDateString, ISODateTimeString } from '../../shared/date';

//===============================================================

export type AdminOrderRelation = {
  id: string;
  name: string;
  photoUrl?: string;
  exists: boolean;
  canOpen: boolean;
};

//===============================================================

export type AdminOrderProductSelection = {
  productId: string;
  quantity: number;
  amount: number;
  unitPrice: number | null;
  multipleUnitPrices: boolean;
};

//===============================================================

// Intentionally independent of OrderResponseDto: no contacts, bank details,
// internal manager comments/history, inventory, or full Order items.
export type AdminOrderRow = {
  id: string;
  orderNumber: string;
  createdAt: ISODateTimeString;
  status: OrderStatus;
  createdByType: OrderCreatedByType;
  paymentMethod: PaymentMethod;
  deliveryMethod: DeliveryMethod;
  totalItems: number;
  totalPrice: number;
  currency: Currency;
  clientComment?: string;
  rejectedByType?: 'manager' | 'client';
  owner: AdminOrderRelation | null;
  pharmacy: AdminOrderRelation;
  client: AdminOrderRelation;
  productSelection?: AdminOrderProductSelection;
};

//===============================================================

export type AdminOrderStatistics = Record<
  OrderStatus,
  { count: number; amount: number }
>;

//===============================================================

export type AdminOrderListResponse = {
  items: AdminOrderRow[];
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
  statistics: AdminOrderStatistics;
  earliestCreatedAt: CalendarDateString | null;
  availableOrderDates: CalendarDateString[];
};

//===============================================================

export type AdminOrderOption = {
  id: string;
  label: string;
  photoUrl?: string;
};

//===============================================================

export type AdminOrderOptionsResponse = {
  items: AdminOrderOption[];
  page: number;
  perPage: number;
  total: number;
  totalPages: number;

  // Restored identity, independent of search and page. Never injected into items.
  selected: AdminOrderOption | null;
};
