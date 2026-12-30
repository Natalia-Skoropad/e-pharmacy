import { USER_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import type { AdminPharmacyOwnerDetail } from '@e-pharmacy/types/admin';
import { StatusBadge } from '@e-pharmacy/ui/statistics';
import { formatDateTime } from '@e-pharmacy/utils/date';

import { StatusActivityCard } from '@/components/activity/StatusActivityCard';

//===================================================================

export function OwnerStatusActivity({
  detail,
}: Readonly<{
  detail: Pick<AdminPharmacyOwnerDetail, 'status' | 'statusActivity'>;
}>) {
  const activity = detail.statusActivity;

  return (
    <StatusActivityCard
      heading="Pharmacy owner status activity"
      emptyMessage={
        detail.status === 'new'
          ? 'No pharmacy owner status changes to display yet.'
          : 'No recorded pharmacy owner status change is available.'
      }
      entry={
        activity
          ? {
              title: activity.created
                ? 'Pharmacy owner account created'
                : 'Pharmacy owner status changed',

              transition: (
                <>
                  {activity.created ? (
                    <>
                      <span>Created</span>
                      <span aria-hidden="true">→</span>
                    </>
                  ) : activity.before ? (
                    <>
                      <StatusBadge
                        {...USER_STATUS_PRESENTATION[activity.before]}
                      />
                      <span aria-hidden="true">→</span>
                    </>
                  ) : null}

                  <StatusBadge {...USER_STATUS_PRESENTATION[activity.after]} />
                </>
              ),

              meta: (
                <>
                  <span>{activity.actorName ?? 'Actor not recorded'}</span>
                  <time dateTime={activity.createdAt}>
                    {formatDateTime(activity.createdAt) ?? '—'}
                  </time>
                </>
              ),

              reason: activity.reason,
            }
          : null
      }
    />
  );
}
