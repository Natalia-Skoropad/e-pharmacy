import type { BreadcrumbItem } from '@e-pharmacy/ui/navigation';
import { isValidObjectId } from '@e-pharmacy/validation/url';

import { resolveAdminPharmaciesRoute } from '@/lib/pharmacies/admin-pharmacy-url';
import { resolveAdminPharmacyOwnersRoute } from '@/lib/pharmacy-owners/admin-pharmacy-owner-url';

import {
  resolveAdminProductDetailRoute,
  buildAdminProductDetailPath,
  PRODUCT_DETAIL_TAB_LABELS,
} from '@/lib/products/admin-products-paths';

import {
  isRequestTab,
  REQUEST_TAB_LABELS,
  requestTabPath,
} from '@/lib/product-requests/admin-product-request-detail';

import {
  resolveAdminClientsPath,
  buildAdminClientDetailPath,
  resolveAdminOwnerClientsPath,
} from '@/lib/clients/admin-clients-paths';

import {
  ADMIN_ORDER_DETAIL_TAB_LABELS,
  buildAdminOrderDetailPath,
  resolveAdminOrderDetailPathname,
  resolveAdminOrdersPath,
} from '@/lib/orders/admin-orders-paths';

import { ADMIN_ROUTES } from '@/lib/routes';

//===================================================================

type BreadcrumbRoute = Readonly<{
  href: string;
  label: string;

  parent?: Readonly<{
    label: string;
  }>;
}>;

//===================================================================

const BREADCRUMB_ROUTES: readonly BreadcrumbRoute[] = [
  { href: ADMIN_ROUTES.DASHBOARD, label: 'Dashboard' },
  { href: ADMIN_ROUTES.PROFILE, label: 'Profile' },
  { href: ADMIN_ROUTES.PHARMACY_OWNERS, label: 'Pharmacy Owners' },
  { href: ADMIN_ROUTES.PHARMACIES, label: 'Pharmacies' },
  { href: ADMIN_ROUTES.PRODUCTS, label: 'Products' },
  { href: ADMIN_ROUTES.PRODUCT_REQUESTS, label: 'Product Requests' },
  { href: ADMIN_ROUTES.CLIENTS, label: 'Clients' },
  { href: ADMIN_ROUTES.ORDERS, label: 'Orders' },
  {
    href: ADMIN_ROUTES.REVIEWS_PHARMACIES,
    label: 'Pharmacy reviews',
    parent: { label: 'Reviews' },
  },
  {
    href: ADMIN_ROUTES.REVIEWS_PRODUCTS,
    label: 'Product reviews',
    parent: { label: 'Reviews' },
  },
  {
    href: ADMIN_ROUTES.SETTINGS_EMPLOYEES,
    label: 'Employees',
    parent: { label: 'Settings' },
  },
  {
    href: ADMIN_ROUTES.SETTINGS_POSITIONS,
    label: 'Positions',
    parent: { label: 'Settings' },
  },
  {
    href: ADMIN_ROUTES.SETTINGS_SITE_PAGES,
    label: 'Site pages',
    parent: { label: 'Settings' },
  },
  {
    href: ADMIN_ROUTES.SETTINGS_PRODUCT_CATEGORIES,
    label: 'Product categories',
    parent: { label: 'Settings' },
  },
  {
    href: ADMIN_ROUTES.SETTINGS_ACTIVITY,
    label: 'Activity history',
    parent: { label: 'Settings' },
  },
];

//===================================================================

function isPathWithinRoute(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}

//===================================================================

export function getAdminBreadcrumbsByPathname(
  pathname: string,
  currentDetailLabel?: string
): readonly BreadcrumbItem[] {
  if (isPathWithinRoute(pathname, ADMIN_ROUTES.PROFILE)) {
    const tab = pathname.slice(`${ADMIN_ROUTES.PROFILE}/`.length);

    const labels: Readonly<Record<string, string>> = {
      documents: 'Documents',
      comments: 'Comments',
      sessions: 'Active sessions',
    };

    return labels[tab]
      ? [
          { label: 'Profile', href: ADMIN_ROUTES.PROFILE },
          { label: labels[tab] },
        ]
      : [{ label: 'Profile' }];
  }

  if (isPathWithinRoute(pathname, ADMIN_ROUTES.PHARMACY_OWNERS)) {
    const suffix = pathname
      .slice(ADMIN_ROUTES.PHARMACY_OWNERS.length)
      .replace(/^\/+|\/+$/g, '');

    const parts = suffix ? suffix.split('/') : [];
    const ownerId = parts[0];

    // The scoped registry has stricter filters than the other owner tabs.
    // Resolve it exactly as its route does before exposing a detail breadcrumb.
    if (ownerId && (parts[1] === 'clients' || parts[1] === 'orders')) {
      const route =
        parts[1] === 'clients'
          ? resolveAdminOwnerClientsPath(ownerId, parts.slice(2))
          : resolveAdminOrdersPath(parts.slice(2), {
              scope: 'owner',
              scopeId: ownerId,
            });

      if (route.kind !== 'registry') return [{ label: 'Pharmacy Owners' }];

      const canonicalOwnerId = ownerId.toLowerCase();

      return [
        { label: 'Pharmacy Owners', href: ADMIN_ROUTES.PHARMACY_OWNERS },
        {
          label: currentDetailLabel ?? `Owner #${canonicalOwnerId}`,
          href: `${ADMIN_ROUTES.PHARMACY_OWNERS}/${canonicalOwnerId}`,
        },
        { label: parts[1] === 'clients' ? 'Clients' : 'Orders' },
      ];
    }

    const ownerTabs: Readonly<Record<string, string>> = {
      statistics: 'Statistics',
      pharmacies: 'Linked pharmacies',
      products: 'Products',
      'product-requests': 'Product requests',
      documents: 'Documents',
      comments: 'Comments',
      activity: 'Activity history',
      sessions: 'Active sessions',
    };

    if (
      ownerId &&
      isValidObjectId(ownerId) &&
      (parts.length === 1 ||
        Boolean(ownerTabs[parts[1]]) ||
        /^(year|month)-/.test(parts[1] ?? ''))
    ) {
      const ownerUrl = `${ADMIN_ROUTES.PHARMACY_OWNERS}/${ownerId}`;

      const tabLabel = /^(year|month)-/.test(parts[1] ?? '')
        ? 'Statistics'
        : ownerTabs[parts[1]];

      const base: BreadcrumbItem[] = [
        { label: 'Pharmacy Owners', href: ADMIN_ROUTES.PHARMACY_OWNERS },
        {
          label: currentDetailLabel ?? `Owner #${ownerId}`,
          ...(tabLabel ? { href: ownerUrl } : {}),
        },
      ];

      if (tabLabel) base.push({ label: tabLabel });

      return base;
    }

    const route = resolveAdminPharmacyOwnersRoute(parts);

    if (route.kind === 'detail') {
      return [
        { label: 'Pharmacy Owners', href: ADMIN_ROUTES.PHARMACY_OWNERS },
        { label: currentDetailLabel ?? `Owner #${route.ownerId}` },
      ];
    }

    return [{ label: 'Pharmacy Owners' }];
  }

  if (isPathWithinRoute(pathname, ADMIN_ROUTES.PHARMACIES)) {
    const suffix = pathname
      .slice(ADMIN_ROUTES.PHARMACIES.length)
      .replace(/^\/+|\/+$/g, '');

    const route = resolveAdminPharmaciesRoute(suffix ? suffix.split('/') : []);

    if (route.kind === 'detail') {
      const detailUrl = `${ADMIN_ROUTES.PHARMACIES}/${route.pharmacyId}`;

      const tabLabels: Readonly<Record<string, string>> = {
        data: 'Pharmacy data',
        about: 'About pharmacy',
        payment: 'Payment details',
        documents: 'Documents',
        comments: 'Comments',
        reviews: 'Reviews',
        statistics: 'Statistics',
        orders: 'Orders',
        clients: 'Clients',
        products: 'Products',
        activity: 'Activity history',
      };

      const subTabLabel = tabLabels[route.tab];

      return [
        { label: 'Pharmacies', href: ADMIN_ROUTES.PHARMACIES },
        {
          label: currentDetailLabel ?? `Pharmacy #${route.pharmacyId}`,
          ...(subTabLabel ? { href: detailUrl } : {}),
        },

        ...(subTabLabel ? [{ label: subTabLabel }] : []),
      ];
    }

    return [{ label: 'Pharmacies' }];
  }

  if (isPathWithinRoute(pathname, ADMIN_ROUTES.CLIENTS)) {
    const route = resolveAdminClientsPath(
      pathname.slice(ADMIN_ROUTES.CLIENTS.length).split('/').filter(Boolean)
    );

    if (route.kind === 'detail') {
      const labels = {
        statistics: 'Statistics',
        orders: 'Orders',
        pharmacies: 'Pharmacies',
        products: 'Products',
        comments: 'Comments',
        activity: 'Activity history',
      };

      return [
        { label: 'Clients', href: ADMIN_ROUTES.CLIENTS },
        {
          label: currentDetailLabel ?? `Client #${route.clientId}`,

          ...(route.tab
            ? { href: buildAdminClientDetailPath(route.clientId) }
            : {}),
        },

        ...(route.tab ? [{ label: labels[route.tab] }] : []),
      ];
    }

    return [{ label: 'Clients' }];
  }

  if (pathname === `${ADMIN_ROUTES.PRODUCTS}/new`) {
    return [
      { label: 'Products', href: ADMIN_ROUTES.PRODUCTS },
      { label: 'Create product' },
    ];
  }

  if (isPathWithinRoute(pathname, ADMIN_ROUTES.PRODUCTS)) {
    const detail = resolveAdminProductDetailRoute(
      pathname.slice(ADMIN_ROUTES.PRODUCTS.length).split('/').filter(Boolean)
    );

    if (detail)
      return [
        { label: 'Products', href: ADMIN_ROUTES.PRODUCTS },
        {
          label: currentDetailLabel ?? 'Product',

          ...(detail.tab !== 'details'
            ? { href: buildAdminProductDetailPath(detail.id) }
            : {}),
        },

        ...(detail.tab !== 'details'
          ? [{ label: PRODUCT_DETAIL_TAB_LABELS[detail.tab] }]
          : []),
      ];
  }

  if (isPathWithinRoute(pathname, ADMIN_ROUTES.PRODUCT_REQUESTS)) {
    const [id, tab] = pathname
      .slice(ADMIN_ROUTES.PRODUCT_REQUESTS.length)
      .split('/')
      .filter(Boolean);

    if (id && isValidObjectId(id))
      return [
        { label: 'Product requests', href: ADMIN_ROUTES.PRODUCT_REQUESTS },
        {
          label: currentDetailLabel ?? 'Product request',

          ...(tab && isRequestTab(tab)
            ? { href: requestTabPath(id, 'details') }
            : {}),
        },

        ...(tab && isRequestTab(tab) && tab !== 'details'
          ? [{ label: REQUEST_TAB_LABELS[tab] }]
          : []),
      ];
  }

  if (isPathWithinRoute(pathname, ADMIN_ROUTES.ORDERS)) {
    const detail = resolveAdminOrderDetailPathname(pathname);

    if (detail) {
      const isProducts = detail.tab === 'products';

      return [
        { label: 'Orders', href: ADMIN_ROUTES.ORDERS },
        {
          label: currentDetailLabel ?? `Order #${detail.orderId}`,

          ...(!isProducts
            ? { href: buildAdminOrderDetailPath(detail.orderId) }
            : {}),
        },

        ...(!isProducts
          ? [{ label: ADMIN_ORDER_DETAIL_TAB_LABELS[detail.tab] }]
          : []),
      ];
    }

    return [{ label: 'Orders' }];
  }

  const route = BREADCRUMB_ROUTES.find((candidate) =>
    isPathWithinRoute(pathname, candidate.href)
  );

  if (!route) return [];

  if (!route.parent) {
    return [{ label: route.label }];
  }

  return [{ label: route.parent.label }, { label: route.label }];
}
