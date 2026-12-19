import type { ApiPaginationResponse } from '../api';

import type {
  Currency,
  DeliveryMethod,
  OrderCreatedByType,
  OrderStatus,
  PaymentMethod,
} from '../orders';

import type {
  CalendarDateString,
  EntityId,
  ISODateTimeString,
} from '../primitives';

//===================================================================

export type AdminOrderScope =
  | 'global'
  | 'owner'
  | 'pharmacy'
  | 'product'
  | 'client';

//===================================================================

export type AdminOrderOptionKind = 'owner' | 'pharmacy' | 'client' | 'order';

//===================================================================

export type AdminOrderListPerPage = 20 | 50 | 100;

//===================================================================

// Request transport types allow omitted pagination (the server supplies
// defaults). The strict query parser validates the combinations of fields,
// in particular the fixed parent and owner -> pharmacy dependency.
type AdminOrderQueryFields = Readonly<{
  scope: AdminOrderScope;
  scopeId?: EntityId;
  ownerId?: EntityId;
  pharmacyId?: EntityId;
  clientId?: EntityId;
  orderId?: EntityId;
  orderNumber?: string;
  dateFrom?: string;
  dateTo?: string;
  status?: OrderStatus;
  deliveryMethod?: DeliveryMethod;
  paymentMethod?: PaymentMethod;
  createdByType?: OrderCreatedByType;
  page?: number;
}>;

//===================================================================

export type AdminOrderListQuery = AdminOrderQueryFields &
  Readonly<{ perPage?: AdminOrderListPerPage }>;

//===================================================================

export type AdminOrderOptionsQuery = AdminOrderQueryFields &
  Readonly<{
    kind: AdminOrderOptionKind;
    search?: string;
    selectedId?: EntityId;
    perPage?: number;
  }>;

//===================================================================

export type AdminOrderRelation = Readonly<{
  id: EntityId;
  name: string;
  photoUrl?: string;
  exists: boolean;
  canOpen: boolean;
}>;

//===================================================================

export type AdminOrderProductSelection = Readonly<{
  productId: EntityId;
  quantity: number;
  amount: number;
  unitPrice: number | null;
  multipleUnitPrices: boolean;
}>;

//===================================================================

// Separate read-only Admin registry DTO, not a full ClientOrder or a
// mutation payload. Historical display identity does not establish access.
export type AdminOrderRow = Readonly<{
  id: EntityId;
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
}>;

//===================================================================

export type AdminOrderStatistics = Readonly<
  Record<OrderStatus, Readonly<{ count: number; amount: number }>>
>;

//===================================================================

export type AdminOrderListResponse = ApiPaginationResponse<AdminOrderRow> &
  Readonly<{
    statistics: AdminOrderStatistics;
    earliestCreatedAt: CalendarDateString | null;
    availableOrderDates: readonly CalendarDateString[];
  }>;

//===================================================================

export type AdminOrderOption = Readonly<{
  id: EntityId;
  label: string;
  photoUrl?: string;
}>;

//===================================================================

export type AdminOrderOptionsResponse =
  ApiPaginationResponse<AdminOrderOption> &
    Readonly<{
      // Exact restored identity is separate from the paginated candidate list.
      selected: AdminOrderOption | null;
    }>;
