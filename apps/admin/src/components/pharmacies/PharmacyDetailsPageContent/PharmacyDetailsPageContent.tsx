'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import {
  Activity,
  ChartNoAxesCombined,
  Building2,
  CircleHelp,
  CreditCard,
  FileText,
  Files,
  ExternalLink,
  MessageSquareText,
  History,
  Package,
  Boxes,
  ShoppingBag,
  Star,
  UsersRound,
  ClipboardList,
} from 'lucide-react';

import type { AdminPharmacyDetail } from '@e-pharmacy/types/admin';
import { formatMoney } from '@e-pharmacy/utils';
import { isApiError } from '@e-pharmacy/api-client/transport';

import { PageHeader } from '@e-pharmacy/ui/layout';
import { RatingSummary } from '@e-pharmacy/ui/data-display';
import { LinkButton, Tabs, type TabItem } from '@e-pharmacy/ui/navigation';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';
import { StatusPageLayout } from '@e-pharmacy/ui/status-pages';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  StatsCard,
  StatsGrid,
  StatsLoadingSkeleton,
} from '@e-pharmacy/ui/statistics';

import { getAdminPharmacyDetail } from '@/lib/api/browser/admin-pharmacy-detail.api';
import { dispatchAdminBreadcrumbLabel } from '@/lib/layout/breadcrumb-label-event';
import { STATUS_PAGE_IMAGE } from '@/lib/status-pages/status-page-image';
import type { ActivityUrlState } from '@/lib/audit/admin-activity-url';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { getAdminPublicPharmacyUrl } from '@/lib/pharmacies/public-pharmacy-link';

import {
  buildAdminPharmacyDetailUrl,
  type AdminPharmacyDetailTab,
} from '@/lib/pharmacies/admin-pharmacy-url';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { ADMIN_ROUTES } from '@/lib/routes';

import {
  AdminClientsList,
  AdminScopedClientsLoading,
} from '@/components/clients/AdminClientsList/AdminClientsList';

import { AdminOrdersPageContent } from '@/components/orders/AdminOrdersPageContent/AdminOrdersPageContent';
import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminScopedProductsTable } from '@/components/products/AdminScopedProductsTable';

import { PharmacyInformationTab } from './PharmacyInformationTab';
import { PharmacyDataTab } from './PharmacyDataTab';
import { PharmacyAboutTab } from './PharmacyAboutTab';
import { PharmacyPaymentTab } from './PharmacyPaymentTab';
import { PharmacyModerationActions } from './PharmacyModerationActions';
import { PharmacyDocumentsTab } from './PharmacyDocumentsTab';
import { PharmacyCommentsTab } from './PharmacyCommentsTab';
import { PharmacyActivityTab } from './PharmacyActivityTab';
import { PharmacySalesChart } from './PharmacySalesChart';

import css from './PharmacyDetailsPageContent.module.css';

//===================================================================

type DetailError = 'not-found' | 'forbidden' | 'error';

type DetailResult = Readonly<{
  pharmacyId: string;
  retry: number;
  detail: AdminPharmacyDetail | null;
  error: DetailError | null;
}>;

type PharmacyDetailsPageContentProps = Readonly<{
  pharmacyId: string;
  activeTab: AdminPharmacyDetailTab;
  initialActivityState?: ActivityUrlState;
}>;

//===================================================================

function classifyLoadError(error: unknown): DetailError {
  if (isApiError(error)) {
    if (error.httpStatus === 404) return 'not-found';
    if (error.httpStatus === 403) return 'forbidden';
  }

  return 'error';
}

//===================================================================

const TAB_ITEMS: TabItem<AdminPharmacyDetailTab>[] = [
  {
    value: 'information',
    label: 'Pharmacy information',
    icon: <Building2 size={17} />,
  },
  { value: 'data', label: 'Pharmacy data', icon: <ClipboardList size={17} /> },
  {
    value: 'about',
    label: 'About pharmacy',
    icon: <FileText size={17} />,
  },
  {
    value: 'payment',
    label: 'Payment details',
    icon: <CreditCard size={17} />,
  },
  { value: 'documents', label: 'Documents', icon: <Files size={17} /> },
  {
    value: 'comments',
    label: 'Comments',
    icon: <MessageSquareText size={17} />,
  },
  { value: 'reviews', label: 'Reviews', icon: <Star size={17} /> },
  {
    value: 'statistics',
    label: 'Statistics',
    icon: <ChartNoAxesCombined size={17} />,
  },
  { value: 'clients', label: 'Clients', icon: <UsersRound size={17} /> },
  { value: 'orders', label: 'Orders', icon: <ShoppingBag size={17} /> },
  {
    value: 'products',
    label: 'Products',
    icon: <Boxes size={17} aria-hidden="true" />,
  },
  { value: 'activity', label: 'Activity history', icon: <History size={17} /> },
];

//===================================================================

/** Future panels mount one at a time and must not fetch inactive resources. */
const TAB_DESCRIPTIONS: Record<AdminPharmacyDetailTab, string> = {
  information:
    'Review published pharmacy details separately from submitted changes awaiting moderation.',
  data: 'Review published pharmacy details and submitted changes without editing.',

  about: 'Review the approved pharmacy description and any proposed changes.',

  payment:
    'Review approved private payment data separately from submitted changes.',

  documents:
    'Review published and pending pharmacy verification files. Documents cannot be changed from Admin.',

  comments:
    'Private working notes for Admin employees only, invisible to pharmacy owners and staff.',

  reviews:
    'Pharmacy reviews will be available when the reviews module is ready.',

  statistics: 'Review successful sales by product category for this pharmacy.',
  orders: 'Review orders placed with this pharmacy.',

  clients: 'Review clients associated with this pharmacy.',

  products: 'Products linked to this pharmacy.',

  activity:
    'Review the exact audit trail of this pharmacy, including moderation and internal Admin comment events.',
};

//===================================================================

/** These are deliberately informational: no records or counts are fabricated. */
const DEFERRED_TABS: Partial<
  Record<
    AdminPharmacyDetailTab,
    { title: string; description: string; icon: ReactNode }
  >
> = {
  reviews: {
    title: 'Pharmacy reviews are not connected yet',
    description:
      'Verified customer feedback and review moderation for this pharmacy will be available after the Reviews module is integrated. The rating summary above is already available; no review list has been requested.',
    icon: <Star size={30} aria-hidden="true" />,
  },
};

//===================================================================

export function PharmacyDetailsPageContent({
  pharmacyId,
  activeTab,
  initialActivityState,
}: PharmacyDetailsPageContentProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { access } = useAdminAuthorization();
  const canViewOrders = canAdmin(access, ADMIN_PERMISSIONS.orders.view);
  const canViewClients = canAdmin(access, ADMIN_PERMISSIONS.clients.view);
  const canViewOwner = canAdmin(access, ADMIN_PERMISSIONS.pharmacyOwners.view);
  const canModerate = canAdmin(access, ADMIN_PERMISSIONS.pharmacies.moderate);
  const canEditPharmacy = canAdmin(access, ADMIN_PERMISSIONS.pharmacies.edit);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<DetailResult | null>(null);

  const isCurrent =
    result?.pharmacyId === pharmacyId && result?.retry === retry;

  const detail = isCurrent ? result?.detail : null;
  const pharmacyName = detail?.current.name;

  const publicPharmacyHref = detail
    ? getAdminPublicPharmacyUrl({
        id: detail.id,
        name: detail.current.name,
        status: detail.status,
      })
    : null;

  const error = isCurrent ? result?.error : null;
  const isLoading = !isCurrent || (!detail && !error);

  useEffect(() => {
    dispatchAdminBreadcrumbLabel(`Pharmacy #${pharmacyId}`);
  }, [pharmacyId]);

  useEffect(() => {
    if (pharmacyName) {
      dispatchAdminBreadcrumbLabel(pharmacyName);
    }
  }, [pathname, pharmacyName]);

  useEffect(() => {
    const controller = new AbortController();

    // Result keys keep previous pharmacy/retry data hidden while loading.
    void getAdminPharmacyDetail(pharmacyId, { signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) {
          setResult({ pharmacyId, retry, detail: response, error: null });
        }
      })

      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            pharmacyId,
            retry,
            detail: null,
            error: classifyLoadError(cause),
          });
        }
      });

    return () => controller.abort();
  }, [pharmacyId, retry]);

  // Render zero immediately; fill badges from the pharmacy detail response.
  const items = TAB_ITEMS.filter(
    (tab) =>
      (tab.value !== 'clients' || canViewClients) &&
      (tab.value !== 'orders' || canViewOrders)
  );

  const handleCommentsCountChange = useCallback(
    (count: number) => {
      setResult((previous) => {
        if (
          !previous?.detail ||
          previous.pharmacyId !== pharmacyId ||
          previous.detail.tabCounts?.comments === count
        ) {
          return previous;
        }

        return {
          ...previous,

          detail: {
            ...previous.detail,

            tabCounts: {
              orders: 0,
              productRequests: 0,
              activity: 0,
              ...previous.detail.tabCounts,
              comments: count,
            },
          },
        };
      });
    },
    [pharmacyId, setResult]
  );

  const selectedTab = items.find((tab) => tab.value === activeTab) ?? items[0];
  const deferredTab = DEFERRED_TABS[activeTab];

  if (error === 'not-found') {
    return (
      <main className={css.page} aria-label="Pharmacy not found">
        <section className={css.card}>
          <ProfileResourceState
            variant="error"
            title="Pharmacy not found"
            description="This pharmacy has been deleted or is no longer available."
          />
        </section>
      </main>
    );
  }

  if (error === 'forbidden') {
    return (
      <StatusPageLayout
        eyebrow="Permission required"
        title="You do not have access to this pharmacy"
        description="Your current admin permissions do not allow this pharmacy to be viewed."
        variant="brand"
        landmark="main"
        image={STATUS_PAGE_IMAGE}
        actions={
          <LinkButton href={ADMIN_ROUTES.PHARMACIES} size="lg">
            Back to pharmacies
          </LinkButton>
        }
      />
    );
  }

  if (error === 'error') {
    return (
      <main className={css.page} aria-label="Pharmacy details error">
        <section className={css.card}>
          <ProfileResourceState
            variant="error"
            title="Pharmacy details could not be loaded"
            description="The pharmacy may be temporarily unavailable. Please try again."
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={() => setRetry((value) => value + 1)}
          />
        </section>
      </main>
    );
  }

  const metrics = detail?.metrics;

  return (
    <main className={css.page} aria-labelledby="pharmacy-details-title">
      <section className={css.card}>
        <div className={css.headerStack}>
          <div className={css.titleBlock}>
            <PageHeader
              className={css.pageHeader}
              title={
                <span className={css.titleWithHelp}>
                  {detail?.current.name ?? 'Pharmacy'}
                  <InfoTooltip
                    label="About pharmacy details"
                    title="Pharmacy details"
                    icon={<CircleHelp size={20} aria-hidden="true" />}
                    escapeOverflow
                    items={[
                      {
                        title: 'Current pharmacy status',
                        description:
                          'The moderation status is displayed in Pharmacy information.',
                        icon: <Building2 size={17} aria-hidden="true" />,
                      },
                      {
                        title: 'Pharmacy overview',
                        description:
                          'The four cards summarize active clients, successful orders and revenue, products added, and verified reviews for this pharmacy.',
                        icon: <ClipboardList size={17} aria-hidden="true" />,
                      },
                      {
                        title: 'Pharmacy data and history',
                        description:
                          'The selected tab is reflected in the URL. Additional sections become available individually, without loading unrelated tabs.',
                        icon: <Activity size={17} aria-hidden="true" />,
                      },
                    ]}
                  />
                </span>
              }
              titleId="pharmacy-details-title"
              icon={<Building2 size={23} aria-hidden="true" />}
              titleDetails={
                <RatingSummary
                  className={css.titleRating}
                  isLoading={isLoading}
                  rating={metrics?.rating}
                  reviewsCount={metrics?.reviewsCount ?? 0}
                />
              }
              actions={
                detail && canModerate ? (
                  <PharmacyModerationActions
                    detail={detail}
                    onRefresh={() => setRetry((version) => version + 1)}
                    onDetailRefreshed={(fresh) =>
                      setResult({
                        pharmacyId,
                        retry,
                        detail: fresh,
                        error: null,
                      })
                    }
                  />
                ) : undefined
              }
            />
          </div>

          <div className={css.statistics}>
            {metrics ? (
              <StatsGrid
                columns={4}
                tabletColumns={2}
                ariaLabel="Pharmacy performance summary"
              >
                <StatsCard
                  title="Active clients"
                  value={metrics.activeClientsCount}
                  tone="blue"
                  icon={<UsersRound size={26} aria-hidden="true" />}
                />

                <StatsCard
                  title="Successful orders"
                  value={metrics.successfulOrdersCount}
                  meta={formatMoney(metrics.successfulRevenue) ?? '—'}
                  tone="green"
                  icon={<ShoppingBag size={26} aria-hidden="true" />}
                />

                <StatsCard
                  title="Added products"
                  value={metrics.addedProductsCount}
                  tone="purple"
                  icon={<Package size={26} aria-hidden="true" />}
                />

                <StatsCard
                  title="Rating / reviews"
                  value={metrics.reviewsCount ? metrics.rating.toFixed(1) : 0}
                  meta={`${metrics.reviewsCount} reviews`}
                  tone="orange"
                  icon={<Star size={26} aria-hidden="true" />}
                />
              </StatsGrid>
            ) : (
              <StatsLoadingSkeleton
                count={4}
                columns={4}
                tabletColumns={2}
                label="Loading pharmacy performance summary"
              />
            )}
          </div>
        </div>
      </section>

      <section className={css.card} aria-label="Pharmacy detail sections">
        <div className={css.tabsStack}>
          <Tabs
            idBase="pharmacy-details"
            items={items}
            ariaLabel="Pharmacy details tabs"
            activeValue={activeTab}
            mobileVisibleCount={1}
            tabletVisibleCount={3}
            onChange={(tab) => {
              if (tab !== activeTab) {
                router.replace(buildAdminPharmacyDetailUrl(pharmacyId, tab), {
                  scroll: false,
                });
              }
            }}
          />

          {/* Render only the selected panel: no hidden/mounted inactive data tabs. */}
          <section
            id={`pharmacy-details-panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`pharmacy-details-tab-${activeTab}`}
            className={css.tabPanel}
            tabIndex={0}
          >
            {activeTab !== 'documents' &&
            activeTab !== 'comments' &&
            activeTab !== 'activity' &&
            activeTab !== 'clients' &&
            activeTab !== 'orders' &&
            (activeTab !== 'data' || isLoading) ? (
              <ProfileSectionHeader
                title={
                  TAB_ITEMS.find((tab) => tab.value === activeTab)?.label ??
                  selectedTab.label
                }
                description={TAB_DESCRIPTIONS[activeTab]}
                icon={
                  activeTab === 'products' ? (
                    <Boxes size={22} aria-hidden="true" />
                  ) : (
                    (selectedTab.icon ?? <Building2 size={22} />)
                  )
                }
                action={
                  activeTab === 'information' && publicPharmacyHref ? (
                    <LinkButton
                      href={publicPharmacyHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      variant="info"
                      size="sm"
                      iconLeft={<ExternalLink size={17} aria-hidden="true" />}
                      className={css.publicPharmacyLink}
                    >
                      View pharmacy on website
                    </LinkButton>
                  ) : undefined
                }
              />
            ) : null}
            {activeTab === 'documents' ? (
              <PharmacyDocumentsTab
                key={pharmacyId}
                pharmacyId={pharmacyId}
                detail={detail ?? undefined}
              />
            ) : activeTab === 'comments' ? (
              <PharmacyCommentsTab
                key={pharmacyId}
                pharmacyId={pharmacyId}
                canManage={canEditPharmacy}
                onCountChange={handleCommentsCountChange}
              />
            ) : activeTab === 'activity' ? (
              <PharmacyActivityTab
                key={pharmacyId}
                pharmacyId={pharmacyId}
                initialState={initialActivityState}
              />
            ) : activeTab === 'statistics' ? (
              <PharmacySalesChart key={pharmacyId} pharmacyId={pharmacyId} />
            ) : activeTab === 'products' ? (
              <AdminScopedProductsTable
                key={pharmacyId}
                pharmacyId={pharmacyId}
              />
            ) : activeTab === 'orders' ? (
              <AdminPermissionGate
                permission={ADMIN_PERMISSIONS.orders.view}
                fallback={
                  <ProfileResourceState
                    variant="error"
                    title="Orders are unavailable"
                    description="You do not have permission to view orders."
                  />
                }
              >
                <AdminOrdersPageContent
                  key={pharmacyId}
                  scopePharmacyId={pharmacyId}
                />
              </AdminPermissionGate>
            ) : isLoading ? (
              activeTab === 'clients' && canViewClients ? (
                <AdminScopedClientsLoading pharmacyId={pharmacyId} />
              ) : (
                <ProfileResourceState
                  variant="loading"
                  title="Loading pharmacy details"
                  description="The pharmacy overview is being loaded."
                />
              )
            ) : activeTab === 'clients' && detail ? (
              canViewClients && detail.id === pharmacyId.toLowerCase() ? (
                detail.owner ? (
                  <AdminClientsList
                    key={`${detail.owner.id}:${pharmacyId}`}
                    scopeOwnerId={detail.owner.id}
                    scopePharmacyId={pharmacyId}
                  />
                ) : (
                  <ProfileResourceState
                    variant="error"
                    title="Clients are unavailable"
                    description="This pharmacy has no valid linked owner. Client history cannot be loaded for this scope."
                  />
                )
              ) : (
                <ProfileResourceState
                  variant="error"
                  title="Clients are unavailable"
                  description="You do not have access to clients for this pharmacy."
                />
              )
            ) : activeTab === 'information' && detail ? (
              <PharmacyInformationTab
                detail={detail}
                canViewOwner={canViewOwner}
              />
            ) : activeTab === 'data' && detail ? (
              <PharmacyDataTab detail={detail} />
            ) : activeTab === 'about' && detail ? (
              <PharmacyAboutTab detail={detail} />
            ) : activeTab === 'payment' && detail ? (
              <PharmacyPaymentTab detail={detail} />
            ) : deferredTab ? (
              <ProfileResourceState
                variant="empty"
                icon={deferredTab.icon}
                title={deferredTab.title}
                description={deferredTab.description}
              />
            ) : null}
          </section>
        </div>
      </section>
    </main>
  );
}
