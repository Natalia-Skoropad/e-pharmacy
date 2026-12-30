import type { CSSProperties, ReactNode } from 'react';
import clsx from 'clsx';

import css from './StatsGrid.module.css';

//===================================================================

type StatsGridStyle = CSSProperties & {
  '--stats-grid-columns'?: string;
  '--stats-grid-tablet-columns'?: string;
};

//===================================================================

export type StatsGridProps = Readonly<{
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
  ariaHidden?: boolean;
  compact?: boolean;
  columns?: number;
  tabletColumns?: number;
}>;

//===================================================================

export function StatsGrid({
  children,
  className,
  ariaLabel,
  ariaHidden,
  compact = false,
  columns,
  tabletColumns,
}: StatsGridProps) {
  const style: StatsGridStyle = {
    '--stats-grid-columns': columns ? String(columns) : undefined,

    '--stats-grid-tablet-columns': tabletColumns
      ? String(tabletColumns)
      : undefined,
  };

  return (
    <div
      className={clsx(css.grid, compact && css.compact, className)}
      style={style}
      aria-label={ariaLabel}
      aria-hidden={ariaHidden}
    >
      {children}
    </div>
  );
}
