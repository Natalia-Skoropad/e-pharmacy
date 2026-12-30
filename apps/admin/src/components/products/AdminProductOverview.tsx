import { PackageSearch } from 'lucide-react';

import {
  ResponsivePhoto,
  PharmacyPhotoPlaceholder,
} from '@e-pharmacy/ui/media';

import {
  ProfileSectionHeader,
  ProductWebsiteLink,
} from '@e-pharmacy/ui/profile';

import { TextActionButton } from '@e-pharmacy/ui/primitives';
import { ProductRequestCategoryLabel } from '@e-pharmacy/ui/cabinet';
import { StatusBadge, ProductStatusBadges } from '@e-pharmacy/ui/statistics';

import { PRODUCT_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import type { AdminProductDetail } from '@e-pharmacy/types/products';
import { formatShortDate } from '@e-pharmacy/utils/date';

import { getAdminPublicProductUrl } from '@/lib/products/public-product-link';
import { getAdminProductDisplayImage } from '@/lib/products/admin-product-image';
import { ADMIN_ROUTES } from '@/lib/routes';

import { StatusActivityCard } from '@/components/activity/StatusActivityCard';

import css from '../product-requests/AdminProductRequestOverview.module.css';

//===============================================================

export function AdminProductOverview({
  detail,
}: Readonly<{ detail: AdminProductDetail }>) {
  const display = detail.publishedValues ?? detail;
  const photo = getAdminProductDisplayImage(detail);
  const publicProductHref = getAdminPublicProductUrl(detail);

  return (
    <section
      className={css.detailsTab}
      aria-labelledby="product-overview-title"
    >
      <ProfileSectionHeader
        title="Product details"
        titleId="product-overview-title"
        description="Review the product and its current status. Published data is shown for activated products."
        icon={<PackageSearch size={21} aria-hidden="true" />}
        action={
          publicProductHref ? (
            <ProductWebsiteLink href={publicProductHref} />
          ) : undefined
        }
      />

      <div className={css.detailsGrid}>
        <div className={css.visualCard}>
          {photo ? (
            <div className={css.imageFrame}>
              <ResponsivePhoto
                src={photo}
                alt={display.name}
                preset="panel"
                unoptimized
              />
            </div>
          ) : (
            <PharmacyPhotoPlaceholder
              icon={PackageSearch}
              title="No product photo yet"
              description="No photo has been added to this product."
            />
          )}
        </div>

        <div className={css.card}>
          <p
            className={`${css.productNotice} ${detail.status === 'active' ? css.approved : detail.status === 'blocked' ? css.rejected : ''}`}
          >
            {detail.status === 'new'
              ? 'This product has not been activated yet.'
              : detail.status === 'active'
                ? 'This product is active.'
                : 'This product is blocked.'}
          </p>

          <dl className={css.metadata}>
            <div className={css.metadataItem}>
              <dt>Status</dt>
              <dd>
                <ProductStatusBadges
                  status={detail.status}
                  presentation={PRODUCT_STATUS_PRESENTATION[detail.status]}
                  hasUnpublishedChanges={detail.hasUnpublishedChanges}
                  layout="inline"
                />
              </dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Category</dt>
              <dd>
                <ProductRequestCategoryLabel
                  name={
                    display.category?.name ?? detail.customCategory ?? undefined
                  }
                  custom={!display.category && Boolean(detail.customCategory)}
                  icon={display.category?.icon}
                />
              </dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Article</dt>
              <dd>{display.article || '—'}</dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Product ID</dt>
              <dd>{detail.id}</dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Created date</dt>
              <dd>{formatShortDate(detail.createdAt) ?? '—'}</dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Last update date</dt>
              <dd>{formatShortDate(detail.updatedAt) ?? '—'}</dd>
            </div>

            {detail.sourceRequestId ? (
              <div className={css.metadataItem}>
                <dt>Source product request ID</dt>
                <dd>
                  <TextActionButton
                    href={`${ADMIN_ROUTES.PRODUCT_REQUESTS}/${detail.sourceRequestId}`}
                  >
                    {detail.sourceRequestId}
                  </TextActionButton>
                </dd>
              </div>
            ) : null}
          </dl>
        </div>
      </div>

      <StatusActivityCard
        heading="Product status activity"
        emptyMessage="No accessible recorded product status activity."
        entry={
          detail.statusActivity
            ? {
                title: detail.statusActivity.created
                  ? 'Product created'
                  : 'Product status changed',

                transition: (
                  <>
                    {detail.statusActivity.created ? (
                      <>
                        <span>Created</span>
                        <span aria-hidden="true">→</span>
                      </>
                    ) : detail.statusActivity.before ? (
                      <>
                        <StatusBadge
                          {...PRODUCT_STATUS_PRESENTATION[
                            detail.statusActivity.before
                          ]}
                        />
                        <span aria-hidden="true">→</span>
                      </>
                    ) : null}

                    <StatusBadge
                      {...PRODUCT_STATUS_PRESENTATION[
                        detail.statusActivity.after
                      ]}
                    />
                  </>
                ),

                meta: (
                  <>
                    <span>{detail.statusActivity.actorName}</span>

                    <time dateTime={detail.statusActivity.createdAt}>
                      {new Date(detail.statusActivity.createdAt).toLocaleString(
                        'en-GB'
                      )}
                    </time>
                  </>
                ),

                reason:
                  detail.statusActivity.reason ||
                  (detail.statusActivity.created &&
                  detail.statusActivity.after === 'new'
                    ? 'The product was saved as a draft.'
                    : null),
              }
            : null
        }
      />
    </section>
  );
}
