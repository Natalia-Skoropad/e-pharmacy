'use client';

import { useEffect, useState } from 'react';

import {
  Clock,
  CreditCard,
  Info,
  Mail,
  MapPin,
  Phone,
  Truck,
  Wallet,
} from 'lucide-react';

import {
  DELIVERY_METHOD_LABELS,
  PAYMENT_METHOD_LABELS,
} from '@e-pharmacy/config/presentation';

import type {
  AdminOrderBankDetails,
  AdminOrderDeliveryResponse,
  AdminOrderDetailResponse,
  AdminOrderPaymentResponse,
} from '@e-pharmacy/types/admin';

import {
  AddressInput,
  NameInput,
  PhoneInput,
  RadioOption,
} from '@e-pharmacy/ui/forms';

import { CopyButton } from '@e-pharmacy/ui/primitives';
import { useToast } from '@e-pharmacy/ui/feedback';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  USER_ADDRESS_MAX_LENGTH,
  USER_NAME_MAX_LENGTH,
  USER_PHONE_MAX_LENGTH,
} from '@e-pharmacy/validation/order';

import { getWorkingHoursDisplayItems } from '@e-pharmacy/validation/pharmacy';

import {
  getAdminOrderDelivery,
  getAdminOrderPayment,
} from '@/lib/api/browser/admin-orders.api';

import {
  getAdminOrderDetailCurrentResult,
  loadAdminOrderDetailResource,
  type AdminOrderDetailSnapshot,
} from './admin-order-detail-resource';

import css from './AdminOrderMethodTab.module.css';

//===================================================================

type MethodTab = 'delivery-method' | 'payment-method';

//===================================================================

type MethodData = AdminOrderDeliveryResponse | AdminOrderPaymentResponse;

//===================================================================

const noop = () => {};

//===================================================================

function CopyValue({
  label,
  value,
}: Readonly<{ label: string; value: string }>) {
  const toast = useToast();

  return (
    <CopyButton
      label={`Copy ${label} ${value}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          toast.success(`${label} copied.`);
        } catch {
          toast.error(`Could not copy ${label.toLowerCase()}.`);
        }
      }}
    />
  );
}

//===================================================================

function MethodOptions<T extends string>({
  name,
  method,
  labels,
}: Readonly<{ name: string; method: T; labels: Readonly<Record<T, string>> }>) {
  return (
    <fieldset className={css.methodOptions} disabled>
      <legend className="visually-hidden">{name}</legend>

      {(Object.keys(labels) as T[]).map((value) => (
        <RadioOption
          key={value}
          name={name}
          value={value}
          label={labels[value]}
          checked={method === value}
          disabled
          onChange={noop}
        />
      ))}
    </fieldset>
  );
}

//===================================================================

export function AdminOrderDeliveryContent({
  data,
}: Readonly<{ data: AdminOrderDeliveryResponse }>) {
  if (data.method === 'pickup') {
    const pickup = data.pickup;
    const hours = getWorkingHoursDisplayItems(pickup?.workingHours ?? '') ?? [];

    return (
      <div className={css.infoCard}>
        <h3>Pharmacy details</h3>

        <ul className={css.iconList}>
          {pickup?.phone ? (
            <li>
              <Phone size={18} aria-hidden="true" />
              <span>{pickup.phone}</span>
            </li>
          ) : null}

          {pickup?.email ? (
            <li>
              <Mail size={18} aria-hidden="true" />

              <span className={css.emailActions}>
                <span>{pickup.email}</span>
                <CopyValue label="Pharmacy email" value={pickup.email} />
              </span>
            </li>
          ) : null}

          <li>
            <Clock size={18} aria-hidden="true" />

            {hours.length ? (
              <span className={css.workingHoursList}>
                {hours.map((item) => (
                  <span key={item.day}>
                    <strong>{item.day}:</strong> {item.hours}
                  </span>
                ))}
              </span>
            ) : (
              <span>
                {pickup?.workingHours || 'Working hours are not specified.'}
              </span>
            )}
          </li>

          {pickup?.address ? (
            <li>
              <MapPin size={18} aria-hidden="true" />
              <span>{pickup.address}</span>
            </li>
          ) : null}
        </ul>

        {!pickup?.phone &&
        !pickup?.email &&
        !pickup?.address &&
        !pickup?.workingHours ? (
          <p>No pharmacy details were saved with this order.</p>
        ) : null}
      </div>
    );
  }

  const recipient = data.recipient;

  return (
    <div className={css.detailsStack}>
      <div className={css.deliveryFieldsGrid}>
        <NameInput
          id="admin-order-recipient-name"
          name="recipientName"
          value={recipient?.name ?? ''}
          placeholder="Not specified"
          maxLength={USER_NAME_MAX_LENGTH}
          disabled
          onChange={noop}
        />

        <PhoneInput
          id="admin-order-recipient-phone"
          name="recipientPhone"
          value={recipient?.phone ?? ''}
          placeholder="Not specified"
          maxLength={USER_PHONE_MAX_LENGTH}
          disabled
          onChange={noop}
        />

        <div className={css.deliveryFieldWide}>
          <AddressInput
            id="admin-order-delivery-address"
            name="deliveryAddress"
            value={recipient?.address ?? ''}
            placeholder="Not specified"
            maxLength={USER_ADDRESS_MAX_LENGTH}
            disabled
            onChange={noop}
          />
        </div>
      </div>

      <div className={css.note}>
        <Truck size={18} aria-hidden="true" />
        <p>
          After confirmation, the pharmacy will contact the client to confirm or
          clarify the delivery address.
        </p>
      </div>

      <div className={css.note}>
        <Info size={18} aria-hidden="true" />
        <p>
          Delivery is not included in the product price. The carrier will
          announce the delivery cost separately.
        </p>
      </div>
    </div>
  );
}

//===================================================================

const BANK_ROWS = [
  ['Recipient name', 'recipientName'],
  ['Tax ID / EDRPOU', 'taxId'],
  ['IBAN', 'iban'],
  ['Bank name', 'bankName'],
  ['Payment purpose', 'paymentPurpose'],
  ['Receipt email', 'receiptEmail'],
] as const satisfies readonly (readonly [
  string,
  keyof AdminOrderBankDetails,
])[];

//===================================================================

export function AdminOrderPaymentContent({
  data,
  canViewBankDetails,
}: Readonly<{ data: AdminOrderPaymentResponse; canViewBankDetails: boolean }>) {
  if (data.method === 'cash')
    return (
      <div className={css.infoCard}>
        <Wallet size={20} aria-hidden="true" />
        <h3>Pay when everything is ready</h3>

        <p>
          Cash is paid during pickup or delivery. Please keep the order amount
          ready when the client receives the order.
        </p>
      </div>
    );

  if (!canViewBankDetails || data.bankDetailsState === 'restricted')
    return (
      <div className={css.infoCard}>
        <h3>Bank details</h3>
        <p>Permission required to view bank details.</p>
      </div>
    );

  const details =
    data.bankDetailsState === 'available' ? data.bankDetails : undefined;

  return (
    <div className={css.detailsStack}>
      <div className={css.infoCard}>
        <h3>Bank details</h3>

        {details ? (
          <dl className={css.bankList}>
            {BANK_ROWS.map(([label, field]) => {
              const value = details[field];

              if (field === 'receiptEmail' && !value) return null;

              return (
                <div className={css.bankRow} key={field}>
                  <dt>{label}</dt>
                  <dd>
                    <span>{value ?? 'Not specified'}</span>
                  </dd>

                  {value ? (
                    <span className={css.copyAction}>
                      <CopyValue label={label} value={value} />
                    </span>
                  ) : null}
                </div>
              );
            })}
          </dl>
        ) : (
          <p>No bank details were saved with this order.</p>
        )}
      </div>
      {details?.receiptEmail ? (
        <div className={css.note}>
          <Mail size={20} aria-hidden="true" />
          <p>
            After payment, the client should send the receipt to the pharmacy
            email for faster processing.
          </p>
        </div>
      ) : null}
    </div>
  );
}

//===================================================================

export function AdminOrderMethodTab({
  order,
  tab,
  canViewBankDetails,
}: Readonly<{
  order: AdminOrderDetailResponse;
  tab: MethodTab;
  canViewBankDetails: boolean;
}>) {
  const [retry, setRetry] = useState(0);

  const [snapshot, setSnapshot] =
    useState<AdminOrderDetailSnapshot<MethodData> | null>(null);

  const { id } = order;
  const isDelivery = tab === 'delivery-method';
  const title = isDelivery ? 'Delivery method' : 'Payment method';

  // A mounted active tab owns its request. Its parent keys by order, tab and
  // bank permission so no previous order/tab/authorization data can flash.
  useEffect(() => {
    const controller = new AbortController();
    const read = isDelivery ? getAdminOrderDelivery : getAdminOrderPayment;

    void loadAdminOrderDetailResource<MethodData>(
      id,
      controller.signal,
      read
    ).then((result) => {
      if (!controller.signal.aborted && result.kind !== 'aborted')
        setSnapshot({ orderId: id, retry, result });
    });

    return () => controller.abort();
  }, [id, isDelivery, retry]);

  const current = getAdminOrderDetailCurrentResult(snapshot, id, retry);
  const data = current?.kind === 'success' ? current.data : undefined;
  const delivery = data && !('bankDetailsState' in data) ? data : undefined;
  const payment = data && 'bankDetailsState' in data ? data : undefined;
  const Icon = isDelivery ? Truck : CreditCard;

  return (
    <section className={css.tab}>
      <ProfileSectionHeader
        title={title}
        titleId="admin-order-method-title"
        description={
          isDelivery
            ? 'How the client receives the order.'
            : 'How the client pays for the order.'
        }
        icon={<Icon size={22} aria-hidden="true" />}
      />

      {!current ? (
        <div aria-busy="true">
          <ProfileResourceState
            variant="loading"
            title={`Loading ${title.toLowerCase()}`}
            description="The order information is being loaded."
          />
        </div>
      ) : (
        <section
          className={css.methodCard}
          aria-labelledby="admin-order-method-title"
        >
          <div className={css.methodGrid}>
            {isDelivery ? (
              <MethodOptions
                name="delivery-method"
                method={delivery?.method ?? order.deliveryMethod}
                labels={DELIVERY_METHOD_LABELS}
              />
            ) : (
              <MethodOptions
                name="payment-method"
                method={payment?.method ?? order.paymentMethod}
                labels={PAYMENT_METHOD_LABELS}
              />
            )}

            <div className={css.details}>
              {current.kind === 'error' ? (
                <ProfileResourceState
                  variant="error"
                  title={current.title}
                  description={current.description}
                  onRetry={
                    current.canRetry
                      ? () => setRetry((value) => value + 1)
                      : undefined
                  }
                />
              ) : isDelivery && delivery ? (
                <AdminOrderDeliveryContent data={delivery} />
              ) : !isDelivery && payment ? (
                <AdminOrderPaymentContent
                  data={payment}
                  canViewBankDetails={canViewBankDetails}
                />
              ) : null}
            </div>
          </div>
        </section>
      )}
    </section>
  );
}
