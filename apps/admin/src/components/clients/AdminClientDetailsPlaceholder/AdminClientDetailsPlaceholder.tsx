'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

import {
  Users,
  UserRound,
  ChartNoAxesCombined,
  ShoppingBag,
  Building2,
  Boxes,
  MessageSquareText,
  History,
  ClipboardList,
  Clock3,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

import {
  ADMIN_CLIENT_BLOCK_REASONS,
  ADMIN_CLIENT_REACTIVATION_REASONS,
} from '@e-pharmacy/config/reasons';

import { ReasonModal } from '@e-pharmacy/ui/overlays';
import { useToast } from '@e-pharmacy/ui/feedback';
import { PageHeader } from '@e-pharmacy/ui/layout';
import { Tabs, TabPanel, type TabItem } from '@e-pharmacy/ui/navigation';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  StatsCard,
  StatsGrid,
  StatsLoadingSkeleton,
} from '@e-pharmacy/ui/statistics';

import { formatMoney } from '@e-pharmacy/utils/money';
import { isApiError } from '@e-pharmacy/api-client/transport';

import type { AdminClientDetailResponse } from '@e-pharmacy/types/admin';
import type { OrderStatisticsCounts } from '@e-pharmacy/types/orders';

import {
  updateAdminClientStatus,
  getAdminClientDetail,
  getAdminClientOrderStatistics,
} from '@/lib/api/browser/admin-clients.api';

import {
  buildAdminClientDetailPath,
  parseAdminClientActivitySegments,
} from '@/lib/clients/admin-clients-paths';

import { getAdminClientDisplayName } from '@/lib/clients/client-display-name';

import { dispatchAdminBreadcrumbLabel } from '@/lib/layout/breadcrumb-label-event';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import { AdminStatusActionMenu } from '@/components/profile/AdminStatusActionMenu/AdminStatusActionMenu';
import { ActivityHistory } from '@/components/activity/ActivityHistory';
import { AdminPermissionGate } from '@/components/auth/AdminPermissionGate';
import { AdminOrdersPageContent } from '@/components/orders/AdminOrdersPageContent/AdminOrdersPageContent';

import { AdminClientProductsTab } from '../AdminClientProductsTab/AdminClientProductsTab';
import { AdminClientPharmaciesTab } from '../AdminClientPharmaciesTab/AdminClientPharmaciesTab';

import { AdminClientSalesChart } from './AdminClientSalesChart';
import { ClientCommentsTab } from './ClientCommentsTab';
import { ClientInformationTab } from './ClientInformationTab';

import css from './AdminClientDetailsPlaceholder.module.css';

//===================================================================

type Tab =
  | 'details'
  | 'statistics'
  | 'orders'
  | 'pharmacies'
  | 'products'
  | 'comments'
  | 'activity';

//===================================================================

const tabs: TabItem<Tab>[] = [
  { value: 'details', label: 'Details', icon: <UserRound size={17} /> },
  {
    value: 'statistics',
    label: 'Statistics',
    icon: <ChartNoAxesCombined size={17} />,
  },
  { value: 'orders', label: 'Orders', icon: <ShoppingBag size={17} /> },
  { value: 'pharmacies', label: 'Pharmacies', icon: <Building2 size={17} /> },
  { value: 'products', label: 'Products', icon: <Boxes size={17} /> },
  {
    value: 'comments',
    label: 'Comments',
    icon: <MessageSquareText size={17} />,
  },
  { value: 'activity', label: 'Activity history', icon: <History size={17} /> },
];

//===================================================================

const cards = [
  { key: 'new', title: 'New orders', tone: 'blue', Icon: ClipboardList },
  { key: 'in_progress', title: 'In progress', tone: 'yellow', Icon: Clock3 },
  { key: 'successful', title: 'Successful', tone: 'green', Icon: CheckCircle2 },
  { key: 'rejected', title: 'Rejected', tone: 'red', Icon: XCircle },
] as const;

//===================================================================

type Snapshot<T> = { key: string; value: T | null; error: string | null };

//===================================================================

function useClientResource<T>(
  clientId: string,
  load: (id: string, options: { signal: AbortSignal }) => Promise<T>,
  enabled = true
) {
  const [retry, setRetry] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);
  const key = `${clientId}:${retry}`;

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();

    void load(clientId, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted)
          setSnapshot({ key, value, error: null });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setSnapshot({
            key,
            value: null,

            error:
              isApiError(error) && error.httpStatus === 404
                ? 'Client not found.'
                : isApiError(error) && error.httpStatus === 403
                  ? 'You do not have permission to view this client.'
                  : 'The data could not be loaded. Please try again.',
          });
      });

    return () => controller.abort();
  }, [clientId, enabled, key, load]);

  return {
    current: enabled && snapshot?.key === key ? snapshot : null,
    retry: () => setRetry((value) => value + 1),
    replaceValue: (value: T) => setSnapshot({ key, value, error: null }),
  };
}

//===================================================================

// Retain the existing file path so the incremental patch needs no deletion.
export function AdminClientDetails({
  clientId,
}: Readonly<{ clientId: string }>) {
  const pathname = usePathname();
  const { access: adminAccess } = useAdminAuthorization();
  const toast = useToast();
  const mutationLock = useRef(false);
  const [pending, setPending] = useState(false);

  const [action, setAction] = useState<{
    id: string;
    revision: string;
    status: 'active' | 'blocked';
    reasonCode: string;
    explanation: string;
    error: string;
  } | null>(null);

  const segment = pathname.split('/')[4];

  const activeTab =
    tabs.find((tab) => tab.value === segment)?.value ?? 'details';

  const detail = useClientResource<AdminClientDetailResponse>(
    clientId,
    getAdminClientDetail
  );

  const client = detail.current?.value?.client;
  const access = detail.current?.value?.access;

  const canViewActivity =
    Boolean(access?.canViewActivity) &&
    canAdmin(adminAccess, ADMIN_PERMISSIONS.clients.view) &&
    canAdmin(adminAccess, ADMIN_PERMISSIONS.audit.view);

  // Both the server-projected capabilities and current cabinet permissions
  // must allow navigation to related resources.
  const canViewOwners =
    Boolean(access?.canViewOwners) &&
    canAdmin(adminAccess, ADMIN_PERMISSIONS.pharmacyOwners.view);

  const canViewPharmacies =
    Boolean(access?.canViewPharmacies) &&
    canAdmin(adminAccess, ADMIN_PERMISSIONS.pharmacies.view);

  const canViewProducts =
    Boolean(access?.canViewProducts) &&
    canAdmin(adminAccess, ADMIN_PERMISSIONS.products.view);

  const statistics = useClientResource<OrderStatisticsCounts>(
    clientId,
    getAdminClientOrderStatistics,
    Boolean(client)
  );

  const currentAction = action?.id === clientId ? action : null;

  const submitStatus = async () => {
    if (
      !currentAction ||
      !access?.canChangeStatus ||
      mutationLock.current ||
      !currentAction.reasonCode ||
      (currentAction.reasonCode === 'other' &&
        !currentAction.explanation.trim())
    )
      return;

    mutationLock.current = true;
    setPending(true);

    try {
      const updated = await updateAdminClientStatus(clientId, {
        status: currentAction.status,
        expectedRevision: currentAction.revision,
        reasonCode: currentAction.reasonCode,
        explanation: currentAction.explanation.trim(),
      });

      setAction(null);
      detail.replaceValue(updated);

      toast.success(
        currentAction.status === 'blocked'
          ? 'Client was blocked.'
          : 'Client was reactivated.'
      );
    } catch (error) {
      if (isApiError(error) && error.httpStatus === 409) {
        setAction(null);
        detail.retry();

        toast.error(
          'Client details have changed. Please try again after reloading.'
        );

        return;
      }

      setAction((previous) =>
        previous
          ? {
              ...previous,
              error: 'Client status could not be changed. Please try again.',
            }
          : null
      );
    } finally {
      mutationLock.current = false;
      setPending(false);
    }
  };

  const name = client ? getAdminClientDisplayName(client) : 'Client details';

  useEffect(() => {
    if (client) dispatchAdminBreadcrumbLabel(name);
  }, [client, name, pathname]);

  const canViewOrders = canAdmin(adminAccess, ADMIN_PERMISSIONS.orders.view);

  const visibleTabs = tabs.filter(
    (tab) =>
      (tab.value !== 'activity' || canViewActivity) &&
      (tab.value !== 'orders' || canViewOrders)
  );

  return (
    <main className={css.page} aria-labelledby="admin-client-details-title">
      <section className={css.contentCard}>
        <div className={css.headerStack}>
          <PageHeader
            title={name}
            titleId="admin-client-details-title"
            icon={<Users size={23} aria-hidden="true" />}
            actionsLayout="responsive"
            actions={
              client && access?.canChangeStatus && !client.isDefault ? (
                <AdminStatusActionMenu
                  menuLabel="Manage client status"
                  actionLabel={
                    client.status === 'active'
                      ? 'Block client'
                      : 'Reactivate client'
                  }
                  isDeactivateAction={client.status === 'active'}
                  disabled={pending}
                  onAction={() =>
                    setAction({
                      id: clientId,
                      revision: client.revision,
                      status: client.status === 'active' ? 'blocked' : 'active',
                      reasonCode: '',
                      explanation: '',
                      error: '',
                    })
                  }
                />
              ) : undefined
            }
          />

          {!detail.current?.error && (
            <div className={css.statisticsBlock}>
              {statistics.current?.value ? (
                <StatsGrid
                  columns={4}
                  tabletColumns={2}
                  ariaLabel="Client order statistics"
                >
                  {cards.map(({ key, title, tone, Icon }) => (
                    <StatsCard
                      key={key}
                      title={title}
                      tone={tone}
                      icon={<Icon size={26} aria-hidden="true" />}
                      value={statistics.current!.value![key].count}
                      meta={
                        formatMoney(statistics.current!.value![key].amount) ??
                        '—'
                      }
                    />
                  ))}
                </StatsGrid>
              ) : statistics.current?.error ? (
                <ProfileResourceState
                  variant="error"
                  title="Client order statistics could not be loaded"
                  description={statistics.current.error}
                  onRetry={statistics.retry}
                  sideActionOnDesktop
                />
              ) : (
                <StatsLoadingSkeleton
                  count={4}
                  columns={4}
                  tabletColumns={2}
                  label="Loading client order statistics"
                />
              )}
            </div>
          )}
        </div>
      </section>

      <section className={css.contentCard}>
        <div className={css.tabsSection}>
          {!detail.current?.error && (
            <Tabs
              items={visibleTabs}
              activeValue={activeTab}
              ariaLabel="Client details tabs"
              idBase="admin-client-tabs"
              mobileVisibleCount={1}
              tabletVisibleCount={5}
              onChange={(tab) =>
                window.history.pushState(
                  null,
                  '',

                  buildAdminClientDetailPath(
                    clientId,
                    tab === 'details' ? undefined : tab
                  )
                )
              }
            />
          )}

          {!detail.current ? (
            <TabPanel
              idBase="admin-client-tabs"
              value={activeTab}
              activeValue={activeTab}
              className={css.sectionStack}
            >
              <ProfileSectionHeader
                title={
                  activeTab === 'details'
                    ? 'Client information'
                    : (tabs.find((tab) => tab.value === activeTab)?.label ??
                      'Details')
                }
                description={
                  activeTab === 'details'
                    ? 'Review the client profile and purchasing history.'
                    : activeTab === 'orders'
                      ? 'Review orders placed by this client.'
                      : undefined
                }
                icon={
                  activeTab === 'comments' ? (
                    <MessageSquareText size={21} />
                  ) : activeTab === 'orders' ? (
                    <ShoppingBag size={21} />
                  ) : activeTab === 'activity' ? (
                    <History size={22} aria-hidden="true" />
                  ) : (
                    <UserRound size={21} />
                  )
                }
              />

              <ProfileResourceState
                variant="loading"
                title="Loading client details"
                description="The client information is being loaded."
              />
            </TabPanel>
          ) : detail.current.error ? (
            <ProfileResourceState
              variant="error"
              title="Client details could not be loaded"
              description={detail.current.error}
              onRetry={detail.retry}
              sideActionOnDesktop
            />
          ) : (
            client && (
              <TabPanel
                idBase="admin-client-tabs"
                value={activeTab}
                activeValue={activeTab}
                className={css.sectionStack}
              >
                {activeTab === 'details' ? (
                  <>
                    <ProfileSectionHeader
                      title="Client information"
                      description="Review the client profile and purchasing history."
                      icon={<UserRound size={21} />}
                    />

                    <ClientInformationTab client={client} />
                  </>
                ) : activeTab === 'statistics' ? (
                  <>
                    <ProfileSectionHeader
                      title="Statistics"
                      description="Review successful client sales across all pharmacies or a selected owner and pharmacy."
                      icon={<ChartNoAxesCombined size={21} />}
                    />

                    <AdminClientSalesChart
                      clientId={clientId}
                      canViewOwners={canViewOwners}
                      canViewPharmacies={canViewPharmacies}
                    />
                  </>
                ) : activeTab === 'pharmacies' ? (
                  <AdminClientPharmaciesTab
                    clientId={clientId}
                    canViewOwners={canViewOwners}
                    canViewPharmacies={canViewPharmacies}
                  />
                ) : activeTab === 'products' ? (
                  <AdminClientProductsTab
                    clientId={clientId}
                    canViewOwners={canViewOwners}
                    canViewProducts={canViewProducts}
                  />
                ) : activeTab === 'comments' ? (
                  <ClientCommentsTab
                    key={clientId}
                    clientId={clientId}
                    canManage={Boolean(access?.canEdit)}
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
                      key={clientId}
                      scopeClientId={clientId}
                    />
                  </AdminPermissionGate>
                ) : activeTab === 'activity' && canViewActivity ? (
                  <>
                    <ProfileSectionHeader
                      title="Activity history"
                      description="Review account registration, profile updates, status changes and private Admin comment events for this client."
                      icon={<History size={22} aria-hidden="true" />}
                    />

                    <ActivityHistory
                      key={clientId}
                      scopeClientId={clientId}
                      initialState={parseAdminClientActivitySegments(
                        pathname.split('/').slice(5)
                      )}
                    />
                  </>
                ) : activeTab === 'activity' ? (
                  <ProfileResourceState
                    variant="error"
                    title="Access denied"
                    description="You do not have permission to view client activity."
                  />
                ) : (
                  <ProfileSectionHeader
                    title={
                      tabs.find((tab) => tab.value === activeTab)?.label ??
                      'Details'
                    }
                    icon={<UserRound size={21} />}
                  />
                )}
              </TabPanel>
            )
          )}
        </div>
      </section>

      {currentAction && client && access?.canChangeStatus && (
        <ReasonModal
          eyebrow="Manage client status"
          title={
            currentAction.status === 'blocked'
              ? 'Block client?'
              : 'Reactivate client?'
          }
          description={
            currentAction.status === 'blocked'
              ? 'The client will be signed out and cannot place new orders. Existing orders can still be completed by pharmacies.'
              : 'The client can sign in again. Previously revoked sessions remain revoked.'
          }
          reasonOptions={
            currentAction.status === 'blocked'
              ? ADMIN_CLIENT_BLOCK_REASONS
              : ADMIN_CLIENT_REACTIVATION_REASONS
          }
          explanationOnlyForOther
          selectedReasonCode={currentAction.reasonCode}
          onReasonCodeChange={(reasonCode) =>
            setAction((previous) =>
              previous
                ? { ...previous, reasonCode, explanation: '', error: '' }
                : null
            )
          }
          value={currentAction.explanation}
          onValueChange={(explanation) =>
            setAction((previous) =>
              previous ? { ...previous, explanation, error: '' } : null
            )
          }
          fieldName="clientStatusExplanation"
          fieldLabel="Explanation"
          placeholder="Enter the reason for this decision..."
          maxLength={500}
          confirmDisabled={
            !currentAction.reasonCode ||
            (currentAction.reasonCode === 'other' &&
              !currentAction.explanation.trim())
          }
          requestError={currentAction.error}
          isLoading={pending}
          tone={currentAction.status === 'blocked' ? 'danger' : 'accent'}
          confirmLabel={
            currentAction.status === 'blocked'
              ? 'Block client'
              : 'Reactivate client'
          }
          cancelLabel="Cancel"
          onCancel={() => {
            if (!pending) setAction(null);
          }}
          onConfirm={() => void submitStatus()}
        />
      )}
    </main>
  );
}
