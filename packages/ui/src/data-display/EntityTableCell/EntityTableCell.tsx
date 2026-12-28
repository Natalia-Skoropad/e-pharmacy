import type { ReactNode } from 'react';
import clsx from 'clsx';

import {
  TableImagePreview,
  type TableImagePreviewProps,
} from '../../media/TableImagePreview';

import { TextActionButton } from '../../primitives/TextActionButton';
import { formatInitials } from '../format-initials';

import tableCss from '../DataTable/DataTable.module.css';
import css from './EntityTableCell.module.css';

//===================================================================

type EntityTableCellPhoto = Readonly<
  Pick<TableImagePreviewProps, 'src' | 'fallback' | 'size'> & {
    alt?: string;
  }
>;

//===================================================================

type EntityTableCellStatusPlacement = 'stacked' | 'inline';

//===================================================================

export type EntityTableCellProps = Readonly<{
  name: string;
  href?: string | null;
  prefetch?: boolean;
  disabled?: boolean;
  photo?: EntityTableCellPhoto;
  status?: ReactNode;
  statusPlacement?: EntityTableCellStatusPlacement;
  className?: string;
}>;

//===================================================================

// Consumers provide the already authorized link and resolved image source.
// This component is purely presentational and does not fetch entity data.
export function EntityTableCell({
  name,
  href,
  prefetch,
  disabled = false,
  photo,
  status,
  statusPlacement = 'stacked',
  className,
}: EntityTableCellProps) {
  return (
    <span className={clsx(css.cell, className)}>
      {photo ? (
        <TableImagePreview
          src={photo.src}
          alt={photo.alt ?? ''}
          fallback={photo.fallback ?? formatInitials(name)}
          size={photo.size}
        />
      ) : null}

      <span
        className={clsx(
          css.copy,
          statusPlacement === 'inline' && css.copyInline
        )}
      >
        <span
          className={clsx(
            css.nameRow,
            statusPlacement === 'inline' && Boolean(status) && css.nameRowInline
          )}
        >
          {disabled ? (
            <TextActionButton
              className={clsx(css.name, css.disabledName)}
              disabled
            >
              {name}
            </TextActionButton>
          ) : href ? (
            <TextActionButton
              className={css.name}
              href={href}
              prefetch={prefetch}
            >
              {name}
            </TextActionButton>
          ) : (
            <span className={css.name}>{name}</span>
          )}
          {statusPlacement === 'inline' ? status : null}
        </span>

        {statusPlacement === 'stacked' ? status : null}
      </span>
    </span>
  );
}

//===================================================================

export type EntityTableCellSkeletonProps = Readonly<{
  photoSize?: number;
  showStatus?: boolean;
  statusPlacement?: EntityTableCellStatusPlacement;
}>;

//===================================================================

// Reuse the DataTable shimmer, including its reduced-motion treatment.
// A missing photoSize represents a name-only cell.
export function EntityTableCellSkeleton({
  photoSize,
  showStatus = false,
  statusPlacement = 'stacked',
}: EntityTableCellSkeletonProps) {
  const status = showStatus ? (
    <span className={clsx(tableCss.skeletonCell, css.statusSkeleton)} />
  ) : null;

  return (
    <span className={css.cell} aria-hidden="true">
      {photoSize !== undefined ? (
        <span
          className={clsx(tableCss.skeletonCell, css.photoSkeleton)}
          style={{ width: photoSize, height: photoSize, flexBasis: photoSize }}
        />
      ) : null}

      <span className={clsx(css.copy, css.skeletonCopy)}>
        <span
          className={clsx(
            css.nameRow,
            statusPlacement === 'inline' && Boolean(status) && css.nameRowInline
          )}
        >
          <span className={clsx(tableCss.skeletonCell, css.nameSkeleton)} />
          {statusPlacement === 'inline' ? status : null}
        </span>

        {statusPlacement === 'stacked' ? status : null}
      </span>
    </span>
  );
}
