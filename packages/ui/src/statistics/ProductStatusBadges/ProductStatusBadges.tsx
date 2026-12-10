import type { ProductStatus } from '@e-pharmacy/types/products';

import { StatusBadge, type StatusBadgeProps } from '../StatusBadge';

import css from './ProductStatusBadges.module.css';

//===================================================================

/** Publication state is an informational badge, not a lifecycle status. */
export function ProductStatusBadges({
  status,
  presentation,
  hasUnpublishedChanges,
  layout = 'stacked',
}: Readonly<{
  status: ProductStatus;
  presentation: StatusBadgeProps;
  hasUnpublishedChanges?: boolean;
  layout?: 'stacked' | 'inline';
}>) {
  return (
    <span
      className={`${css.statusCell} ${layout === 'inline' ? css.inline : css.stacked}`}
    >
      <StatusBadge {...presentation} />
      {status === 'active' && hasUnpublishedChanges === true ? (
        <StatusBadge label="Unpublished changes" tone="neutral" />
      ) : null}
    </span>
  );
}
