import { createElement } from 'react';
import type { ReactNode } from 'react';

import type { LucideIcon } from 'lucide-react';

import {
  Boxes,
  ClipboardList,
  FilePlus2,
  LayoutDashboard,
  Building2,
  PackageSearch,
  ShoppingBag,
  Settings,
  Users,
} from 'lucide-react';

import { PHARMACY_ROUTES, matchPharmacyRoute } from '@/lib/routes';

//===================================================================

const ICON_SIZE = 18;

//===================================================================

// App-local metadata stays independent of the UI layer. The shared cabinet
// components consume its structural link/group contract.
export type PharmacyNavigationLinkItem = Readonly<{
  type?: 'link';
  label: string;
  href: string;
  icon?: ReactNode;
  exact?: boolean;
  disabled?: boolean;
}>;

//===================================================================

export type PharmacyNavigationItem =
  | PharmacyNavigationLinkItem
  | Readonly<{
      type: 'group';
      label: string;
      icon?: ReactNode;
      children: readonly PharmacyNavigationLinkItem[];
    }>;

//===================================================================

function createNavigationIcon(icon: LucideIcon): ReactNode {
  return createElement(icon, {
    size: ICON_SIZE,
    'aria-hidden': true,
  });
}

//===================================================================

export const PHARMACY_NAVIGATION: readonly PharmacyNavigationItem[] = [
  {
    label: 'Dashboard',
    href: PHARMACY_ROUTES.DASHBOARD,
    icon: createNavigationIcon(LayoutDashboard),
  },
  {
    label: 'Orders',
    href: PHARMACY_ROUTES.ORDERS,
    icon: createNavigationIcon(ShoppingBag),
  },
  {
    label: 'Clients',
    href: PHARMACY_ROUTES.CLIENTS,
    icon: createNavigationIcon(Users),
  },
  {
    label: 'Own products',
    href: PHARMACY_ROUTES.PRODUCTS,
    icon: createNavigationIcon(Boxes),
  },
  {
    label: 'All products',
    href: PHARMACY_ROUTES.ALL_PRODUCTS,
    icon: createNavigationIcon(PackageSearch),
  },
  {
    label: 'Product requests',
    href: PHARMACY_ROUTES.PRODUCT_REQUESTS,
    icon: createNavigationIcon(FilePlus2),
  },
  {
    label: 'Pharmacies',
    href: PHARMACY_ROUTES.PHARMACIES,
    icon: createNavigationIcon(Building2),
  },
  {
    type: 'group',
    label: 'Settings',
    icon: createNavigationIcon(Settings),

    children: [
      {
        label: 'Employees',
        href: PHARMACY_ROUTES.SETTINGS_EMPLOYEES,
        disabled: true,
      },
      // Enable each route only once its protected API and real page are ready.
      {
        label: 'Positions',
        href: PHARMACY_ROUTES.SETTINGS_POSITIONS,
        disabled: true,
      },
      {
        label: 'Activity history',
        href: PHARMACY_ROUTES.SETTINGS_ACTIVITY,
        disabled: true,
      },
    ],
  },
];

//===================================================================

const PHARMACY_PROFILE_PRESENTATION: PharmacyNavigationLinkItem = {
  label: 'Pharmacy profile',
  href: PHARMACY_ROUTES.PROFILE,
  icon: createNavigationIcon(ClipboardList),
};

//===================================================================

export function getPharmacyNavigationItemByPathname(
  pathname: string
): PharmacyNavigationItem | null {
  const route = matchPharmacyRoute(pathname);

  if (route.family === 'profile') {
    return PHARMACY_PROFILE_PRESENTATION;
  }

  if (!route.basePath) return null;

  return (
    PHARMACY_NAVIGATION.find((item) =>
      item.type === 'group'
        ? route.family === 'settings' &&
          item.children.some(
            (child) =>
              child.href === `${route.basePath}/${route.segments[0] ?? ''}`
          )
        : item.href === route.basePath
    ) ?? null
  );
}
