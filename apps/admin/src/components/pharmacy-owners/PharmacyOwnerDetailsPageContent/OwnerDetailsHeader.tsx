import {
  BadgeCheck,
  Ban,
  Building2,
  CircleCheckBig,
  CirclePlus,
  Clock3,
  ShieldCheck,
  UserCog,
} from 'lucide-react';

import type { AdminPharmacyOwnerDetail } from '@e-pharmacy/types/admin';
import { PHARMACY_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';

import { PageHeader } from '@e-pharmacy/ui/layout';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';

import {
  StatsCard,
  StatsGrid,
  StatsLoadingSkeleton,
} from '@e-pharmacy/ui/statistics';

import { OwnerStatusActions } from './OwnerStatusActions';

import css from './PharmacyOwnerDetailsPageContent.module.css';

//===================================================================

type Props = Readonly<{
  detail: AdminPharmacyOwnerDetail | null;
  canEditOwner: boolean;
  isMutating: boolean;
  openStatusAction: () => void;
}>;

//===================================================================

export function OwnerDetailsHeader({
  detail,
  canEditOwner,
  isMutating,
  openStatusAction,
}: Props) {
  const statistics = detail?.pharmacyStatistics;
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
  );
}
