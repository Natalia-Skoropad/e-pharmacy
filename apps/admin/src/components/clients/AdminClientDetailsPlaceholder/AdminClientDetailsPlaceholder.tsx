'use client';

import { useEffect, useState } from 'react';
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
  getAdminClientDetail,
  getAdminClientOrderStatistics,
} from '@/lib/api/browser/admin-clients.api';

import { buildAdminClientDetailPath } from '@/lib/clients/admin-clients-paths';
import { getAdminClientDisplayName } from '@/lib/clients/client-display-name';

import { dispatchAdminBreadcrumbLabel } from '@/lib/layout/breadcrumb-label-event';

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
  };
}

//===================================================================

// Retain the existing file path so the incremental patch needs no deletion.
export function AdminClientDetails({
  clientId,
}: Readonly<{ clientId: string }>) {
  const pathname = usePathname();
  const segment = pathname.split('/')[4];

  const activeTab =
    tabs.find((tab) => tab.value === segment)?.value ?? 'details';

  const detail = useClientResource<AdminClientDetailResponse>(
    clientId,
    getAdminClientDetail
  );

  const client = detail.current?.value?.client;
  const access = detail.current?.value?.access;

  const statistics = useClientResource<OrderStatisticsCounts>(
    clientId,
    getAdminClientOrderStatistics,
    Boolean(client)
  );

  const name = client ? getAdminClientDisplayName(client) : 'Client details';

  useEffect(() => {
    if (client) dispatchAdminBreadcrumbLabel(name);
  }, [client, name, pathname]);

  const visibleTabs = tabs.filter(
    (tab) => tab.value !== 'activity' || access?.canViewActivity
  );

  return (
    <main className={css.page} aria-labelledby="admin-client-details-title">
      <section className={css.contentCard}>
        <div className={css.headerStack}>
          <PageHeader
            title={name}
            titleId="admin-client-details-title"
            icon={<Users size={23} aria-hidden="true" />}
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
          {client && (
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
            <ProfileResourceState
              variant="loading"
              title="Loading client details"
              description="Please wait while the client profile is loaded."
            />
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
                ) : activeTab === 'activity' && !access?.canViewActivity ? (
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
    </main>
  );
}
