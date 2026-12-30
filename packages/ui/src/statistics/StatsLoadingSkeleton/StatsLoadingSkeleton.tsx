import clsx from 'clsx';
import { StatsGrid } from '../StatsGrid/StatsGrid';

import css from './StatsLoadingSkeleton.module.css';

//===================================================================

export type StatsLoadingSkeletonProps = Readonly<{
  count?: number;
  columns?: number;
  tabletColumns?: number;
  compact?: boolean;
  label?: string;
  className?: string;
  metaCount?: number;
  metaIndices?: readonly number[];
}>;

//===================================================================

export function StatsLoadingSkeleton({
  count = 4,
  columns = 4,
  tabletColumns = 2,
  compact = false,
  label = 'Loading statistics',
  className,
  metaCount = 0,
  metaIndices,
}: StatsLoadingSkeletonProps) {
  const safeCount = Math.max(1, Math.min(12, Math.trunc(count)));

  return (
    <div className={clsx(css.root, className)} role="status" aria-label={label}>
      <span className={css.visuallyHidden}>{label}</span>

      <StatsGrid
        columns={columns}
        tabletColumns={tabletColumns}
        compact={compact}
        ariaHidden
      >
        {Array.from({ length: safeCount }, (_, index) => (
          <article className={css.card} key={index}>
            <div className={css.header}>
              <span className={clsx(css.block, css.title)} />
              <span className={clsx(css.block, css.icon)} />
            </div>

            <span className={clsx(css.block, css.value)} />

            {(metaIndices ? metaIndices.includes(index) : index < metaCount) ? (
              <span className={clsx(css.block, css.meta)} />
            ) : null}
          </article>
        ))}
      </StatsGrid>
    </div>
  );
}

export default StatsLoadingSkeleton;
