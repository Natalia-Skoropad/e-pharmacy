'use client';

import { useMemo, useState } from 'react';
import { History } from 'lucide-react';

import { useAuth } from '@e-pharmacy/auth/react';

import {
  ActivityHistoryView,
  type ActivityHistoryFilters,
} from '@e-pharmacy/ui/cabinet';

import { ProfileSectionHeader } from '@e-pharmacy/ui/profile';
import { type ActivityUrlState } from '@e-pharmacy/validation/audit';

import {
  getPharmacyOrderComments,
  createPharmacyOrderComment,
  deletePharmacyOrderComment,
} from '@/lib/api/browser';

import type { PharmacyOrderDetails } from '@/lib/orders/orders';

import {
  getOrderActivityRecords,
  filterOrderActivityRecords,
} from '@/lib/orders/order-activity-history';

import { ownerActivityNavigation } from '@/lib/activity/owner-activity-navigation';
import { DEFAULT_OWNER_ACTIVITY_URL_STATE } from '@/lib/activity/owner-activity-url';
import { getPharmacyOrderTabPath } from '@/lib/routes';

import { useScopedActivityUrl } from '@/hooks/useScopedActivityUrl';

import { EntityComments } from '@/components/comments/EntityComments';

import css from './OrderDetailsPageContent.module.css';

//===================================================================

const COMMENTS_PER_PAGE = 10;

//===================================================================

export function ManagerCommentTab({
  orderId,
  totalComments,
  isEditable,
  onTotalChange,
}: Readonly<{
  orderId: string;
  totalComments: number;
  isEditable: boolean;
  onTotalChange: (total: number) => void;
}>) {
  return (
    <EntityComments
      showCountWhileLoading
      entityKey={`order:${orderId}`}
      initialTotal={totalComments}
      presentation="profile"
      title="Order comments"
      description="Private comments about this order, visible to authorized pharmacy staff."
      emptyTitle="No internal comments yet"
      emptyText="Internal order comments will appear here."
      isEditable={isEditable}
      placeholder="Write an internal comment for this order..."
      load={(page, options) =>
        getPharmacyOrderComments(
          orderId,
          { page, perPage: COMMENTS_PER_PAGE },
          options
        )
      }
      create={async (text, options) => {
        await createPharmacyOrderComment(
          orderId,
          text,
          options.clientRequestId,
          options
        );
      }}
      remove={(id, options) => deletePharmacyOrderComment(orderId, id, options)}
      onTotalChange={onTotalChange}
    />
  );
}

//===================================================================

export function HistoryTab({
  order,
}: Readonly<{ order: PharmacyOrderDetails }>) {
  const { user } = useAuth();

  const { state, navigate } = useScopedActivityUrl(
    getPharmacyOrderTabPath(order.id, 'history'),
    'orders'
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);

  const records = useMemo(
    () =>
      getOrderActivityRecords(order, (id) => {
        if (user && id === user.id)
          return `${user.name} (current account name)`;
        if (id === order.clientId) return `${order.client} (client)`;
        return `Account ${id}`;
      }),
    [order, user]
  );

  const actorOptions = useMemo(
    () => [
      { value: '', label: 'All actors' },
      ...Array.from(
        new Map(
          records.map((item) => [item.actorUserId, item.actorNameSnapshot])
        ).entries()
      ).map(([value, label]) => ({ value, label, searchText: value })),
    ],
    [records]
  );

  // These photos already belong to the authorized order/current session.
  // The embedded history does not provide historical author profiles.
  const actorPhotos = useMemo<Readonly<Record<string, string | undefined>>>(
    () => ({
      ...(order.clientId && order.clientPhotoUrl
        ? { [order.clientId]: order.clientPhotoUrl }
        : {}),

      ...(user?.pictureUrl ? { [user.id]: user.pictureUrl } : {}),
    }),
    [order.clientId, order.clientPhotoUrl, user]
  );

  const filtered = filterOrderActivityRecords(records, state);
  const totalPages = Math.max(1, Math.ceil(filtered.length / state.perPage));
  const page = Math.min(state.page, totalPages);
  const details = records.find((item) => item.id === selectedId) ?? null;

  const update = (next: ActivityUrlState) => {
    setSelectedId(null);
    navigate({ ...next, pharmacyId: '' });
  };

  const updateFilters = (filters: ActivityHistoryFilters) =>
    update({ ...state, ...filters, page: 1 });

  return (
    <section className={css.methodCard} aria-labelledby="history-title">
      <ProfileSectionHeader
        title="Order history"
        titleId="history-title"
        icon={<History size={22} aria-hidden="true" />}
        description="Review recorded status updates and product changes. Historical events may not include an actor name or request ID."
      />

      <ActivityHistoryView
        navigation={ownerActivityNavigation}
        cabinetLabel="Pharmacy"
        isScoped
        showOwnerSearch={false}
        historicalActorOptions={actorOptions}
        historicalActorPhotos={actorPhotos}
        filters={state}
        perPage={state.perPage}
        data={{
          items: filtered.slice(
            (page - 1) * state.perPage,
            page * state.perPage
          ),

          page,
          perPage: state.perPage,
          total: filtered.length,
          totalPages,
          earliestCreatedAt: records.at(-1)?.createdAt ?? null,
        }}
        isLoading={false}
        listError={null}
        actors={[]}
        areActorsLoading={false}
        activeFiltersCount={
          [
            state.dateFrom || state.dateTo,
            state.action,
            state.section,
            state.employeeUserId,
          ].filter(Boolean).length
        }
        availableActions={[...new Set(records.map((item) => item.action))]}
        availableSections={['orders']}
        availableActorTypes={[]}
        selectedAuditId={details ? selectedId : null}
        details={details}
        detailsReloadVersion={0}
        isDetailsLoading={false}
        detailsError={null}
        pageName={`Order ${order.orderNumber}`}
        openDetails={setSelectedId}
        closeDetails={() => setSelectedId(null)}
        retryDetails={() => setSelectedId(null)}
        retryList={() => undefined}
        updateFilters={updateFilters}
        updateEmployee={(employeeUserId) =>
          update({ ...state, employeeUserId, page: 1 })
        }
        updateOwner={() => undefined}
        updatePerPage={(perPage) => update({ ...state, perPage, page: 1 })}
        updatePage={(page) => update({ ...state, page })}
        resetFilters={() =>
          update({
            ...DEFAULT_OWNER_ACTIVITY_URL_STATE,
            perPage: state.perPage,
          })
        }
      />
    </section>
  );
}
