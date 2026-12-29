import { PRODUCT_REQUEST_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import { StatusBadge } from '@e-pharmacy/ui/statistics';

import type { AdminRequestDetail } from '@/lib/product-requests/admin-product-request-detail';

import {
  getLatestProductRequestStatusActivity,
  getProductRequestCancellationLabel,
} from './product-request-status-activity';

import { StatusActivityCard } from '@/components/activity/StatusActivityCard';

import css from '@/components/activity/StatusActivityCard.module.css';

//===================================================================

export function ProductRequestStatusActivity({
  request,
}: Readonly<{
  request: Pick<AdminRequestDetail, 'status' | 'cancelledBy' | 'history'>;
}>) {
  const activity = getLatestProductRequestStatusActivity(request.history);

  const cancellationLabel =
    activity?.entry.status === 'rejected'
      ? getProductRequestCancellationLabel(request)
      : null;

  return (
    <StatusActivityCard
      heading="Product request status activity"
      emptyMessage="No product request status changes to display yet."
      entry={
        activity
          ? {
              title: activity.created
                ? 'Product request created'
                : 'Product request status changed',

              transition: (
                <>
                  {!activity.entry.isInferred && activity.created ? (
                    <>
                      <span>Created</span>
                      <span aria-hidden="true">→</span>
                    </>
                  ) : !activity.entry.isInferred &&
                    activity.previous &&
                    !activity.previous.isInferred ? (
                    <>
                      <StatusBadge
                        {...PRODUCT_REQUEST_STATUS_PRESENTATION[
                          activity.previous.status
                        ]}
                      />

                      {activity.previousNeedsChanges ? (
                        <StatusBadge label="Needs changes" tone="neutral" />
                      ) : null}
                      <span aria-hidden="true">→</span>
                    </>
                  ) : null}

                  <StatusBadge
                    {...PRODUCT_REQUEST_STATUS_PRESENTATION[
                      activity.entry.status
                    ]}
                  />

                  {activity.needsChanges ? (
                    <StatusBadge label="Needs changes" tone="neutral" />
                  ) : null}

                  {cancellationLabel ? (
                    <StatusBadge
                      label={cancellationLabel}
                      tone="neutral"
                      className={css.activityCancellationBadge}
                    />
                  ) : null}
                </>
              ),

              meta: activity.entry.isInferred ? (
                <span>
                  Legacy history · exact transition and event time unavailable
                </span>
              ) : (
                <>
                  <span>
                    {activity.entry.actorNameSource === 'current_owner' &&
                    activity.entry.actorName
                      ? `${activity.entry.actorName} (current account name)`
                      : activity.entry.actorName ||
                        (activity.actorRole
                          ? `${activity.actorRole} (name not recorded)`
                          : 'Actor not recorded')}
                  </span>

                  <time dateTime={activity.entry.createdAt}>
                    {new Date(activity.entry.createdAt).toLocaleString('en-GB')}
                  </time>
                </>
              ),

              reason: activity.entry.description,
            }
          : null
      }
    />
  );
}
