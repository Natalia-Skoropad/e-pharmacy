'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import {
  BadgeCheck,
  Ban,
  ChartNoAxesCombined,
  Building2,
  CircleCheckBig,
  CirclePlus,
  Clock3,
  Files,
  FilePlus2,
  Boxes,
  History,
  ImageOff,
  Mail,
  MessageSquareText,
  MonitorSmartphone,
  Phone,
  ShieldCheck,
  ShoppingBag,
  UserCog,
  UserRound,
  Users,
} from 'lucide-react';

import { isApiError } from '@e-pharmacy/api-client/transport';
import { formatDateTime } from '@e-pharmacy/utils/date';

import {
  ADMIN_OWNER_BLOCK_REASONS,
  ADMIN_ACCOUNT_REACTIVATION_REASONS,
} from '@e-pharmacy/config/reasons';

import {
  PHARMACY_STATUS_PRESENTATION,
  USER_STATUS_PRESENTATION,
} from '@e-pharmacy/config/presentation';

import type { AdminPharmacyOwnerDetail } from '@e-pharmacy/types/admin';
import type { ActiveSession } from '@e-pharmacy/types/auth';

import { ShimmerImage } from '@e-pharmacy/ui/media';
import { ActiveSessionsPanel } from '@e-pharmacy/ui/profile';
import { PageHeader } from '@e-pharmacy/ui/layout';
import { LinkButton, Tabs, type TabItem } from '@e-pharmacy/ui/navigation';
import { InfoTooltip, ReasonModal } from '@e-pharmacy/ui/overlays';
import { CopyButton } from '@e-pharmacy/ui/primitives';
import { NotFoundPage, StatusPageLayout } from '@e-pharmacy/ui/status-pages';
import { useToast } from '@e-pharmacy/ui/feedback';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  StatsCard,
  StatsGrid,
  StatsLoadingSkeleton,
  StatusBadge,
} from '@e-pharmacy/ui/statistics';

import {
  getAdminPharmacyOwnerDetail,
  getAdminPharmacyOwnerSessions,
  updateAdminPharmacyOwnerStatus,
} from '@/lib/api/browser/admin-pharmacy-owners.api';

import {
  buildAdminPharmacyOwnerDetailUrl,
  type AdminPharmacyOwnerDetailTab,
  type AdminPharmacyOwnerDetailUrlState,
  type AdminPharmacyOwnerPharmaciesUrlState,
} from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import { requestPharmacyOwnerNavigationBadgeRefresh } from '@/lib/pharmacy-owners/pharmacy-owner-navigation-badge-refresh';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { dispatchAdminBreadcrumbLabel } from '@/lib/layout/breadcrumb-label-event';
import { ADMIN_ROUTES } from '@/lib/routes';
import { subscribeToPharmacyModerationRefresh } from '@/lib/pharmacies/pharmacy-moderation-refresh';
import { STATUS_PAGE_IMAGE } from '@/lib/status-pages/status-page-image';
import type { ActivityUrlState } from '@/lib/audit/admin-activity-url';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { PharmacySalesChart } from '@/components/pharmacies/PharmacyDetailsPageContent/PharmacySalesChart';

import {
  AdminClientsList,
  AdminScopedClientsLoading,
} from '@/components/clients/AdminClientsList/AdminClientsList';

import { AdminOrdersPageContent } from '@/components/orders/AdminOrdersPageContent/AdminOrdersPageContent';
import { AdminScopedProductsTable } from '@/components/products/AdminScopedProductsTable';
import { AdminProductRequestsList } from '@/components/product-requests/AdminProductRequestsList';
import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';

import { LinkedPharmaciesTab } from './LinkedPharmaciesTab';
import { OwnerActivityTab } from './OwnerActivityTab';
import { OwnerCommentsTab } from './OwnerCommentsTab';
import { OwnerDocumentsTab } from './OwnerDocumentsTab';
import { OwnerStatusActions } from './OwnerStatusActions';

import css from './PharmacyOwnerDetailsPageContent.module.css';

//===================================================================

const OWNER_STATUS_REASON_MAX_LENGTH = 500;

//===================================================================

type PharmacyOwnerDetailsPageContentProps = Readonly<{
  ownerId: string;
  initialState: AdminPharmacyOwnerDetailUrlState;
  initialPharmaciesState: AdminPharmacyOwnerPharmaciesUrlState;
  initialActivityState?: ActivityUrlState;
}>;

type DetailLoadError = 'not-found' | 'forbidden' | 'error' | null;

type OwnerActionState = Readonly<{
  targetStatus: 'active' | 'blocked';
  reasonCode?: string;
  reason: string;
  requestError: string;
}> | null;

//===================================================================

function buildReasonError(value: string): string {
  const reason = value.trim();

  if (!reason) return 'Reason is required.';

  if (reason.length > OWNER_STATUS_REASON_MAX_LENGTH) {
    return `Reason must be at most ${OWNER_STATUS_REASON_MAX_LENGTH} characters.`;
  }

  return '';
}

//===================================================================

function classifyLoadError(error: unknown): DetailLoadError {
  if (!isApiError(error)) return 'error';
  if (error.httpStatus === 404) return 'not-found';
  if (error.httpStatus === 403) return 'forbidden';

  return 'error';
}

//===================================================================

function getMutationErrorMessage(error: unknown): string {
  if (!isApiError(error)) {
    return 'The owner account status could not be updated. Please try again.';
  }

  if (error.httpStatus === 409) {
    return 'This owner cannot be deactivated while at least one linked pharmacy has an active order. Finish or cancel those orders first.';
  }

  if (error.httpStatus === 403) {
    return 'You do not have permission to change pharmacy owner account status.';
  }

  if (error.httpStatus === 404) {
    return 'This pharmacy owner no longer exists.';
  }

  if (error.transportCode === 'NETWORK_ERROR') {
    return 'Could not reach the server. Check your connection and try again.';
  }

  if (error.transportCode === 'TIMEOUT') {
    return 'The request took too long. Please try again.';
  }

  return 'The owner account status could not be updated. Please try again.';
}

//===================================================================

function formatOwnerDate(value: string): string {
  return formatDateTime(value) ?? '—';
}

//===================================================================

function PharmacyOwnerDetailsPageContent({
  ownerId,
  initialState,
  initialPharmaciesState,
  initialActivityState,
}: PharmacyOwnerDetailsPageContentProps) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { access } = useAdminAuthorization();
  const canEditOwner = canAdmin(access, ADMIN_PERMISSIONS.pharmacyOwners.edit);
  const canViewClients = canAdmin(access, ADMIN_PERMISSIONS.clients.view);
  const canViewOrders = canAdmin(access, ADMIN_PERMISSIONS.orders.view);
  const canViewPharmacies = canAdmin(access, ADMIN_PERMISSIONS.pharmacies.view);

  const copyContact = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);

      toast.success(`${label} copied.`);
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}.`);
    }
  };

  const [detail, setDetail] = useState<AdminPharmacyOwnerDetail | null>(null);
  const [loadError, setLoadError] = useState<DetailLoadError>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadVersion, setReloadVersion] = useState(0);

  useEffect(
    () =>
      subscribeToPharmacyModerationRefresh(() => {
        setReloadVersion((version) => version + 1);
      }),
    []
  );

  const [activeTab, setActiveTab] = useState<AdminPharmacyOwnerDetailTab>(
    initialState.tab
  );

  const [actionState, setActionState] = useState<OwnerActionState>(null);
  const [isMutating, setIsMutating] = useState(false);

  useEffect(() => {
    setActiveTab(initialState.tab);
  }, [initialState.tab]);

  useEffect(() => {
    dispatchAdminBreadcrumbLabel(detail?.name || `Owner #${ownerId}`);
  }, [pathname, detail?.name, ownerId]);

  const loadDetail = useCallback(
    async (signal?: AbortSignal): Promise<AdminPharmacyOwnerDetail> => {
      return getAdminPharmacyOwnerDetail(ownerId, { signal });
    },

    [ownerId]
  );

  useEffect(() => {
    const controller = new AbortController();

    setIsLoading(true);
    setLoadError(null);

    void loadDetail(controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;

        setDetail(response);
        setIsLoading(false);
      })

      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        setDetail(null);
        setLoadError(classifyLoadError(error));
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [loadDetail, reloadVersion]);

  const [ownerSessions, setOwnerSessions] = useState<readonly ActiveSession[]>(
    []
  );

  const [sessionsStatus, setSessionsStatus] = useState<
    'loading' | 'success' | 'error'
  >('loading');

  const [sessionsReloadKey, setSessionsReloadKey] = useState(0);

  useEffect(() => {
    if (activeTab !== 'sessions') return;

    const controller = new AbortController();

    setSessionsStatus('loading');

    void getAdminPharmacyOwnerSessions(ownerId, { signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) {
          setOwnerSessions(response.sessions);
          setSessionsStatus('success');
        }
      })

      .catch(() => {
        if (!controller.signal.aborted) {
          setOwnerSessions([]);
          setSessionsStatus('error');
        }
      });

    return () => controller.abort();
  }, [activeTab, ownerId, sessionsReloadKey]);

  const updateTabCount = useCallback(
    (key: 'documents' | 'comments', count: number) => {
      setDetail((current) =>
        current
          ? {
              ...current,
              tabCounts: {
                ...current.tabCounts,
                [key]: count,
              },
            }
          : current
      );
    },
    []
  );

  const updateDocumentsCount = useCallback(
    (count: number) => updateTabCount('documents', count),
    [updateTabCount]
  );

  const updateCommentsCount = useCallback(
    (count: number) => updateTabCount('comments', count),
    [updateTabCount]
  );

  const tabs: Array<TabItem<AdminPharmacyOwnerDetailTab>> = [
    {
      value: 'personal',
      label: 'Personal info',
      icon: <UserRound size={17} aria-hidden="true" />,
    },
    {
      value: 'statistics',
      label: 'Statistics',
      icon: <ChartNoAxesCombined size={17} aria-hidden="true" />,
    },
    {
      value: 'pharmacies',
      label: 'Pharmacies',
      icon: <Building2 size={17} aria-hidden="true" />,
    },
    {
      value: 'products',
      label: 'Products',
      icon: <Boxes size={17} aria-hidden="true" />,
    },

    ...(canViewClients
      ? [
          {
            value: 'clients' as const,
            label: 'Clients',
            icon: <Users size={17} aria-hidden="true" />,
          },
        ]
      : []),

    ...(canViewOrders
      ? [
          {
            value: 'orders' as const,
            label: 'Orders',
            icon: <ShoppingBag size={17} aria-hidden="true" />,
          },
        ]
      : []),
    {
      value: 'product-requests',
      label: 'Product requests',
      icon: <FilePlus2 size={17} aria-hidden="true" />,
    },
    {
      value: 'documents',
      label: 'Documents',
      icon: <Files size={17} aria-hidden="true" />,
    },
    {
      value: 'comments',
      label: 'Comments',
      icon: <MessageSquareText size={17} aria-hidden="true" />,
    },
    {
      value: 'activity',
      label: 'Activity history',
      icon: <History size={17} aria-hidden="true" />,
    },
    {
      value: 'sessions',
      label: 'Active sessions',
      icon: <MonitorSmartphone size={17} aria-hidden="true" />,
    },
  ];

  const handleTabChange = (nextTab: AdminPharmacyOwnerDetailTab) => {
    // The Orders registry is driven by its canonical pathname. Keep the
    // previous panel until the Orders route commits instead of mounting an
    // empty registry against the previous tab's URL.
    if (nextTab !== 'orders') setActiveTab(nextTab);

    router.replace(
      buildAdminPharmacyOwnerDetailUrl(ownerId, { tab: nextTab }),
      {
        scroll: false,
      }
    );
  };

  const openStatusAction = () => {
    if (!detail || !canEditOwner) return;

    setActionState({
      targetStatus: detail.status === 'blocked' ? 'active' : 'blocked',
      reason: '',
      requestError: '',
    });
  };

  const closeStatusAction = () => {
    if (!isMutating) setActionState(null);
  };

  const handleStatusMutation = async () => {
    if (!detail || !actionState || isMutating) return;

    const reasonError = buildReasonError(actionState.reason);

    if (
      reasonError ||
      (actionState.targetStatus === 'active' && !actionState.reasonCode)
    )
      return;

    setIsMutating(true);

    setActionState((current) =>
      current ? { ...current, requestError: '' } : current
    );

    try {
      await updateAdminPharmacyOwnerStatus(ownerId, {
        status: actionState.targetStatus,
        reason: actionState.reason.trim(),

        ...(actionState.targetStatus === 'active'
          ? { reasonCode: actionState.reasonCode }
          : {}),
      });

      const refreshed = await loadDetail();

      setDetail(refreshed);
      requestPharmacyOwnerNavigationBadgeRefresh();
      setLoadError(null);
      setActionState(null);

      toast.success(
        actionState.targetStatus === 'blocked'
          ? 'Pharmacy owner was deactivated.'
          : 'Pharmacy owner was reactivated.'
      );
    } catch (error: unknown) {
      setActionState((current) =>
        current
          ? { ...current, requestError: getMutationErrorMessage(error) }
          : current
      );
    } finally {
      setIsMutating(false);
    }
  };

  if (!isLoading && loadError === 'not-found') {
    return (
      <NotFoundPage
        title="Pharmacy owner not found"
        description="This owner does not exist, was removed, or the link is invalid."
        homeHref={ADMIN_ROUTES.PHARMACY_OWNERS}
        homeLabel="Back to pharmacy owners"
        variant="brand"
        landmark="main"
        image={STATUS_PAGE_IMAGE}
      />
    );
  }

  if (!isLoading && loadError === 'forbidden') {
    return (
      <StatusPageLayout
        eyebrow="Permission required"
        title="You do not have access to this pharmacy owner"
        description="Your current admin permissions do not allow this owner record to be viewed."
        variant="brand"
        landmark="main"
        image={STATUS_PAGE_IMAGE}
        actions={
          <LinkButton href={ADMIN_ROUTES.PHARMACY_OWNERS} size="lg">
            Back to pharmacy owners
          </LinkButton>
        }
      />
    );
  }

  if (!isLoading && loadError === 'error') {
    return (
      <main className={css.page} aria-label="Pharmacy owner details error">
        <section className={css.card}>
          <ProfileResourceState
            variant="error"
            title="Pharmacy owner details could not be loaded"
            description="The pharmacy owner may no longer be available, or the profile could not be loaded right now."
            retryLabel="Try again"
            sideActionOnDesktop
            onRetry={() => setReloadVersion((version) => version + 1)}
          />
        </section>
      </main>
    );
  }

  const statistics = detail?.pharmacyStatistics;
  const isDeactivateAction = detail ? detail.status !== 'blocked' : true;
  const actionTarget = actionState?.targetStatus;

  const actionReasonError = actionState
    ? buildReasonError(actionState.reason)
    : '';

  return (
    <main className={css.page} aria-labelledby="pharmacy-owner-details-title">
      <section className={`${css.card} ${css.headerCard}`}>
        <div className={css.headerStack}>
          <PageHeader
            className={css.ownerPageHeader}
            actionsLayout="responsive"
            title={
              <span className={css.titleWithHelp}>
                {detail?.name ?? 'Pharmacy owner'}
                <InfoTooltip
                  label="About pharmacy owner details"
                  title="Pharmacy owner details"
                  icon={<UserCog size={20} aria-hidden="true" />}
                  escapeOverflow
                  items={[
                    {
                      title: 'Owner account status',
                      description:
                        'The account status controls whether the owner can access the cabinet. Activate or Deactivate changes this owner-level access state.',
                      icon: <ShieldCheck size={17} aria-hidden="true" />,
                    },
                    {
                      title: 'Linked pharmacy overview',
                      description:
                        'The colored cards summarize linked pharmacies by their current moderation status. These are pharmacy-level values, not a second owner account status.',
                      icon: <Building2 size={17} aria-hidden="true" />,
                    },
                  ]}
                />
              </span>
            }
            titleId="pharmacy-owner-details-title"
            icon={<UserCog size={23} aria-hidden="true" />}
            actions={
              detail && canEditOwner ? (
                <OwnerStatusActions
                  key={`${detail.id}:${detail.status}`}
                  isDeactivateAction={isDeactivateAction}
                  disabled={isMutating}
                  onAction={openStatusAction}
                />
              ) : undefined
            }
          />

          <div className={css.statisticsSection}>
            {statistics ? (
              <StatsGrid
                className={css.statistics}
                ariaLabel="Linked pharmacy status statistics"
                columns={3}
                tabletColumns={3}
              >
                <StatsCard
                  title={PHARMACY_STATUS_PRESENTATION.new.label}
                  value={statistics.new}
                  tone="blue"
                  icon={<CirclePlus size={26} aria-hidden="true" />}
                />

                <StatsCard
                  title={PHARMACY_STATUS_PRESENTATION.on_verification.label}
                  value={statistics.onVerification}
                  tone="purple"
                  icon={<BadgeCheck size={26} aria-hidden="true" />}
                />

                <StatsCard
                  title={PHARMACY_STATUS_PRESENTATION.active.label}
                  value={statistics.active}
                  tone="green"
                  icon={<ShieldCheck size={26} aria-hidden="true" />}
                />

                <StatsCard
                  title={PHARMACY_STATUS_PRESENTATION.on_moderation.label}
                  value={statistics.onModeration}
                  tone="orange"
                  icon={<Clock3 size={26} aria-hidden="true" />}
                />

                <StatsCard
                  title={PHARMACY_STATUS_PRESENTATION.on_reactivation.label}
                  value={statistics.onReactivation}
                  tone="mustard"
                  icon={<CircleCheckBig size={26} aria-hidden="true" />}
                />

                <StatsCard
                  title={PHARMACY_STATUS_PRESENTATION.blocked.label}
                  value={statistics.blocked}
                  tone="red"
                  icon={<Ban size={26} aria-hidden="true" />}
                />
              </StatsGrid>
            ) : (
              <StatsLoadingSkeleton
                count={6}
                columns={3}
                tabletColumns={3}
                label="Loading pharmacy statistics"
              />
            )}
          </div>
        </div>
      </section>

      <section className={css.card}>
        <div className={css.tabsSection}>
          <Tabs
            idBase="pharmacy-owner-details"
            items={tabs}
            activeValue={activeTab}
            ariaLabel="Pharmacy owner details tabs"
            mobileVisibleCount={1}
            tabletVisibleCount={3}
            onChange={handleTabChange}
          />

          {activeTab === 'personal' ? (
            <div className={css.personalTabStack}>
              <ProfileSectionHeader
                title="Personal information"
                titleId="owner-personal-information-title"
                description="Review the pharmacy owner's account identity and read-only contact details."
                icon={<UserRound size={22} />}
              />

              {isLoading || !detail ? (
                <ProfileResourceState
                  variant="loading"
                  title="Loading personal information"
                  description="Please wait while the pharmacy owner details are loaded."
                />
              ) : (
                <div className={css.detailsGrid}>
                  <section className={css.visualCard} aria-label="Owner photo">
                    {detail.pictureUrl ? (
                      <span className={css.imageFrame}>
                        <ShimmerImage
                          src={detail.pictureUrl}
                          alt={detail.name}
                          className={css.ownerImage}
                          sizes="(min-width: 1440px) 44vw, (min-width: 768px) 360px, min(303px, calc(100vw - 72px))"
                          unoptimized
                        />
                      </span>
                    ) : (
                      <div className={css.imagePlaceholder}>
                        <div
                          className={css.imagePlaceholderVisual}
                          aria-hidden="true"
                        >
                          <span className={css.imagePlaceholderIcon}>
                            <UserRound size={58} />
                          </span>

                          <span className={css.imagePlaceholderBadge}>
                            <ImageOff size={16} />
                          </span>
                        </div>

                        <div className={css.imagePlaceholderCopy}>
                          <strong>No profile photo yet</strong>
                          <span>
                            The pharmacy owner has not uploaded a profile photo.
                          </span>
                        </div>
                      </div>
                    )}
                  </section>

                  <section
                    className={css.detailsCard}
                    aria-labelledby="owner-personal-information-title"
                  >
                    <dl className={css.detailsList}>
                      <div>
                        <dt>Account status</dt>
                        <dd>
                          <StatusBadge
                            {...USER_STATUS_PRESENTATION[detail.status]}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt>Owner ID</dt>
                        <dd>{detail.id}</dd>
                      </div>
                      <div>
                        <dt>Name</dt>
                        <dd>{detail.name}</dd>
                      </div>
                      <div>
                        <dt>Email</dt>
                        <dd>
                          <span className={css.contactValue}>
                            <Mail size={17} aria-hidden="true" />
                            <a
                              className={css.contactText}
                              href={`mailto:${detail.email}`}
                            >
                              {detail.email}
                            </a>
                            <CopyButton
                              label={`Copy owner email: ${detail.email}`}
                              onClick={() =>
                                void copyContact(detail.email, 'Email')
                              }
                            />
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt>Phone</dt>
                        <dd>
                          <span className={css.contactValue}>
                            <Phone size={17} aria-hidden="true" />
                            <a
                              className={css.contactText}
                              href={`tel:${detail.phone}`}
                            >
                              {detail.phone}
                            </a>
                            <CopyButton
                              label={`Copy owner phone: ${detail.phone}`}
                              onClick={() =>
                                void copyContact(detail.phone, 'Phone')
                              }
                            />
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt>Registration date</dt>
                        <dd>
                          <span className={css.detailValueWithIcon}>
                            <CircleCheckBig size={17} aria-hidden="true" />
                            <time dateTime={detail.registeredAt}>
                              {formatOwnerDate(detail.registeredAt)}
                            </time>
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt>Last personal data change</dt>
                        <dd>
                          <span className={css.detailValueWithIcon}>
                            <Clock3 size={17} aria-hidden="true" />
                            <time dateTime={detail.lastPersonalDataUpdateAt}>
                              {formatOwnerDate(detail.lastPersonalDataUpdateAt)}
                            </time>
                          </span>
                        </dd>
                      </div>
                    </dl>

                    {detail.status === 'blocked' ? (
                      <div
                        className={`${css.statusSummary} ${css.statusSummaryBlocked}`}
                      >
                        <strong>Blocked owner</strong>
                        <p>
                          {detail.statusReason ||
                            'The owner account is blocked and cannot access pharmacy management.'}
                        </p>
                      </div>
                    ) : detail.status === 'active' ? (
                      <div
                        className={`${css.statusSummary} ${css.statusSummaryActive}`}
                      >
                        <strong>Active owner</strong>
                        <p>
                          The owner account is active and can access pharmacy
                          management without account restrictions.
                        </p>
                      </div>
                    ) : (
                      <div
                        className={`${css.statusSummary} ${css.statusSummaryNew}`}
                      >
                        <strong>New owner</strong>
                        <p>
                          The account is waiting for the first linked pharmacy
                          to complete verification or moderation before it
                          becomes active.
                        </p>
                      </div>
                    )}
                  </section>
                </div>
              )}
            </div>
          ) : activeTab === 'statistics' ? (
            <section className={css.personalTabStack}>
              <ProfileSectionHeader
                title="Statistics"
                icon={<ChartNoAxesCombined size={23} />}
                description="Review successful sales for all pharmacies of this owner or one selected pharmacy."
              />
              {detail && !isLoading ? (
                <PharmacySalesChart ownerId={ownerId} />
              ) : (
                <ProfileResourceState
                  variant="loading"
                  title="Loading owner details"
                  description="The pharmacy owner overview is being loaded."
                />
              )}
            </section>
          ) : activeTab === 'pharmacies' ? (
            <LinkedPharmaciesTab
              ownerId={ownerId}
              initialState={initialPharmaciesState}
            />
          ) : activeTab === 'products' ? (
            <section className={css.personalTabStack}>
              <ProfileSectionHeader
                title="Products"
                icon={<Boxes size={22} />}
                description="Products linked to this pharmacy owner."
              />
              <AdminScopedProductsTable key={ownerId} ownerId={ownerId} />
            </section>
          ) : activeTab === 'clients' ? (
            <AdminPermissionGate
              permission={ADMIN_PERMISSIONS.clients.view}
              fallback={
                <ProfileResourceState
                  variant="error"
                  title="Clients are unavailable"
                  description="You do not have permission to view clients."
                />
              }
            >
              {detail && detail.id === ownerId.toLowerCase() && !isLoading ? (
                <AdminClientsList
                  key={ownerId}
                  scopeOwnerId={ownerId}
                  allowPharmacySearch={canViewPharmacies}
                />
              ) : isLoading ? (
                <AdminScopedClientsLoading ownerId={ownerId} />
              ) : (
                <ProfileResourceState
                  variant="error"
                  title="Clients are unavailable"
                  description="The pharmacy owner details could not be confirmed."
                />
              )}
            </AdminPermissionGate>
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
              <AdminOrdersPageContent key={ownerId} scopeOwnerId={ownerId} />
            </AdminPermissionGate>
          ) : activeTab === 'product-requests' ? (
            <AdminPermissionGate
              permission={ADMIN_PERMISSIONS.productRequests.view}
              fallback={
                <ProfileResourceState
                  variant="error"
                  title="Product requests are unavailable"
                  description="You do not have permission to view product requests."
                />
              }
            >
              <AdminProductRequestsList key={ownerId} scopeOwnerId={ownerId} />
            </AdminPermissionGate>
          ) : activeTab === 'documents' ? (
            <OwnerDocumentsTab
              ownerId={ownerId}
              onCountChange={updateDocumentsCount}
            />
          ) : activeTab === 'comments' ? (
            <OwnerCommentsTab
              ownerId={ownerId}
              canManage={canEditOwner}
              onCountChange={updateCommentsCount}
            />
          ) : activeTab === 'sessions' ? (
            <ActiveSessionsPanel
              sessions={ownerSessions}
              status={sessionsStatus}
              idPrefix="owner-active-sessions"
              title="Active sessions and devices"
              showIp
              emptyIcon={<MonitorSmartphone size={24} />}
              description="Read-only login sessions for this pharmacy owner. Administrators cannot revoke sessions here."
              onRetry={() => setSessionsReloadKey((value) => value + 1)}
            />
          ) : (
            <OwnerActivityTab
              ownerId={ownerId}
              initialState={initialActivityState}
            />
          )}
        </div>
      </section>

      {actionState && detail ? (
        <ReasonModal
          isOpen
          reasonOptions={
            actionTarget === 'blocked'
              ? ADMIN_OWNER_BLOCK_REASONS
              : ADMIN_ACCOUNT_REACTIVATION_REASONS
          }
          selectedReasonCode={
            actionTarget === 'active' ? actionState.reasonCode : undefined
          }
          onReasonCodeChange={
            actionTarget === 'active'
              ? (reasonCode) =>
                  setActionState((current) =>
                    current
                      ? { ...current, reasonCode, requestError: '' }
                      : current
                  )
              : undefined
          }
          confirmDisabled={
            actionTarget === 'active' &&
            (!actionState.reasonCode || !actionState.reason.trim())
          }
          eyebrow={
            actionTarget === 'blocked' ? 'Deactivate owner' : 'Activate owner'
          }
          title={
            actionTarget === 'blocked'
              ? 'Explain the deactivation reason'
              : 'Explain the reactivation reason'
          }
          description={
            actionTarget === 'blocked'
              ? 'Deactivation signs the owner out and blocks every linked pharmacy. The action is rejected while a linked pharmacy has an active order.'
              : 'Reactivation restores the owner account only. Linked pharmacies remain blocked and must be handled separately in pharmacy moderation.'
          }
          value={actionState.reason}
          fieldName="pharmacyOwnerStatusReason"
          fieldLabel={
            actionTarget === 'blocked'
              ? 'Deactivation reason'
              : 'Reactivation reason'
          }
          placeholder={
            actionTarget === 'blocked'
              ? 'Describe why this owner account must be deactivated...'
              : 'Describe why this owner account can be reactivated...'
          }
          confirmLabel={
            actionTarget === 'blocked' ? 'Deactivate owner' : 'Activate owner'
          }
          cancelLabel="Cancel"
          maxLength={OWNER_STATUS_REASON_MAX_LENGTH}
          error={actionReasonError}
          requestError={actionState.requestError}
          isLoading={isMutating}
          tone={actionTarget === 'blocked' ? 'danger' : 'accent'}
          onValueChange={(reason) =>
            setActionState((current) =>
              current ? { ...current, reason, requestError: '' } : current
            )
          }
          onCancel={closeStatusAction}
          onConfirm={() => void handleStatusMutation()}
        />
      ) : null}
    </main>
  );
}

export default PharmacyOwnerDetailsPageContent;
export { PharmacyOwnerDetailsPageContent };
