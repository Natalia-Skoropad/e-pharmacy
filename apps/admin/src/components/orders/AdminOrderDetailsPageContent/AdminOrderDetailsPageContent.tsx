'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Boxes, CreditCard, History, ShoppingBag, Truck } from 'lucide-react';

import type { AdminOrderDetailResponse } from '@e-pharmacy/types/admin';

import { PageHeader } from '@e-pharmacy/ui/layout';

import {
  LinkButton,
  TabPanel,
  Tabs,
  type TabItem,
} from '@e-pharmacy/ui/navigation';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import { getAdminOrderDetail } from '@/lib/api/browser/admin-orders.api';
import { dispatchAdminBreadcrumbLabel } from '@/lib/layout/breadcrumb-label-event';

import {
  ADMIN_ORDER_DETAIL_TAB_LABELS,
  buildAdminOrderDetailPath,
  resolveAdminOrderDetailPathname,
  type AdminOrderDetailTab,
} from '@/lib/orders/admin-orders-paths';

import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';
import { canAdmin } from '@/lib/permissions/can-admin';

import { ADMIN_ROUTES } from '@/lib/routes';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { ActivityHistory } from '@/components/activity/ActivityHistory';

import { AdminOrderDetailHeader } from './AdminOrderDetailHeader';
import { AdminOrderProducts } from './AdminOrderProducts';
import { AdminOrderMethodTab } from './AdminOrderMethodTab';

import {
  getAdminOrderDetailCurrentResult,
  loadAdminOrderDetailResource,
  type AdminOrderDetailError,
  type AdminOrderDetailSnapshot,
} from './admin-order-detail-resource';

import css from './AdminOrderDetailsPageContent.module.css';

//===================================================================

const TAB_ICONS = {
  products: Boxes,
  'delivery-method': Truck,
  'payment-method': CreditCard,
  history: History,
} as const;

//===================================================================

const tabs: TabItem<AdminOrderDetailTab>[] = (
  Object.keys(ADMIN_ORDER_DETAIL_TAB_LABELS) as AdminOrderDetailTab[]
).map((value) => {
  const Icon = TAB_ICONS[value];

  return {
    value,
    label: ADMIN_ORDER_DETAIL_TAB_LABELS[value],
    icon: <Icon size={17} aria-hidden="true" />,
  };
});

//===================================================================

const TABS_ID = 'admin-order-details';

//===================================================================

export function AdminOrderDetailsLoading({
  tab,
}: Readonly<{ tab: AdminOrderDetailTab }>) {
  const title = ADMIN_ORDER_DETAIL_TAB_LABELS[tab];
  const Icon = TAB_ICONS[tab];

  return (
    <main
      className={css.page}
      aria-label="Loading order details"
      aria-busy="true"
    >
      <section className={css.contentCard}>
        <div className={css.headerCard} aria-hidden="true">
          <div className={css.skeletonTitleRow}>
            <span className={`${css.skeletonPulse} ${css.skeletonTitleIcon}`} />
            <span className={`${css.skeletonPulse} ${css.skeletonHeading}`} />
          </div>

          <span className={`${css.skeletonPulse} ${css.skeletonBadge}`} />
          <span className={`${css.skeletonPulse} ${css.skeletonBanner}`} />
        </div>
      </section>

      <section className={css.contentCard}>
        <div className={css.skeletonTabs} aria-hidden="true">
          {tabs.map(({ value }) => (
            <span
              className={`${css.skeletonPulse} ${css.skeletonTab}`}
              key={value}
            />
          ))}
        </div>

        <ProfileSectionHeader
          title={title}
          description={
            tab === 'products'
              ? 'Loading products in this order.'
              : `Loading ${title.toLowerCase()}.`
          }
          icon={<Icon size={22} aria-hidden="true" />}
        />

        <div className={css.resourceState}>
          <ProfileResourceState
            variant="loading"
            title={`Loading ${title.toLowerCase()}`}
            description="The order information is being loaded."
          />
        </div>
      </section>
    </main>
  );
}

//===================================================================

export function AdminOrderDetailsError({
  error,
  onRetry,
}: Readonly<{ error: AdminOrderDetailError; onRetry: () => void }>) {
  return (
    <main className={css.page} aria-labelledby="admin-order-details-title">
      <section className={`${css.contentCard} ${css.headerCard}`}>
        <PageHeader
          title="Order details"
          titleId="admin-order-details-title"
          icon={<ShoppingBag size={23} aria-hidden="true" />}
        />

        <ProfileResourceState
          variant="error"
          title={error.title}
          description={error.description}
          onRetry={error.canRetry ? onRetry : undefined}
        />

        <div className={css.errorActions}>
          <LinkButton href={ADMIN_ROUTES.ORDERS} variant="secondary" size="sm">
            Back to orders
          </LinkButton>
        </div>
      </section>
    </main>
  );
}

//===================================================================

function OrderHistoryTab({
  canViewHistory,
  children,
}: Readonly<{
  canViewHistory: boolean;
  children?: ReactNode;
}>) {
  return (
    <>
      <ProfileSectionHeader
        title={ADMIN_ORDER_DETAIL_TAB_LABELS.history}
        titleId="admin-order-history-title"
        description="Review recorded order changes. Older events recorded before the shared audit may not be listed."
        icon={<History size={22} aria-hidden="true" />}
      />

      {canViewHistory ? (
        children
      ) : (
        <ProfileResourceState
          variant="error"
          title="Permission required"
          description="You do not have permission to view order history."
        />
      )}
    </>
  );
}

//===================================================================

export function AdminOrderDetailsView({
  order,
  activeTab,
  onTabChange,
  canViewClient,
  canViewPharmacy,
  canViewProducts,
  canViewHistory,
  historyContent,
}: Readonly<{
  order: AdminOrderDetailResponse;
  activeTab: AdminOrderDetailTab;
  onTabChange: (tab: AdminOrderDetailTab) => void;
  canViewClient: boolean;
  canViewPharmacy: boolean;
  canViewProducts: boolean;
  canViewHistory: boolean;
  historyContent?: ReactNode;
}>) {
  return (
    <main className={css.page} aria-labelledby="admin-order-details-title">
      <AdminOrderDetailHeader
        order={order}
        canViewClient={canViewClient}
        canViewPharmacy={canViewPharmacy}
      />

      <section className={css.contentCard}>
        <div className={css.tabsWrap}>
          <Tabs
            items={tabs}
            activeValue={activeTab}
            ariaLabel="Order details tabs"
            idBase={TABS_ID}
            mobileVisibleCount={1}
            tabletVisibleCount={3}
            onChange={onTabChange}
          />
        </div>

        {tabs.map(({ value }) => (
          <TabPanel
            key={value}
            idBase={TABS_ID}
            value={value}
            activeValue={activeTab}
            className={
              value === 'history' && value === activeTab
                ? css.historyTab
                : css.tabPanel
            }
          >
            {value === activeTab ? (
              value === 'products' ? (
                <AdminOrderProducts
                  order={order}
                  canViewProducts={canViewProducts}
                />
              ) : value === 'history' ? (
                <OrderHistoryTab canViewHistory={canViewHistory}>
                  {historyContent}
                </OrderHistoryTab>
              ) : (
                <AdminOrderMethodTab
                  key={`${order.id}:${value}:${canViewPharmacy}`}
                  order={order}
                  tab={value}
                  canViewBankDetails={canViewPharmacy}
                />
              )
            ) : null}
          </TabPanel>
        ))}
      </section>
    </main>
  );
}

//===================================================================

export function AdminOrderDetailsPageContent({
  orderId,
}: Readonly<{ orderId: string }>) {
  const pathname = usePathname();
  const { access } = useAdminAuthorization();
  const route = resolveAdminOrderDetailPathname(pathname);
  const matchesOrder = route?.orderId === orderId;
  const activeTab = matchesOrder ? route.tab : 'products';
  const [retry, setRetry] = useState(0);

  const [snapshot, setSnapshot] = useState<AdminOrderDetailSnapshot | null>(
    null
  );

  const current = getAdminOrderDetailCurrentResult(snapshot, orderId, retry);
  const order = current?.kind === 'success' ? current.data : null;

  useEffect(() => {
    const controller = new AbortController();

    void loadAdminOrderDetailResource(
      orderId,
      controller.signal,
      getAdminOrderDetail
    ).then((result) => {
      if (!controller.signal.aborted && result.kind !== 'aborted')
        setSnapshot({ orderId, retry, result });
    });

    return () => controller.abort();
  }, [orderId, retry]);

  useEffect(() => {
    if (matchesOrder && window.location.pathname === pathname)
      dispatchAdminBreadcrumbLabel(
        order ? `Order ${order.orderNumber}` : `Order #${orderId}`
      );
  }, [matchesOrder, order, orderId, pathname]);

  if (!matchesOrder || !current)
    return <AdminOrderDetailsLoading tab={activeTab} />;

  if (current.kind === 'error')
    return (
      <AdminOrderDetailsError
        error={current}
        onRetry={() => setRetry((value) => value + 1)}
      />
    );

  const canViewHistory =
    canAdmin(access, ADMIN_PERMISSIONS.orders.view) &&
    canAdmin(access, ADMIN_PERMISSIONS.audit.view);

  return (
    <AdminOrderDetailsView
      order={current.data}
      activeTab={activeTab}
      onTabChange={(tab) => {
        if (tab !== activeTab)
          window.history.pushState(
            null,
            '',
            buildAdminOrderDetailPath(orderId, tab)
          );
      }}
      canViewClient={canAdmin(access, ADMIN_PERMISSIONS.clients.view)}
      canViewPharmacy={canAdmin(access, ADMIN_PERMISSIONS.pharmacies.view)}
      canViewProducts={canAdmin(access, ADMIN_PERMISSIONS.products.view)}
      canViewHistory={canViewHistory}
      historyContent={
        activeTab === 'history' && canViewHistory ? (
          <ActivityHistory
            key={orderId}
            initialState={route?.historyState}
            scopeOrderId={orderId}
          />
        ) : undefined
      }
    />
  );
}
