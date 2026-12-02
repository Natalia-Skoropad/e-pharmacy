import type { ReactNode } from 'react';
import clsx from 'clsx';

import CatalogCardSkeleton from '@/components/catalog/CatalogCardSkeleton/CatalogCardSkeleton';

import css from './CatalogFiltersShell.module.css';

//===================================================================

export type CatalogFiltersShellProps = Readonly<{
  headingId: string;
  heading: string;
  layout: 'pharmacy' | 'product';
  searchFields: ReactNode;
  desktopFilterFields: ReactNode;
  resetAction: ReactNode;
  countLabel: ReactNode;
  desktopSort: ReactNode;
  isPending: boolean;
  pendingContent?: ReactNode;
  stackOnTablet?: boolean;
}>;

//===================================================================

function CatalogFiltersShell({
  headingId,
  heading,
  layout,
  searchFields,
  desktopFilterFields,
  resetAction,
  countLabel,
  desktopSort,
  isPending,
  pendingContent,
  stackOnTablet = false,
}: CatalogFiltersShellProps) {
  return (
    <section
      className={clsx(
        css.region,
        css.pharmacyLayout,
        layout === 'product' && css.productLayout,
        stackOnTablet && css.stackOnTablet
      )}
      aria-labelledby={headingId}
      aria-busy={isPending || undefined}
      data-pharmacy-pending={isPending ? 'true' : undefined}
    >
      <h2 className="visually-hidden" id={headingId}>
        {heading}
      </h2>

      <div className={css.searchCard}>
        <div
          className={clsx(
            css.searchGrid,

            layout === 'product'
              ? css.searchGridProduct
              : css.searchGridPharmacy,
            resetAction &&
              (layout === 'product'
                ? css.searchGridProductWithReset
                : css.searchGridPharmacyWithReset)
          )}
        >
          {searchFields}
          <div className={css.desktopFilters}>{desktopFilterFields}</div>

          {resetAction ? (
            <div className={css.desktopResetSlot}>{resetAction}</div>
          ) : null}
        </div>
      </div>

      <div className={css.catalogToolbar}>
        {countLabel}
        <div className={css.desktopSort}>{desktopSort}</div>
      </div>

      {isPending
        ? (pendingContent ?? (
            <CatalogCardSkeleton
              count={3}
              variant={layout}
              label={
                layout === 'product'
                  ? 'Updating product results'
                  : 'Updating pharmacy results'
              }
            />
          ))
        : null}
    </section>
  );
}

export default CatalogFiltersShell;
