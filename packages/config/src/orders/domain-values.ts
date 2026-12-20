import type {
  AdminOrderListPerPage,
  AdminOrderOptionKind,
  AdminOrderScope,
} from '@e-pharmacy/types/admin';

import type {
  DeliveryMethod,
  OrderCreatedByType,
  OrderStatus,
  PaymentMethod,
} from '@e-pharmacy/types/orders';

import type { Assert, IsExactValueSet } from '../internal/type-assertions';

//===================================================================

export const DELIVERY_METHODS = [
  'pickup',
  'postal_delivery',
] as const satisfies readonly DeliveryMethod[];

//===================================================================

export const PAYMENT_METHODS = [
  'cash',
  'bank_transfer',
] as const satisfies readonly PaymentMethod[];

//===================================================================

export const ORDER_CREATED_BY_TYPES = [
  'client',
  'manager',
] as const satisfies readonly OrderCreatedByType[];

//===================================================================

export const ORDER_STATUSES = [
  'new',
  'in_progress',
  'successful',
  'rejected',
] as const satisfies readonly OrderStatus[];

//===================================================================

type _DeliveryMethodsAreExhaustive = Assert<
  IsExactValueSet<DeliveryMethod, typeof DELIVERY_METHODS>
>;

//===================================================================

type _PaymentMethodsAreExhaustive = Assert<
  IsExactValueSet<PaymentMethod, typeof PAYMENT_METHODS>
>;

//===================================================================

type _OrderCreatedByTypesAreExhaustive = Assert<
  IsExactValueSet<OrderCreatedByType, typeof ORDER_CREATED_BY_TYPES>
>;

//===================================================================

type _OrderStatusesAreExhaustive = Assert<
  IsExactValueSet<OrderStatus, typeof ORDER_STATUSES>
>;

//===================================================================

export const ADMIN_ORDER_SCOPES = [
  'global',
  'owner',
  'pharmacy',
  'product',
  'client',
] as const satisfies readonly AdminOrderScope[];

//===================================================================

export const ADMIN_ORDER_OPTION_KINDS = [
  'owner',
  'pharmacy',
  'client',
  'order',
] as const satisfies readonly AdminOrderOptionKind[];

//===================================================================

export const ADMIN_ORDER_LIST_PER_PAGE_VALUES = [
  20, 50, 100,
] as const satisfies readonly AdminOrderListPerPage[];

//===================================================================

export const ADMIN_ORDER_MAX_PAGE = 10000;

//===================================================================

type _AdminOrderScopesAreExhaustive = Assert<
  IsExactValueSet<AdminOrderScope, typeof ADMIN_ORDER_SCOPES>
>;

//===================================================================

type _AdminOrderOptionKindsAreExhaustive = Assert<
  IsExactValueSet<AdminOrderOptionKind, typeof ADMIN_ORDER_OPTION_KINDS>
>;

//===================================================================

type _AdminOrderListPerPageValuesAreExhaustive = Assert<
  IsExactValueSet<
    AdminOrderListPerPage,
    typeof ADMIN_ORDER_LIST_PER_PAGE_VALUES
  >
>;
