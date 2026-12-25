'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import {
  CalendarDays,
  CreditCard,
  CircleDollarSign,
  MapPin,
  Building2,
  PackageSearch,
  Package,
  CircleX,
  MessageSquareText,
  PackageCheck,
  Phone,
  Truck,
  UserRound,
} from 'lucide-react';

import {
  DELIVERY_METHOD_LABELS,
  ORDER_STATUS_PRESENTATION,
  PAYMENT_METHOD_LABELS,
} from '@e-pharmacy/config/presentation';

import {
  CLIENT_ORDER_CANCEL_REASONS,
  findReasonCode,
} from '@e-pharmacy/config/reasons';

import { Button, SvgIcon } from '@e-pharmacy/ui/primitives';
import { ReasonModal } from '@e-pharmacy/ui/overlays';
import { CategoryIcon } from '@e-pharmacy/ui/forms';
import { useToast } from '@e-pharmacy/ui/feedback';
import { LinkButton } from '@e-pharmacy/ui/navigation';
import { formatInitials, RatingSummary } from '@e-pharmacy/ui/data-display';
import { ShimmerImage, TableImagePreview } from '@e-pharmacy/ui/media';
import { Container } from '@e-pharmacy/ui/layout';
import { Breadcrumbs } from '@e-pharmacy/ui/navigation';
import type { BreadcrumbItem } from '@e-pharmacy/ui/navigation';

import {
  OrderRejectionSourceBadge,
  StatusBadge,
} from '@e-pharmacy/ui/statistics';

import { useAuth } from '@e-pharmacy/auth/react';
import type { ClientOrder } from '@e-pharmacy/types/orders';

import { formatDateTime } from '@e-pharmacy/utils/date';
import { formatMoney } from '@e-pharmacy/utils/money';
import { formatPharmacyLocation } from '@e-pharmacy/utils/strings';

import { ROUTES, buildProductPath, buildPharmacyPath } from '@/lib/routes';
import { cancelClientOrder, getOrderDetails } from '@/lib/api/browser';

import OrderDetailsPageSkeleton from './OrderDetailsPageSkeleton';

import css from './OrderDetailsPageContent.module.css';

//===================================================================

type OrderDetailsPageContentProps = {
  orderId: string;
};

//===================================================================

function OrderDetailsPageContent({ orderId }: OrderDetailsPageContentProps) {
  const { user, isAuthenticated, isBootstrapping } = useAuth();

  if (isBootstrapping) return <OrderDetailsPageSkeleton />;
  if (!isAuthenticated || !user?.id) return <OrderUnavailable />;

  // A new actor or route must start with a fresh snapshot and cancellation state.
  return (
    <AuthenticatedOrderDetails
      key={JSON.stringify([user.id, orderId])}
      orderId={orderId}
    />
  );
}

//===================================================================

function AuthenticatedOrderDetails({ orderId }: OrderDetailsPageContentProps) {
  const [order, setOrder] = useState<ClientOrder | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState('');
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const toast = useToast();
  const lifetime = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;

    async function fetchOrder() {
      try {
        const response = await getOrderDetails(orderId, {
          signal: controller.signal,
        });

        if (!controller.signal.aborted) setOrder(response.order);
      } catch {
        if (controller.signal.aborted) return;

        setOrder(null);
        setError('Order was not found or is not available for this account.');
      } finally {
        if (!controller.signal.aborted) setIsLoaded(true);
      }
    }

    void fetchOrder();

    return () => {
      controller.abort();
    };
  }, [orderId]);

  const breadcrumbs = useMemo<BreadcrumbItem[]>(
    () => getOrderBreadcrumbs(order?.orderNumber),
    [order]
  );

  if (!isLoaded) {
    return <OrderDetailsPageSkeleton />;
  }

  if (!order) return <OrderUnavailable error={error} />;

  const pharmacyHref = buildPharmacyPath(order.pharmacyName, order.pharmacyId);
  const canCancelOrder = order.status === 'new';

  const confirmCancellation = async () => {
    if (isCancelling || !canCancelOrder || cancelReason.trim().length < 10) {
      return;
    }

    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted) return;

    const reasonCode = findReasonCode(
      cancelReason,
      CLIENT_ORDER_CANCEL_REASONS
    );

    setIsCancelling(true);
    setCancelError('');

    try {
      const response = await cancelClientOrder(
        order.id,
        {
          reasonCode,

          ...(reasonCode === 'other'
            ? { otherReason: cancelReason.trim() }
            : {}),
        },
        { signal }
      );

      if (signal.aborted) return;

      setOrder(response.order);
      setIsCancelOpen(false);
      setCancelReason('');
      toast.success('Order cancelled. Reserved products have been released.');
    } catch {
      if (signal.aborted) return;

      setCancelError(
        'Could not cancel the order. Refresh its status and try again.'
      );

      try {
        const latest = await getOrderDetails(order.id, { signal });

        if (!signal.aborted) setOrder(latest.order);
      } catch {
        // Keep the original cancellation error visible.
      }
    } finally {
      if (!signal.aborted) setIsCancelling(false);
    }
  };

  const hasDeliveryDetails =
    order.delivery.method === 'postal_delivery' &&
    Boolean(order.delivery.details);

  return (
    <main className={css.page}>
      <section className={css.section} aria-labelledby="order-title">
        <Container>
          <Breadcrumbs items={breadcrumbs} />

          <div className={css.hero}>
            <div>
              <h1 className={css.title} id="order-title">
                Order {order.orderNumber}
              </h1>
              <p className={css.text}>
                Review the confirmed pharmacy order and order details.
              </p>
            </div>

            <div className={css.statusBadges}>
              <StatusBadge {...ORDER_STATUS_PRESENTATION[order.status]} />
              <OrderRejectionSourceBadge
                status={order.status}
                rejectedByType={order.rejectedByType}
              />
            </div>
          </div>

          <div className={css.orderShell}>
            {order.status === 'rejected' && order.rejectionReason ? (
              <section
                className={css.rejectionCard}
                aria-labelledby="order-rejection-title"
              >
                <MessageSquareText size={20} aria-hidden="true" />
                <div>
                  <h2 id="order-rejection-title">Rejection reason</h2>
                  <p>{order.rejectionReason}</p>
                </div>
              </section>
            ) : null}

            <div className={css.orderMain}>
              <article className={css.order} aria-labelledby="order-title">
                <div className={css.pharmacyHead}>
                  <div className={css.pharmacyIdentity}>
                    <TableImagePreview
                      src={order.pharmacyImageUrl}
                      alt={`${order.pharmacyName} photo`}
                      fallback={formatInitials(order.pharmacyName, 'P')}
                      size={70}
                    />

                    <div>
                      {order.pharmacyLocation ? (
                        <p className={css.kicker}>
                          {formatPharmacyLocation({
                            settlement: order.pharmacyLocation.settlement,
                            region: order.pharmacyLocation.region,
                          })}
                        </p>
                      ) : null}
                      <h2 className={css.pharmacyTitle}>
                        {order.pharmacyName}
                      </h2>

                      <RatingSummary
                        rating={order.pharmacyRating}
                        reviewsCount={order.pharmacyReviewsCount ?? 0}
                        size="sm"
                      />
                    </div>
                  </div>

                  <div className={css.pharmacyActions}>
                    <LinkButton
                      className={css.pharmacyDetailsLink}
                      href={pharmacyHref}
                      variant="secondary"
                      size="sm"
                      iconLeft={<Building2 size={16} aria-hidden="true" />}
                    >
                      Pharmacy details
                    </LinkButton>
                    {canCancelOrder ? (
                      <Button
                        className={css.cancelOrderButton}
                        type="button"
                        variant="ghost"
                        size="sm"
                        iconLeft={<CircleX size={16} aria-hidden="true" />}
                        onClick={() => {
                          setCancelReason('');
                          setCancelError('');
                          setIsCancelOpen(true);
                        }}
                      >
                        Cancel order
                      </Button>
                    ) : null}
                  </div>
                </div>

                <ul className={css.itemList}>
                  {order.items.map((item) => (
                    <li className={css.itemCard} key={item.id}>
                      <div className={css.imageWrap}>
                        {item.imageUrl ? (
                          <ShimmerImage
                            className={css.image}
                            src={item.imageUrl}
                            alt={item.name}
                            sizes="(min-width: 768px) 140px, 120px"
                          />
                        ) : (
                          <div className={css.imageFallback} aria-hidden="true">
                            <SvgIcon name="icon-shopping-cart" size={28} />
                          </div>
                        )}
                      </div>

                      <div className={css.itemContent}>
                        <div className={css.itemHead}>
                          <div>
                            {item.category ? (
                              <p className={css.itemCategory}>
                                <CategoryIcon
                                  name={item.category.icon}
                                  size={16}
                                />
                                <span>{item.category.name}</span>
                              </p>
                            ) : null}

                            <h3 className={css.itemTitle}>{item.name}</h3>

                            <RatingSummary
                              rating={item.rating ?? 0}
                              reviewsCount={item.reviewsCount ?? 0}
                              size="sm"
                            />
                          </div>
                          <dl className={css.itemPrices}>
                            <div className={css.totalPriceRow}>
                              <dt>Total amount</dt>
                              <dd>{formatMoney(item.totalPrice) ?? '—'}</dd>
                            </div>
                            <div className={css.unitPriceRow}>
                              <dt>Unit price</dt>
                              <dd>{formatMoney(item.unitPrice) ?? '—'}</dd>
                            </div>
                          </dl>
                        </div>

                        <div className={css.itemFooter}>
                          <p className={css.quantityText}>
                            <Package size={17} aria-hidden="true" />
                            Purchased quantity: <strong>{item.quantity}</strong>
                          </p>

                          <LinkButton
                            className={css.productDetailsLink}
                            href={buildProductPath(item.name, item.productId)}
                            variant="secondary"
                            size="sm"
                            iconLeft={
                              <PackageSearch size={16} aria-hidden="true" />
                            }
                          >
                            Product details
                          </LinkButton>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </article>
            </div>

            <aside className={css.summary} aria-labelledby="summary-title">
              <h2 className={css.summaryTitle} id="summary-title">
                Order details
              </h2>

              <dl className={css.detailsList}>
                <div>
                  <dt>
                    <CalendarDays size={16} aria-hidden="true" /> Date
                  </dt>
                  <dd>{formatDateTime(order.createdAt) ?? '—'}</dd>
                </div>
                <div>
                  <dt>
                    <CreditCard size={16} aria-hidden="true" /> Payment method
                  </dt>
                  <dd>{PAYMENT_METHOD_LABELS[order.paymentMethod]}</dd>
                </div>
                <div>
                  <dt>
                    <Truck size={16} aria-hidden="true" /> Delivery method
                  </dt>
                  <dd>{DELIVERY_METHOD_LABELS[order.delivery.method]}</dd>
                </div>

                {hasDeliveryDetails && order.delivery.details?.recipientName ? (
                  <div>
                    <dt>
                      <UserRound size={16} aria-hidden="true" /> Recipient
                    </dt>
                    <dd>{order.delivery.details.recipientName}</dd>
                  </div>
                ) : null}

                {hasDeliveryDetails &&
                order.delivery.details?.recipientPhone ? (
                  <div>
                    <dt>
                      <Phone size={16} aria-hidden="true" /> Recipient phone
                    </dt>
                    <dd>{order.delivery.details.recipientPhone}</dd>
                  </div>
                ) : null}

                {hasDeliveryDetails && order.delivery.details?.address ? (
                  <div>
                    <dt>
                      <MapPin size={16} aria-hidden="true" /> Delivery address
                    </dt>
                    <dd>{order.delivery.details.address}</dd>
                  </div>
                ) : null}

                <div>
                  <dt>
                    <PackageCheck size={16} aria-hidden="true" /> Items
                  </dt>
                  <dd>{order.totalItems}</dd>
                </div>
                <div>
                  <dt>
                    <CircleDollarSign size={16} aria-hidden="true" /> Total
                  </dt>
                  <dd>{formatMoney(order.totalPrice) ?? '—'}</dd>
                </div>
              </dl>

              {order.comment ? (
                <div className={css.commentCard}>
                  <h3 className={css.commentTitle}>
                    <MessageSquareText size={16} aria-hidden="true" /> Order
                    comment
                  </h3>
                  <p className={css.commentText}>{order.comment}</p>
                </div>
              ) : null}
            </aside>
          </div>
        </Container>
      </section>

      <ReasonModal
        isOpen={isCancelOpen}
        eyebrow="ORDER CANCELLATION"
        title="Cancel this order?"
        description="A cancelled New order cannot be restored. Reserved products will become available again, and your selected reason will be recorded in the order history."
        value={cancelReason}
        reasonOptions={CLIENT_ORDER_CANCEL_REASONS}
        fieldName="clientCancellationReason"
        fieldLabel="Other cancellation reason"
        placeholder="Explain why you would like to cancel this order..."
        maxLength={500}
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        tone="danger"
        error={
          cancelReason.trim().length < 10
            ? 'Choose a reason or enter at least 10 characters.'
            : ''
        }
        requestError={cancelError}
        isLoading={isCancelling}
        onValueChange={setCancelReason}
        onCancel={() => {
          setCancelError('');
          setIsCancelOpen(false);
        }}
        onConfirm={() => void confirmCancellation()}
      />
    </main>
  );
}

//===================================================================

function getOrderBreadcrumbs(orderNumber?: string): BreadcrumbItem[] {
  return [
    { label: 'Home', href: ROUTES.HOME },
    { label: 'Profile', href: ROUTES.PROFILE },
    { label: 'Orders', href: `${ROUTES.PROFILE}/orders` },
    { label: orderNumber ?? 'Order details' },
  ];
}

//===================================================================

function OrderUnavailable({ error }: Readonly<{ error?: string }>) {
  const breadcrumbs = getOrderBreadcrumbs();

  return (
    <main className={css.page}>
      <section className={css.section} aria-labelledby="order-title">
        <Container>
          <Breadcrumbs items={breadcrumbs} />

          <div className={css.emptyCard}>
            <h1 className={css.title} id="order-title">
              Order was not found
            </h1>

            <p className={css.text}>
              {error || 'This private order is not available for this account.'}
            </p>

            <LinkButton href={ROUTES.PROFILE}>Back to profile</LinkButton>
          </div>
        </Container>
      </section>
    </main>
  );
}

export default OrderDetailsPageContent;
