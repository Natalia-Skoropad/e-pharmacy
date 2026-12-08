'use client';

import {
  Boxes,
  CreditCard,
  History,
  MessageSquareText,
  Truck,
} from 'lucide-react';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import { Tabs } from '@e-pharmacy/ui/navigation';

import css from './OrderDetailsPageContent.module.css';

//===================================================================

function OrderHeaderSkeleton({ title }: Readonly<{ title: string }>) {
  return (
    <section className={`${css.contentCard} ${css.headerCard}`}>
      <h1 className="visually-hidden" id="order-details-page-title">
        {title}
      </h1>

      <div className={css.orderHeaderSkeleton} aria-hidden="true">
        <div className={css.skeletonTitleRow}>
          <span className={`${css.skeletonPulse} ${css.skeletonTitleIcon}`} />
          <span className={`${css.skeletonPulse} ${css.skeletonHeading}`} />
        </div>

        <div className={css.skeletonBadgeRow}>
          <span className={`${css.skeletonPulse} ${css.skeletonBadge}`} />
          <span className={`${css.skeletonPulse} ${css.skeletonBadge}`} />
        </div>
        <span className={`${css.skeletonPulse} ${css.skeletonBanner}`} />
      </div>
    </section>
  );
}

//===================================================================

export function CreateOrderLoading() {
  return (
    <main className={css.page} aria-label="Preparing order" aria-busy="true">
      <OrderHeaderSkeleton title="Create order" />

      <section className={css.contentCard}>
        <Tabs
          items={[
            {
              value: 'products',
              label: 'Order products',
              icon: <Boxes size={17} />,
            },
            {
              value: 'delivery',
              label: 'Delivery method',
              icon: <Truck size={17} />,
            },
            {
              value: 'payment',
              label: 'Payment method',
              icon: <CreditCard size={17} />,
            },
          ]}
          activeValue="products"
          ariaLabel="Order details tabs"
          mobileVisibleCount={1}
          tabletVisibleCount={3}
          onChange={() => {}}
        />

        <div className={css.createLoadingState}>
          <ProfileResourceState
            variant="loading"
            title="Loading order editor"
            description="Preparing order details…"
          />
        </div>
      </section>
    </main>
  );
}

//===================================================================

const LABELS = {
  products: {
    title: 'Order products',
    description: 'Loading products in this order.',
    icon: Boxes,
  },

  delivery: {
    title: 'Delivery method',
    description: 'Choose how the client will receive the order.',
    icon: Truck,
  },

  payment: {
    title: 'Payment method',
    description: 'Choose how the client will pay for the order.',
    icon: CreditCard,
  },

  comment: {
    title: 'Order comments',
    description: 'Private comments about this order.',
    icon: MessageSquareText,
  },

  history: {
    title: 'Order history',
    description: 'Review the order timeline.',
    icon: History,
  },
} as const;

//===================================================================

export function OrderDetailsLoadingSkeleton({
  tab,
}: Readonly<{ tab: keyof typeof LABELS }>) {
  const current = LABELS[tab];
  const Icon = current.icon;

  return (
    <main
      className={css.page}
      aria-label="Loading order details"
      aria-busy="true"
    >
      <OrderHeaderSkeleton title="Loading order details" />

      <section className={css.contentCard}>
        <div className={css.skeletonTabs} aria-hidden="true">
          {Array.from({ length: 5 }, (_, index) => (
            <span
              className={`${css.skeletonPulse} ${css.skeletonTab}`}
              key={index}
            />
          ))}
        </div>

        <div className={css.orderTabHeader}>
          <ProfileSectionHeader
            title={current.title}
            description={current.description}
            icon={<Icon size={22} aria-hidden="true" />}
          />
        </div>
        {tab !== 'comment' ? (
          <ProfileResourceState
            variant="loading"
            title={`Loading ${current.title.toLowerCase()}`}
            description="The order information is being loaded."
          />
        ) : null}
      </section>
    </main>
  );
}
