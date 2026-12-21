import { Types } from 'mongoose';

import { HTTP_STATUS } from '../../../constants/http/httpStatus';
import { API_MESSAGES } from '../../../constants/shared/messages';

import { Order } from '../../../models/orders/order.model';
import { adminOrderParamsSchema } from '../../../schemas/admin/orders/admin-order-read.schema';

import type { AdminAuthorization } from '../../../types/admin/access/admin-access';
import type { OrderEntity } from '../../../types/orders/order';

import type {
  AdminOrderBankDetails,
  AdminOrderDeliveryResponse,
  AdminOrderPaymentResponse,
} from '../../../types/admin/orders/admin-order-read';

import { httpError } from '../../../utils/http/httpError';

import { assertAdminOrderReadAccess } from './admin-order-access';

//===============================================================

function orderId(input: unknown): Types.ObjectId {
  const parsed = adminOrderParamsSchema.safeParse(input);

  if (!parsed.success)
    throw httpError(HTTP_STATUS.BAD_REQUEST, API_MESSAGES.VALIDATION_ERROR);

  return new Types.ObjectId(parsed.data.orderId);
}

//===============================================================

function notFound(): never {
  throw httpError(HTTP_STATUS.NOT_FOUND, 'Order was not found.');
}

//===============================================================

// Preserve recorded values; empty or malformed legacy fields are absent.
function saved(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

//===============================================================

type DeliverySource = Pick<OrderEntity, 'delivery' | 'pharmacySnapshot'>;

//===============================================================

export async function getAdminOrderDeliveryService(
  authorization: AdminAuthorization | null | undefined,
  input: unknown
): Promise<AdminOrderDeliveryResponse> {
  assertAdminOrderReadAccess(authorization, 'detail');

  const id = orderId(input);

  const order = await Order.findById(id)
    .select(
      [
        'delivery.method',
        'delivery.details.recipientName',
        'delivery.details.recipientPhone',
        'delivery.details.address',
        'pharmacySnapshot.phone',
        'pharmacySnapshot.email',
        'pharmacySnapshot.workingHours',
        'pharmacySnapshot.location.address',
        'pharmacySnapshot.location.settlement',
        'pharmacySnapshot.location.region',
        'pharmacySnapshot.address',
        'pharmacySnapshot.city',
      ].join(' ')
    )
    .lean<DeliverySource | null>();

  if (!order) return notFound();

  if (order.delivery.method === 'postal_delivery') {
    const details = order.delivery.details;

    return {
      id: String(id),
      method: 'postal_delivery',

      recipient: {
        name: saved(details?.recipientName),
        phone: saved(details?.recipientPhone),
        address: saved(details?.address),
      },
    };
  }

  if (order.delivery.method !== 'pickup')
    throw httpError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      'Invalid saved delivery method.'
    );

  const pharmacy = order.pharmacySnapshot;
  const location = pharmacy?.location;

  const address = [
    saved(location?.address) ?? saved(pharmacy?.address),
    saved(location?.settlement) ?? saved(pharmacy?.city),
    saved(location?.region),
  ]
    .filter(Boolean)
    .join(', ');

  return {
    id: String(id),
    method: 'pickup',

    pickup: {
      phone: saved(pharmacy?.phone),
      email: saved(pharmacy?.email),
      workingHours: saved(pharmacy?.workingHours),
      address: saved(address),
    },
  };
}

//===============================================================

const BANK_FIELDS = [
  'recipientName',
  'taxId',
  'iban',
  'bankName',
  'paymentPurpose',
  'receiptEmail',
] as const satisfies readonly (keyof AdminOrderBankDetails)[];

//===============================================================

type PaymentSource = Pick<OrderEntity, 'paymentMethod' | 'pharmacySnapshot'>;

//===============================================================

export async function getAdminOrderPaymentService(
  authorization: AdminAuthorization | null | undefined,
  input: unknown
): Promise<AdminOrderPaymentResponse> {
  const access = assertAdminOrderReadAccess(authorization, 'detail');
  const id = orderId(input);

  // No bank fields in the DB projection without the extra permission.
  // One snapshot read keeps the selected method and historical details coherent.
  const projection = [
    'paymentMethod',
    ...(access.canViewBankDetails
      ? BANK_FIELDS.map((field) => `pharmacySnapshot.bankDetails.${field}`)
      : []),
  ].join(' ');

  const order = await Order.findById(id)
    .select(projection)
    .lean<PaymentSource | null>();

  if (!order) return notFound();

  if (order.paymentMethod === 'cash')
    return {
      id: String(id),
      method: 'cash',
      bankDetailsState: 'not_applicable',
    };

  if (order.paymentMethod !== 'bank_transfer')
    throw httpError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      'Invalid saved payment method.'
    );

  const base = { id: String(id), method: 'bank_transfer' as const };

  if (!access.canViewBankDetails)
    return { ...base, bankDetailsState: 'restricted' };

  const snapshot = order.pharmacySnapshot?.bankDetails;
  const bankDetails: AdminOrderBankDetails = {};

  for (const field of BANK_FIELDS) {
    const value = saved(snapshot?.[field]);

    if (value !== undefined) bankDetails[field] = value;
  }

  return Object.keys(bankDetails).length
    ? { ...base, bankDetailsState: 'available', bankDetails }
    : { ...base, bankDetailsState: 'unavailable' };
}
