'use client';

import {
  Building2,
  CircleAlert,
  Heart,
  Mail,
  MapPin,
  Phone,
} from 'lucide-react';

import { CART_ITEM_TTL_DAYS } from '@e-pharmacy/config/cart';
import { RatingSummary } from '@e-pharmacy/ui/data-display';

import { QuantityCounter } from '@e-pharmacy/ui/forms';
import { ResponsivePhoto } from '@e-pharmacy/ui/media';
import { LinkButton } from '@e-pharmacy/ui/navigation';
import { SvgIcon } from '@e-pharmacy/ui/primitives';

import { formatMoney } from '@e-pharmacy/utils/money';
import { formatPharmacyLocation } from '@e-pharmacy/utils/strings';

import type { CartItem } from '@e-pharmacy/types/cart';
import type { ProductOffer } from '@e-pharmacy/types/products';

import { getTelephoneHref } from '@/lib/contact/telephone';
import { buildPharmacyPath } from '@/lib/routes';
import { getRemainingCartStock } from '@/lib/cart/cart-stock';

import { StockAvailability } from '@/components/common';

import css from './ProductOfferCard.module.css';
import contentCss from './ProductOfferCardContent.module.css';

//===================================================================

export type ProductOfferCardProps = Readonly<{
  productName: string;
  offer: ProductOffer;
  cartItem: CartItem | null;
  pendingQuantity?: number;
  isPending: boolean;
  isItemPending: boolean;
  canUseCart: boolean;
  canShowStock: boolean;
  isFavoritePharmacy?: boolean;
  onIncrement: () => void;
  onDecrement: () => void;
}>;

//===================================================================

function formatDaysCount(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

//===================================================================

export function ProductOfferCard({
  productName,
  offer,
  cartItem,
  pendingQuantity,
  isPending,
  isItemPending,
  canUseCart,
  canShowStock,
  isFavoritePharmacy = offer.pharmacyIsFavorite,
  onIncrement,
  onDecrement,
}: ProductOfferCardProps) {
  const quantity = cartItem?.quantity ?? pendingQuantity ?? 0;
  const phoneHref = getTelephoneHref(offer.pharmacyPhone);

  const pharmacyLocation = formatPharmacyLocation({
    settlement: offer.pharmacyLocation?.settlement,
    region: offer.pharmacyLocation?.region,
  });

  const pharmacyAddress = offer.pharmacyLocation?.address?.trim();

  return (
    <article className={css.card}>
      <div className={css.main}>
        <div className={css.imageWrap}>
          {isFavoritePharmacy ? (
            <span className={contentCss.favoriteBadge}>
              <Heart
                className={contentCss.favoriteIcon}
                size={14}
                fill="currentColor"
                aria-hidden="true"
              />
              Favorite pharmacy
            </span>
          ) : null}

          {offer.pharmacyImageUrl ? (
            <ResponsivePhoto
              preset="offer"
              className={css.image}
              src={offer.pharmacyImageUrl}
              alt={`${offer.pharmacyName} image`}
            />
          ) : (
            <SvgIcon name="icon-shopping-cart" size={32} />
          )}
        </div>

        <div className={css.info}>
          <div className={css.identity}>
            {pharmacyLocation ? (
              <p className={contentCss.location}>{pharmacyLocation}</p>
            ) : null}
            <h3 className={contentCss.title}>{offer.pharmacyName}</h3>
            <RatingSummary
              className={contentCss.rating}
              rating={offer.pharmacyRating ?? 0}
              reviewsCount={offer.pharmacyReviewsCount ?? 0}
              size="sm"
            />
          </div>
          <dl className={contentCss.contacts}>
            {offer.pharmacyPhone ? (
              <div className={contentCss.contactRow}>
                <dt>
                  <Phone size={16} aria-hidden="true" /> Phone
                </dt>
                <dd>
                  {phoneHref ? (
                    <a
                      href={phoneHref}
                      aria-label={`Call ${offer.pharmacyName}: ${offer.pharmacyPhone}`}
                    >
                      {offer.pharmacyPhone}
                    </a>
                  ) : (
                    offer.pharmacyPhone
                  )}
                </dd>
              </div>
            ) : null}
            {pharmacyAddress ? (
              <div className={contentCss.contactRow}>
                <dt>
                  <MapPin size={16} aria-hidden="true" /> Address
                </dt>
                <dd>{pharmacyAddress}</dd>
              </div>
            ) : null}
            {offer.pharmacyEmail ? (
              <div className={contentCss.contactRow}>
                <dt>
                  <Mail size={16} aria-hidden="true" /> Email
                </dt>
                <dd>
                  <a href={`mailto:${offer.pharmacyEmail}`}>
                    {offer.pharmacyEmail}
                  </a>
                </dd>
              </div>
            ) : null}
          </dl>
        </div>
      </div>

      <div className={css.aside}>
        <p className={contentCss.price}>{formatMoney(offer.price) ?? '—'}</p>

        {offer.inStock ? (
          <div className={contentCss.quantityBlock}>
            <QuantityCounter
              value={quantity}
              max={offer.availableQuantity}
              disabled={!canUseCart}
              isLoading={isPending || isItemPending}
              ariaLabel={`Quantity for ${productName} from ${offer.pharmacyName}`}
              onIncrement={onIncrement}
              onDecrement={onDecrement}
            />

            <p className={contentCss.totalLine}>
              Total: <b>{formatMoney(quantity * offer.price)}</b>
            </p>

            {canShowStock ? (
              <StockAvailability
                className={contentCss.stockLine}
                stockQuantity={getRemainingCartStock(
                  offer.availableQuantity,
                  quantity
                )}
              />
            ) : null}
          </div>
        ) : (
          <p className={contentCss.unavailable} role="status">
            <CircleAlert size={17} aria-hidden="true" />
            <span>Currently unavailable in this pharmacy.</span>
          </p>
        )}

        <p className={contentCss.cartNote}>
          The product stays in the cart for{' '}
          {formatDaysCount(CART_ITEM_TTL_DAYS)} and is removed if the order is
          not confirmed.
        </p>

        <LinkButton
          className={contentCss.link}
          href={buildPharmacyPath(offer.pharmacyName, offer.pharmacyId)}
          variant="secondary"
        >
          <Building2 size={17} aria-hidden="true" /> View pharmacy
        </LinkButton>
      </div>
    </article>
  );
}
