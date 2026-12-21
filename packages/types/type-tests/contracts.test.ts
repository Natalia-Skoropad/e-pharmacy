// cspell:words iban

import type { ApiPaginationResponse } from '../src/api';

import type {
  AdminOrderDetailResponse,
  AdminOrderDeliveryResponse,
  AdminOrderPaymentResponse,
  AdminOrderListQuery,
  AdminOrderListResponse,
  AdminOrderOptionsQuery,
  AdminOrderOptionsResponse,
  AdminOrderRow,
} from '../src/admin';

import type {
  CheckoutOrderPayload,
  ClientOrder,
  OrderStatus,
} from '../src/orders';

import type {
  CompletePharmacyBankDetails,
  EditablePharmacyBankDetails,
  PharmacyLocation,
  PharmacyLocationDraft,
} from '../src/pharmacies';

import type {
  CalendarDateString,
  EntityId,
  ISODateTimeString,
} from '../src/primitives';

import type {
  ProductRequestResponseDto,
  ProductRequestStatus,
} from '../src/product-requests';

//===================================================================
// Dates are intentionally different contracts.

declare const calendarDate: CalendarDateString;
declare const instant: ISODateTimeString;

// @ts-expect-error A calendar date is not an instant in time.
const timestamp: ISODateTimeString = calendarDate;

void instant;
void timestamp;

//===================================================================
// Delivery is discriminated by deliveryMethod.

declare const pharmacyId: EntityId;

declare const postalDetails: {
  recipientName: string;
  recipientPhone: string;
  address: string;
};

const pickup: CheckoutOrderPayload = {
  pharmacyId,
  expectedCartRevision: 4,
  groupFingerprint: '{\"cart\":\"reviewed\"}',
  paymentMethod: 'cash',
  deliveryMethod: 'pickup',
};

// @ts-expect-error Pickup cannot contain postal delivery details.
pickup.deliveryDetails = postalDetails;

//===================================================================
// Editable bank details cannot be used as complete checkout details.

const editable: EditablePharmacyBankDetails = {
  iban: 'UA000000000000000000000000000',
};

// @ts-expect-error Incomplete bank details are not checkout-ready.
const complete: CompletePharmacyBankDetails = editable;

void complete;

//===================================================================
// Raw transport data is not a normalized pharmacy view model.

type ProductRequestRowViewModel = Readonly<{
  id: EntityId;
  requestNumber: string;
  createdAt: ISODateTimeString;
  status: ProductRequestStatus;
}>;

declare const dto: ProductRequestResponseDto;

// @ts-expect-error Raw optional transport data is not a normalized row.
const row: ProductRequestRowViewModel = dto;

void row;

//===================================================================
// Pagination metadata is mandatory and response snapshots are readonly.

declare const paginated: ApiPaginationResponse<{ id: EntityId }>;

void paginated.page;
void paginated.perPage;
void paginated.total;
void paginated.totalPages;
void paginated.items;

// @ts-expect-error API response arrays are readonly snapshots.
paginated.items.push({ id: pharmacyId });

// @ts-expect-error Pagination response requires all metadata fields.
const incompletePagination: ApiPaginationResponse<{ id: EntityId }> = {
  items: [],
  page: 1,
  total: 0,
  totalPages: 1,
};

void incompletePagination;

//===================================================================
// Client-order snapshots match the transport contract and stay readonly.

declare const clientOrder: ClientOrder;

void clientOrder.createdByType;
void clientOrder.managerCommentsCount;
void clientOrder.pharmacyWorkingHours;
void clientOrder.items[0]?.availableQuantity;
void clientOrder.items[0]?.currentPrice;

// @ts-expect-error API response fields are readonly snapshots.
clientOrder.managerCommentsCount = 0;

// @ts-expect-error API response item arrays are readonly snapshots.
clientOrder.items.push(clientOrder.items[0]);

//===================================================================
// Status mappings must remain exhaustive.

const labels = {
  new: 'New',
  in_progress: 'In progress',
  successful: 'Successful',
  rejected: 'Rejected',
} satisfies Record<OrderStatus, string>;

void labels;

//===================================================================
// Payload/form state remains mutable.

const editablePayload: EditablePharmacyBankDetails = {};
editablePayload.iban = 'UA111111111111111111111111111';

//===================================================================
// Pharmacy location drafts may be incomplete; verification locations may not.

const draftLocation: PharmacyLocationDraft = {
  settlement: 'Bolhrad',
};

// @ts-expect-error A draft without address/countryCode is not verification-ready.
const verificationLocationFromDraft: PharmacyLocation = draftLocation;

const verificationLocation: PharmacyLocation = {
  address: '36 Bolharskykh Opolchentsiv Street',
  settlement: 'Bolhrad',
  countryCode: 'UA',

  geo: {
    type: 'Point',
    coordinates: [28.611, 45.682],
  },
};

const invalidGeoLocation: PharmacyLocation = {
  address: '36 Bolharskykh Opolchentsiv Street',
  settlement: 'Bolhrad',
  countryCode: 'UA',
  // @ts-expect-error GeoJSON Point coordinates must contain exactly two numbers.
  geo: { type: 'Point', coordinates: [28.611, 45.682, 0] },
};

void verificationLocationFromDraft;
void verificationLocation;
void invalidGeoLocation;

//===================================================================
// Admin Order read data is a minimal readonly snapshot, not a mutation DTO.

declare const adminOrder: AdminOrderRow;
declare const adminOrderList: AdminOrderListResponse;
declare const adminOrderOptions: AdminOrderOptionsResponse;

const adminOrderQuery: AdminOrderListQuery = {
  scope: 'owner',
  scopeId: pharmacyId,
  perPage: 50,
};

const adminOrderOptionQuery: AdminOrderOptionsQuery = {
  scope: 'global',
  kind: 'owner',
};

void adminOrderQuery;
void adminOrderOptionQuery;
void adminOrder.owner?.canOpen;
void adminOrder.productSelection?.multipleUnitPrices;
void adminOrderOptions.selected?.id;

const orderInstant: ISODateTimeString = adminOrder.createdAt;

const availableOrderDate: CalendarDateString | undefined =
  adminOrderList.availableOrderDates[0];

void orderInstant;
void availableOrderDate;

const invalidAdminOrderPage: AdminOrderListQuery = {
  scope: 'global',
  // @ts-expect-error Orders registry pagination only supports 20, 50, 100.
  perPage: 25,
};

void invalidAdminOrderPage;

// @ts-expect-error Scope is required, no implicit global fallback.
const missingAdminOrderScope: AdminOrderListQuery = { page: 1 };

void missingAdminOrderScope;

// @ts-expect-error Client-order mutation payloads and private fields are not registry fields.
void adminOrder.managerComment;

// @ts-expect-error No bank details in the registry.
void adminOrder.bankDetails;

// @ts-expect-error No full item lines in the registry.
void adminOrder.items;

// @ts-expect-error The real owner may be unavailable.
const ownerId: string = adminOrder.owner.id;

void ownerId;

// @ts-expect-error Read-only registry snapshots must not be mutated.
adminOrder.status = 'successful';

// @ts-expect-error Nested relations are readonly.
adminOrder.pharmacy.canOpen = true;

// @ts-expect-error Statistics counts cannot be overwritten.
adminOrderList.statistics.new.count = 0;

// @ts-expect-error The list is readonly.
adminOrderList.items.push(adminOrder);

// @ts-expect-error The selected identity is separate and nullable.
const selectedId: string = adminOrderOptions.selected.id;

void selectedId;

//===================================================================

declare const adminOrderDetail: AdminOrderDetailResponse;

void adminOrderDetail.items[0]?.category?.name;
void adminOrderDetail.items[0]?.canOpen;

// @ts-expect-error Detail rows never expose scoped registry product selection.
void adminOrderDetail.productSelection;

// @ts-expect-error No private manager comments.
void adminOrderDetail.managerComment;

// @ts-expect-error No offer IDs.
void adminOrderDetail.items[0]?.productOfferId;

// @ts-expect-error Historical detail quantities are readonly.
adminOrderDetail.items[0]!.quantity = 10;

// @ts-expect-error Detail product lines are readonly.
adminOrderDetail.items.pop();

//===================================================================

declare const adminOrderDelivery: AdminOrderDeliveryResponse;
declare const adminOrderPayment: AdminOrderPaymentResponse;

// @ts-expect-error Historical recipient fields are readonly.
adminOrderDelivery.recipient!.address = 'changed';

// @ts-expect-error Historical bank fields are readonly.
adminOrderPayment.bankDetails!.iban = 'changed';

// @ts-expect-error Core order details cannot expose bank snapshot.
void adminOrderDetail.bankDetails;

// @ts-expect-error Core order details cannot expose delivery recipient.
void adminOrderDetail.recipient;

// @ts-expect-error Delivery data never contains current client profiles.
void adminOrderDelivery.clientSnapshot;
