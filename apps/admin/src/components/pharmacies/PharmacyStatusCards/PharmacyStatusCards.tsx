import {
  Ban,
  ClipboardCheck,
  Clock3,
  RotateCcw,
  ShieldCheck,
  Store,
} from 'lucide-react';

import type { AdminPharmacyStatistics } from '@e-pharmacy/types/admin';
import type { PharmacyStatus } from '@e-pharmacy/types/pharmacies';

import { PHARMACY_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';

import {
  StatsCard,
  StatsGrid,
  type StatsCardTone,
} from '@e-pharmacy/ui/statistics';

import css from './PharmacyStatusCards.module.css';

//===================================================================

type StatusFilter = PharmacyStatus | 'all';

//===================================================================

type Props = Readonly<{
  statistics: AdminPharmacyStatistics;
  status: StatusFilter;
}> &
  (
    | Readonly<{
        buildHref: (status: StatusFilter) => string;
        onChange?: never;
      }>
    | Readonly<{
        buildHref?: never;
        onChange: (status: StatusFilter) => void;
      }>
  );

//===================================================================

// Keep the global registry and the owner-scoped registry in the same order
// and use the same status presentation. The parent owns URL navigation.
const CARDS = [
  { key: 'new', countKey: 'new', tone: 'blue', icon: Store },
  {
    key: 'on_verification',
    countKey: 'onVerification',
    tone: 'purple',
    icon: ClipboardCheck,
  },
  { key: 'active', countKey: 'active', tone: 'green', icon: ShieldCheck },
  {
    key: 'on_moderation',
    countKey: 'onModeration',
    tone: 'orange',
    icon: Clock3,
  },
  {
    key: 'on_reactivation',
    countKey: 'onReactivation',
    tone: 'mustard',
    icon: RotateCcw,
  },
  { key: 'blocked', countKey: 'blocked', tone: 'red', icon: Ban },
] as const satisfies readonly {
  key: PharmacyStatus;
  countKey: keyof AdminPharmacyStatistics;
  tone: StatsCardTone;
  icon: typeof Store;
}[];

//===================================================================

export function PharmacyStatusCards({
  statistics,
  status,
  buildHref,
  onChange,
}: Props) {
  return (
    <StatsGrid
      columns={3}
      tabletColumns={3}
      ariaLabel="Pharmacy status statistics"
    >
      {CARDS.map((card) => {
        const active = status === card.key;
        const target = active ? 'all' : card.key;
        const title = PHARMACY_STATUS_PRESENTATION[card.key].label;
        const Icon = card.icon;

        return (
          <StatsCard
            key={card.key}
            title={title}
            value={statistics[card.countKey]}
            tone={card.tone}
            icon={<Icon size={26} aria-hidden="true" />}
            className={active ? css.activeCard : undefined}
            href={buildHref?.(target)}
            onClick={onChange ? () => onChange(target) : undefined}
            ariaLabel={
              active
                ? `Clear ${title.toLowerCase()} pharmacy status filter`
                : `Filter pharmacies by ${title.toLowerCase()}`
            }
          />
        );
      })}
    </StatsGrid>
  );
}
