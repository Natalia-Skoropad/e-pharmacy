import type {
  Currency,
  DeliveryMethod,
  OrderCreatedByType,
  OrderStatus,
  PaymentMethod,
} from '../../orders/order';

import type { CalendarDateString, ISODateTimeString } from '../../shared/date';
import type { ProductCategorySnapshotDto } from '../../catalog/product-category';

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

// Historical product lines with optional legacy rating fallback.
// No offer ID, live inventory or current price.
export type AdminOrderDetailItem = {
  id: string;
  productId: string;
  name: string;
  article: string;
  imageUrl?: string;
  rating?: number;
  reviewsCount?: number;
  category?: ProductCategorySnapshotDto;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  exists: boolean;
  canOpen: boolean;
};

//===============================================================

export type AdminOrderDetailResponse = Omit<
  AdminOrderRow,
  'productSelection'
> & {
  items: AdminOrderDetailItem[];
  rejectionReason?: string;
  rejectionReasonCode?: string;
  rejectedAt?: ISODateTimeString;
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

//===================================================================

/** Historical order delivery snapshot. No current client profile fallback. */
export type AdminOrderDeliveryResponse = {
  id: string;
  method: DeliveryMethod;

  recipient?: {
    name?: string;
    phone?: string;
    address?: string;
  };

  pickup?: {
    phone?: string;
    email?: string;
    workingHours?: string;
    address?: string;
  };
};

//===================================================================

export type AdminOrderBankDetails = {
  recipientName?: string;
  taxId?: string;
  iban?: string;
  bankName?: string;
  paymentPurpose?: string;
  receiptEmail?: string;
};

//===================================================================

/** Restricted is independent of whether a saved bank snapshot exists. */
export type AdminOrderPaymentResponse = {
  id: string;
  method: PaymentMethod;

  bankDetailsState:
    | 'not_applicable'
    | 'restricted'
    | 'unavailable'
    | 'available';

  bankDetails?: AdminOrderBankDetails;
};
