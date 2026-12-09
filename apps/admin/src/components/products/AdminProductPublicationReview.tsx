'use client';

import { useState } from 'react';
import { Globe, Trash2, X } from 'lucide-react';

import type {
  AdminProductDetail,
  ProductPublicationField,
} from '@e-pharmacy/types/products';

import { MarkdownContent } from '@e-pharmacy/ui/data-display';
import { ProductRequestCategoryLabel } from '@e-pharmacy/ui/cabinet';
import { ResponsivePhoto } from '@e-pharmacy/ui/media';
import { Button } from '@e-pharmacy/ui/primitives';
import { ConfirmationModal } from '@e-pharmacy/ui/overlays';
import { ProfileSectionHeader } from '@e-pharmacy/ui/profile';

import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';

import { productPublicationChanges } from '@/lib/products/admin-product-editor';
import type { ProductDetailTab } from '@/lib/products/admin-products-paths';
import { getAdminProductDetailImage } from '@/lib/products/admin-product-image';

import css from './AdminCreateProduct.module.css';

//===================================================================

export function AdminProductPublicationReview({
  detail,
  tab,
  canRemove,
  busy,
  onRemove,
}: Readonly<{
  detail: AdminProductDetail;
  tab: ProductDetailTab;
  canRemove: boolean;
  busy: boolean;
  onRemove: (field: ProductPublicationField) => Promise<void>;
}>) {
  const [selected, setSelected] = useState<{
    field: ProductPublicationField;
    label: string;
  } | null>(null);

  const published = detail.publishedValues;

  const changes = productPublicationChanges(detail).filter(
    (change) => change.tab === tab
  );

  if (!published || !changes.length) return null;

  function value(field: ProductPublicationField, previous: boolean) {
    const version = previous ? published! : detail;

    if (field === 'productImage') {
      const src = previous
        ? getProductRequestImageSrc(published!.imageUrl ?? undefined)
        : getAdminProductDetailImage(detail);

      return src ? (
        <div className={css.reviewPhoto}>
          <ResponsivePhoto
            preset="table"
            src={src}
            alt="Product photo"
            sizes="112px"
            className={css.reviewPhotoImage}
            unoptimized
          />
        </div>
      ) : (
        '—'
      );
    }

    if (field === 'categoryId')
      return (
        <ProductRequestCategoryLabel
          name={version.category?.name ?? version.categoryId ?? undefined}
          icon={version.category?.icon}
        />
      );

    const text = version[field];

    return field === 'description' && text ? (
      <MarkdownContent value={text} />
    ) : (
      <span className={css.reviewBody}>{text || '—'}</span>
    );
  }

  return (
    <section
      className={css.reviewCard}
      aria-labelledby="product-publication-review-title"
    >
      <ProfileSectionHeader
        title="Saved unpublished changes"
        titleId="product-publication-review-title"
        description="Review the saved changes alongside the published values. The website remains unchanged until publication."
        icon={<Globe size={21} aria-hidden="true" />}
      />

      <div className={css.reviewGrid}>
        {changes.map((change) => (
          <div className={css.reviewItem} key={change.field}>
            <div className={css.reviewItemHeading}>
              <strong>{change.label}</strong>
              {canRemove ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className={css.reviewRemoveButton}
                  disabled={busy}
                  iconLeft={<Trash2 size={15} />}
                  onClick={() => setSelected(change)}
                >
                  Remove change
                </Button>
              ) : null}
            </div>

            <dl className={css.reviewValues}>
              <div className={css.reviewValue}>
                <dt>Saved / published</dt>
                <dd>{value(change.field, true)}</dd>
              </div>

              <div className={css.reviewValue}>
                <dt>Saved for publication</dt>
                <dd>{value(change.field, false)}</dd>
              </div>
            </dl>
          </div>
        ))}
      </div>

      <ConfirmationModal
        isOpen={Boolean(selected)}
        eyebrow="PRODUCT CHANGES"
        title={`Remove ${selected?.label ?? 'saved'} change?`}
        description="Only this unpublished field change will be discarded. Published data and all other saved changes will remain unchanged."
        confirmLabel="Remove changes"
        cancelLabel="Keep changes"
        destructive
        confirmIconLeft={<Trash2 size={17} />}
        cancelIconLeft={<X size={17} />}
        isLoading={busy}
        onConfirm={() => {
          if (selected && !busy)
            void onRemove(selected.field).then(() => setSelected(null));
        }}
        onCancel={() => {
          if (!busy) setSelected(null);
        }}
      />
    </section>
  );
}
