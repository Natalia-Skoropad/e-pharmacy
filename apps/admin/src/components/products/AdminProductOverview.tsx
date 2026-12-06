import { PackageSearch } from 'lucide-react';

import {
  ResponsivePhoto,
  PharmacyPhotoPlaceholder,
} from '@e-pharmacy/ui/media';

import { StatusBadge } from '@e-pharmacy/ui/statistics';
import { RatingSummary, TableDateTime } from '@e-pharmacy/ui/data-display';
import { TextActionButton } from '@e-pharmacy/ui/primitives';
import { ProductRequestCategoryLabel } from '@e-pharmacy/ui/cabinet';

import { PRODUCT_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';
import type { AdminProductDetail } from '@e-pharmacy/types/products';

import { getAdminProductDetailImage } from '@/lib/products/admin-product-image';
import { ADMIN_ROUTES } from '@/lib/routes';

import css from '../product-requests/AdminProductRequestOverview.module.css';

//===================================================================

export function AdminProductOverview({
  detail,
}: Readonly<{ detail: AdminProductDetail }>) {
  const photo = getAdminProductDetailImage(detail);

  return (
    <div className={css.detailsTab}>
      <div className={css.detailsGrid}>
        <div className={css.visualCard}>
          {photo ? (
            <div className={css.imageFrame}>
              <ResponsivePhoto
                src={photo}
                alt={detail.name}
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
                <StatusBadge {...PRODUCT_STATUS_PRESENTATION[detail.status]} />
              </dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Category</dt>
              <dd>
                <ProductRequestCategoryLabel
                  name={
                    detail.category?.name ?? detail.customCategory ?? undefined
                  }
                  custom={!detail.category && Boolean(detail.customCategory)}
                  icon={detail.category?.icon}
                />
              </dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Article</dt>
              <dd>{detail.article || '—'}</dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Product ID</dt>
              <dd>{detail.id}</dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Created date</dt>
              <dd>
                <TableDateTime value={detail.createdAt} />
              </dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Last update date</dt>
              <dd>
                <TableDateTime value={detail.updatedAt} />
              </dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Created by (ID)</dt>
              <dd>{detail.createdBy ?? '—'}</dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Updated by (ID)</dt>
              <dd>{detail.updatedBy ?? '—'}</dd>
            </div>

            <div className={css.metadataItem}>
              <dt>Rating</dt>
              <dd>
                <RatingSummary
                  rating={detail.rating}
                  reviewsCount={detail.reviewsCount}
                  size="sm"
                />
              </dd>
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
    </div>
  );
}
