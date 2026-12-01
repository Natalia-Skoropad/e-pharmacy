'use client';

import { History } from 'lucide-react';

import { ProfileSectionHeader } from '@e-pharmacy/ui/profile';

import {
  getPharmacyOrderComments,
  createPharmacyOrderComment,
  deletePharmacyOrderComment,
} from '@/lib/api/browser';

import type { PharmacyOrderDetails } from '@/lib/orders/orders';
import { getPharmacyOrderTabPath } from '@/lib/routes';

import { useScopedActivityUrl } from '@/hooks/useScopedActivityUrl';

import { EntityComments } from '@/components/comments/EntityComments';
import { OwnerActivityHistory } from '@/components/settings/ActivitySettings/ActivitySettings';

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
  const { state, navigate } = useScopedActivityUrl(
    getPharmacyOrderTabPath(order.id, 'history'),
    'orders'
  );

  return (
    <section className={css.methodCard} aria-labelledby="history-title">
      <ProfileSectionHeader
        title="Order history"
        titleId="history-title"
        icon={<History size={22} aria-hidden="true" />}
        description="Review recorded order changes. Older events recorded before the shared audit may not be listed."
      />

      <OwnerActivityHistory
        state={state}
        onNavigate={navigate}
        orderId={order.id}
      />
    </section>
  );
}
