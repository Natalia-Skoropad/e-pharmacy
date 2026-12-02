import clsx from 'clsx';

import { Container } from '@e-pharmacy/ui/layout';

import CatalogCardSkeleton, {
  type CatalogCardSkeletonVariant,
} from '@/components/catalog/CatalogCardSkeleton/CatalogCardSkeleton';

import layoutCss from '../CatalogFiltersShell/CatalogFiltersShell.module.css';
import css from './CatalogPageLoading.module.css';

//===================================================================

export type CatalogPageLoadingProps = Readonly<{
  label: string;
  variant: CatalogCardSkeletonVariant;
}>;

//===================================================================

function FilterFieldSkeleton() {
  return (
    <div className={css.filterField} aria-hidden="true">
      <span className={clsx(css.block, css.filterLabel)} />
      <span className={clsx(css.block, css.filterControl)} />
    </div>
  );
}

//===================================================================

export default function CatalogPageLoading({
  label,
  variant,
}: CatalogPageLoadingProps) {
  // Pharmacies have only two searchable selectors; Reset filters is conditional.
  const isProduct = variant === 'product';
  const filterCount = variant === 'product' ? 3 : 2;

  return (
    <div className={css.page} aria-busy="true">
      <div className={css.section}>
        <Container>
          <div className={css.breadcrumbs} aria-hidden="true">
            <span className={clsx(css.block, css.breadcrumbHome)} />
            <span className={clsx(css.block, css.breadcrumbCurrent)} />
          </div>

          <div className={clsx(css.block, css.title)} aria-hidden="true" />

          <div
            className={clsx(
              layoutCss.pharmacyLayout,
              isProduct && layoutCss.productLayout
            )}
            aria-hidden="true"
          >
            <div className={layoutCss.searchCard}>
              <div
                className={clsx(
                  layoutCss.searchGrid,
                  isProduct
                    ? layoutCss.searchGridProduct
                    : layoutCss.searchGridPharmacy
                )}
              >
                {Array.from({ length: filterCount }, (_, index) => (
                  <FilterFieldSkeleton key={index} />
                ))}
              </div>
            </div>

            <div className={layoutCss.catalogToolbar}>
              <div className={css.countPlaceholder}>
                <span className={clsx(css.block, css.countLabel)} />
              </div>
              <div className={layoutCss.desktopSort}>
                <div className={css.sortField}>
                  <span className={clsx(css.block, css.sortLabel)} />
                  <span className={clsx(css.block, css.sortControl)} />
                </div>
              </div>
            </div>
          </div>

          <CatalogCardSkeleton count={6} label={label} variant={variant} />
        </Container>
      </div>
    </div>
  );
}
