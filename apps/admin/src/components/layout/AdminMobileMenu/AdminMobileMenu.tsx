'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Globe2 } from 'lucide-react';

import { useAuth } from '@e-pharmacy/auth/react';
import { SideMenu } from '@e-pharmacy/ui/cabinet';
import { UserBadge } from '@e-pharmacy/ui/data-display';
import { Logo } from '@e-pharmacy/ui/media';
import { MobileOffcanvasBase } from '@e-pharmacy/ui/overlays';
import { CloseIconButton, LogoutButton } from '@e-pharmacy/ui/primitives';

import { requestProductNavigationRefresh } from '@/lib/products/product-navigation-refresh';
import { requestProductRequestNavigationRefresh } from '@/lib/product-requests/product-request-navigation-refresh';

import { ADMIN_ROUTES } from '@/lib/routes';
import type { AdminNavigationItem } from '@/lib/layout/navigation';

import { useAdminPharmacyOwnerNavigationBadge } from '@/providers/AdminPharmacyOwnerNavigationBadgeProvider';
import { useAdminPharmacyNavigationBadges } from '@/providers/AdminPharmacyNavigationBadgeProvider';
import { useAdminProductStatistics } from '@/providers/AdminProductStatisticsProvider';
import { useAdminProductRequestNavigationBadges } from '@/providers/AdminProductRequestNavigationBadgeProvider';

import { ProductNavigationBadge } from '@/components/layout/ProductNavigationBadge/ProductNavigationBadge';
import { ProductRequestNavigationBadges } from '@/components/layout/ProductRequestNavigationBadges/ProductRequestNavigationBadges';
import { PharmacyNavigationBadges } from '@/components/layout/PharmacyNavigationBadges/PharmacyNavigationBadges';

import css from './AdminMobileMenu.module.css';

//===================================================================

type AdminMobileMenuProps = Readonly<{
  id: string;
  items: readonly AdminNavigationItem[];
  isOpen: boolean;
  websiteHref: string | null;
  isLogoutPending: boolean;
  onClose: () => void;
  onLogout: (onSettled?: () => void) => Promise<void>;
}>;

//===================================================================

export function AdminMobileMenu({
  id,
  items,
  isOpen,
  websiteHref,
  isLogoutPending,
  onClose,
  onLogout,
}: AdminMobileMenuProps) {
  const pathname = usePathname();
  const previousPathnameRef = useRef(pathname);
  const { user } = useAuth();
  const { newOwnerCount } = useAdminPharmacyOwnerNavigationBadge();
  const pharmacyCounts = useAdminPharmacyNavigationBadges();
  const productRequestCounts = useAdminProductRequestNavigationBadges();
  const { statistics } = useAdminProductStatistics();
  const newProductCount = statistics?.new ?? null;

  useEffect(() => {
    if (isOpen) requestProductRequestNavigationRefresh();
    if (isOpen) requestProductNavigationRefresh();
  }, [isOpen]);

  useEffect(() => {
    if (previousPathnameRef.current === pathname) return;

    previousPathnameRef.current = pathname;

    if (isOpen) onClose();
  }, [isOpen, onClose, pathname]);

  return (
    <MobileOffcanvasBase
      id={id}
      isOpen={isOpen}
      title="Admin navigation"
      onClose={onClose}
      classNames={{
        backdrop: css.backdrop,
        backdropOpen: css.open,
        panel: css.panel,
      }}
    >
      <div className={css.head}>
        <Logo
          variant="white"
          href={ADMIN_ROUTES.DASHBOARD}
          ariaLabel="E-PHARMACY admin dashboard"
          renderLink={({ href, className, children, ...props }) => (
            <Link
              href={href}
              className={className}
              {...props}
              onClick={onClose}
            >
              {children}
            </Link>
          )}
        />

        <CloseIconButton
          className={css.closeButton}
          variant="light"
          label="Close menu"
          onClick={onClose}
        />
      </div>

      <SideMenu
        variant="inverse"
        items={items}
        activePath={pathname}
        ariaLabel="Mobile admin navigation"
        showChevron={false}
        onNavigate={onClose}
        renderLink={({ item, href, className, children, ...props }) => {
          const isPharmacyOwnersLink =
            item.href === ADMIN_ROUTES.PHARMACY_OWNERS;

          const isPharmaciesLink = item.href === ADMIN_ROUTES.PHARMACIES;
          const isProductsLink = item.href === ADMIN_ROUTES.PRODUCTS;

          const isProductRequestsLink =
            item.href === ADMIN_ROUTES.PRODUCT_REQUESTS;

          const showNewOwnerBadge =
            isPharmacyOwnersLink && newOwnerCount !== null && newOwnerCount > 0;

          return (
            <Link
              href={href}
              className={
                isPharmacyOwnersLink
                  ? `${className} ${css.pharmacyOwnersLink}`
                  : isPharmaciesLink
                    ? `${className} ${css.pharmaciesLink}`
                    : isProductRequestsLink || isProductsLink
                      ? `${className} ${css.productRequestsLink}`
                      : className
              }
              {...props}
            >
              {children}
              {isPharmaciesLink ? (
                <PharmacyNavigationBadges counts={pharmacyCounts} />
              ) : null}

              {isProductsLink ? (
                <ProductNavigationBadge count={newProductCount} />
              ) : null}

              {isProductRequestsLink ? (
                <ProductRequestNavigationBadges counts={productRequestCounts} />
              ) : null}

              {showNewOwnerBadge ? (
                <span
                  className={css.badge}
                  aria-label={`${newOwnerCount} new pharmacy owners`}
                >
                  {newOwnerCount > 99 ? '99+' : newOwnerCount}
                </span>
              ) : null}
            </Link>
          );
        }}
      />

      <div className={css.quickLinks} aria-label="Account quick links">
        <span className={css.quickLinksDivider} aria-hidden="true" />

        {websiteHref ? (
          <a
            className={css.quickLink}
            href={websiteHref}
            target="_blank"
            rel="noreferrer"
            onClick={onClose}
          >
            <Globe2 size={23} aria-hidden="true" />
            <span>Go to the website</span>
          </a>
        ) : (
          <span
            className={`${css.quickLink} ${css.quickLinkDisabled}`}
            aria-disabled="true"
          >
            <Globe2 size={23} aria-hidden="true" />
            <span>Website unavailable</span>
          </span>
        )}
      </div>

      <div className={css.actions}>
        <UserBadge
          href={ADMIN_ROUTES.PROFILE}
          name={user?.name}
          pictureUrl={user?.pictureUrl}
          fallbackLabel="Profile"
          variant="dark"
          onClick={onClose}
        />

        <LogoutButton
          fullWidth
          tone="inverse"
          isLoading={isLogoutPending}
          disabled={isLogoutPending}
          onClick={() => void onLogout(onClose)}
        />
      </div>
    </MobileOffcanvasBase>
  );
}
