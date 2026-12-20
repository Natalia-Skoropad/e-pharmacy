import {
  CheckCircle2,
  ClipboardList,
  Clock3,
  XCircle,
  type LucideIcon,
} from 'lucide-react';

import type {
  OrderStatisticsCounts,
  OrderStatus,
} from '@e-pharmacy/types/orders';

import { formatMoney } from '@e-pharmacy/utils/money';

import { StatsCard, type StatsCardTone } from '../StatsCard';
import { StatsGrid } from '../StatsGrid';

import css from './OrderStatusCards.module.css';

//===================================================================

type OrderStatisticConfig = Readonly<{
  key: OrderStatus;
  tone: StatsCardTone;
  icon: LucideIcon;
}>;

export type OrderStatusCardsProps = Readonly<{
  counts: OrderStatisticsCounts;

  statusPresentation: Readonly<
    Record<OrderStatus, Readonly<{ label: string }>>
  >;

  className?: string;
  getStatusHref?: (status: OrderStatus) => string | undefined;
  onStatusClick?: (status: OrderStatus) => void;
  activeStatus?: OrderStatus | null;
}>;

//===================================================================

const ORDER_STATISTICS_CONFIG: readonly OrderStatisticConfig[] = [
  {
    key: 'new',
    tone: 'blue',
    icon: ClipboardList,
  },
  {
    key: 'in_progress',
    tone: 'yellow',
    icon: Clock3,
  },
  {
    key: 'successful',
    tone: 'green',
    icon: CheckCircle2,
  },
  {
    key: 'rejected',
    tone: 'red',
    icon: XCircle,
  },
];

//===================================================================

export function OrderStatusCards({
  counts,
  statusPresentation,
  className,
  getStatusHref,
  onStatusClick,
  activeStatus = null,
}: OrderStatusCardsProps) {
  return (
    <StatsGrid
      className={className}
      columns={4}
      tabletColumns={2}
      ariaLabel="Order statistics"
    >
      {ORDER_STATISTICS_CONFIG.map(({ key, tone, icon: Icon }) => {
        const title =
          key === 'new'
            ? `${statusPresentation[key].label} orders`
            : statusPresentation[key].label;

        const value = counts[key];
        const href = getStatusHref?.(key);

        return (
          <StatsCard
            key={key}
            title={title}
            value={value.count}
            meta={formatMoney(value.amount) ?? '—'}
            tone={tone}
            icon={<Icon size={26} aria-hidden="true" />}
            href={href}
            onClick={
              href
                ? undefined
                : onStatusClick
                  ? () => onStatusClick(key)
                  : undefined
            }
            ariaLabel={
              activeStatus === key
                ? `Clear ${title.toLowerCase()} filter`
                : `${title} statistics`
            }
            className={activeStatus === key ? css.activeCard : undefined}
          />
        );
      })}
    </StatsGrid>
  );
}
