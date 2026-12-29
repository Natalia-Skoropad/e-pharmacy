import { ShieldCheck, UserCog } from 'lucide-react';

import type { AdminPharmacyOwnerDetail } from '@e-pharmacy/types/admin';

import { PageHeader } from '@e-pharmacy/ui/layout';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';

import type { AdminAccess } from '@/lib/permissions/admin-access';

import { OwnerOverviewStatistics } from './OwnerOverviewStatistics';
import { OwnerStatusActions } from './OwnerStatusActions';

import css from './PharmacyOwnerDetailsPageContent.module.css';

//===================================================================

type Props = Readonly<{
  detail: AdminPharmacyOwnerDetail | null;
  access: AdminAccess;
  canEditOwner: boolean;
  isMutating: boolean;
  openStatusAction: () => void;
}>;

//===================================================================

export function OwnerDetailsHeader({
  detail,
  access,
  canEditOwner,
  isMutating,
  openStatusAction,
}: Props) {
  const isDeactivateAction = detail ? detail.status !== 'blocked' : true;

  return (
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

        <OwnerOverviewStatistics
          access={access}
          statistics={detail?.overviewStatistics ?? null}
        />
      </div>
    </section>
  );
}
