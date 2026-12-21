'use client';

import { useState } from 'react';

import {
  Info,
  MessageSquareText,
  Package,
  ShoppingCart,
  Wallet,
} from 'lucide-react';

import type {
  AdminOrderDetailItem,
  AdminOrderDetailResponse,
} from '@e-pharmacy/types/admin';

import { RatingSummary } from '@e-pharmacy/ui/data-display';
import { CategoryIcon } from '@e-pharmacy/ui/forms';
import { ResponsivePhoto } from '@e-pharmacy/ui/media';
import { LinkButton } from '@e-pharmacy/ui/navigation';
import { ProfileResourceState } from '@e-pharmacy/ui/profile';

import { formatMoney } from '@e-pharmacy/utils/money';

import { getProductRequestImageSrc } from '@/lib/product-requests/product-request-images';
import { buildAdminProductDetailPath } from '@/lib/products/admin-products-paths';

import css from './AdminOrderDetailsPageContent.module.css';

//===================================================================

function ProductPhoto({
  imageUrl,
  name,
}: Readonly<{ imageUrl?: string; name: string }>) {
  const src = getProductRequestImageSrc(imageUrl);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  return (
    <div className={css.itemImageWrap}>
      {src && src !== failedSrc ? (
        <ResponsivePhoto
          preset="compact"
          src={src}
          alt={name}
          className={css.itemImage}
          sizes="(min-width: 768px) 140px, min(287px, calc(100vw - 88px))"
          unoptimized
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <ShoppingCart size={28} aria-hidden="true" />
      )}
    </div>
  );
}

//===================================================================

function OrderProductCard({
  item,
  canViewProducts,
}: Readonly<{
  item: AdminOrderDetailItem;
  canViewProducts: boolean;
}>) {
  return (
    <article
      className={css.itemCard}
      aria-labelledby={`admin-order-product-${item.id}`}
    >
      <ProductPhoto imageUrl={item.imageUrl} name={item.name} />

      <div className={css.itemContent}>
        <div className={css.itemProductInfo}>
          {item.category ? (
            <p className={css.itemCategory}>
              <CategoryIcon name={item.category.icon} size={16} />
              {item.category.name}
            </p>
          ) : null}

          <h3 className={css.itemTitle} id={`admin-order-product-${item.id}`}>
            {item.name}
          </h3>

          <RatingSummary
            className={css.itemRating}
            rating={item.rating ?? 0}
            reviewsCount={item.reviewsCount ?? 0}
            size="sm"
          />
        </div>

        <dl className={css.itemPrices}>
          <div className={css.totalPriceRow}>
            <dt>Total amount</dt>
            <dd>{formatMoney(item.totalPrice) ?? '—'}</dd>
          </div>

          <div className={css.unitPriceRow}>
            <dt>Unit price</dt>
            <dd>{formatMoney(item.unitPrice) ?? '—'}</dd>
          </div>
        </dl>

        <dl className={css.quantityBlock}>
          <dt>Quantity</dt>
          <dd>{item.quantity}</dd>
        </dl>

        {item.exists && item.canOpen && canViewProducts ? (
          <div className={css.itemActions}>
            <LinkButton
              href={buildAdminProductDetailPath(item.productId)}
              variant="secondary"
              size="sm"
              prefetch={false}
              aria-label={`Details: ${item.name}`}
              iconLeft={<Info size={16} aria-hidden="true" />}
            >
              Details
            </LinkButton>
          </div>
        ) : null}
      </div>
    </article>
  );
}

//===================================================================

export function AdminOrderProducts({
  order,
  canViewProducts,
}: Readonly<{
  order: AdminOrderDetailResponse;
  canViewProducts: boolean;
}>) {
  return (
    <div className={css.productsGrid}>
      <section className={css.itemsList} aria-label="Products in this order">
        {order.items.length ? (
          order.items.map((item) => (
            <OrderProductCard
              key={item.id}
              item={item}
              canViewProducts={canViewProducts}
            />
          ))
        ) : (
          <ProfileResourceState
            variant="empty"
            title="No products in this order"
            description="No product lines are available."
            icon={<ShoppingCart size={23} aria-hidden="true" />}
          />
        )}
      </section>

      <aside
        className={css.orderSummary}
        aria-labelledby="admin-order-summary-title"
      >
        <h2 className={css.summaryTitle} id="admin-order-summary-title">
          Order summary
        </h2>

        <dl className={css.summaryListCompact}>
          <div>
            <dt>
              <Package size={17} aria-hidden="true" /> Items
            </dt>
            <dd>{order.totalItems}</dd>
          </div>

          <div>
            <dt>
              <Wallet size={17} aria-hidden="true" /> Total
            </dt>
            <dd>{formatMoney(order.totalPrice) ?? '—'}</dd>
          </div>
        </dl>

        <div className={css.clientComment}>
          <div className={css.clientCommentTitle}>
            <MessageSquareText size={18} aria-hidden="true" />
            <strong>Client comment</strong>
          </div>

          <p>{order.clientComment || 'Client did not leave a comment.'}</p>
        </div>
      </aside>
    </div>
  );
}
