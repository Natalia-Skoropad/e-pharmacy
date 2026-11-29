import {
  buildScopedActivityUrl,
  parseScopedActivityUrl,
} from '../activity/owner-activity-url';

import { isOwnProductsFilterSegment } from '../products/own-product-paths';

import {
  isOrdersFilterRoute,
  buildOrdersPath,
  buildClientOrdersPath,
  buildRelatedProductOrdersPath,
  parseOrdersSegments,
  parseOrdersPaginationSegments,
} from '../orders/order-paths';

import {
  buildStockMovementPath,
  parseStockMovementSegments,
} from '../products/stock-movement-paths';

import {
  buildOwnProductClientsPath,
  parseOwnProductClientsSegments,
} from '../products/own-product-clients-paths';

import {
  buildOwnProductPharmaciesPath,
  parseOwnProductPharmaciesSegments,
} from '../products/own-product-pharmacies-paths';

import {
  buildSalesChartPath,
  parseSalesChartSegments,
} from '../statistics/sales-chart-paths';

import {
  buildClientPurchasedProductsPath,
  parseClientPurchasedProductsSegments,
} from '../clients/client-purchased-products-paths';

import {
  buildClientPharmaciesPath,
  parseClientPharmaciesSegments,
} from '../clients/client-pharmacies-path';

//===================================================================

/** Canonical browser selection contract. Server membership is always authoritative. */
const ID = /^[0-9a-f]{24}$/i;

const CREATE_ORDER_PATH =
  /^\/pharmacy\/orders\/new\/pharmacy-id-([0-9a-f]{24})$/i;

//===================================================================

export function isExplicitOrderCreatePath(pathname: string): boolean {
  return CREATE_ORDER_PATH.test(pathname);
}

//===================================================================

const DETAIL_OPERATION =
  /^\/pharmacy\/pharmacies\/([0-9a-f]{24})\/(orders|clients|products)(?:\/|$)/i;

const LEGACY_OPERATION = /^\/pharmacy\/(orders|clients|products)(?:\/|$)/;

//===================================================================

/** Order details are owner-scoped: authorization is checked by order ID on the server. */
export function isOwnerOrderDetailPath(pathname: string): boolean {
  const history =
    /^(\/pharmacy\/orders\/details\/order-id-[a-f0-9]{24}\/history)\/(.+)$/i.exec(
      pathname
    );

  if (history)
    return (
      buildScopedActivityUrl(
        parseScopedActivityUrl(history[2]!.split('/'), 'orders'),
        history[1]!,
        'orders'
      ) === pathname
    );

  return /^\/pharmacy\/orders\/(?:[a-f0-9]{24}|details\/order-id-[a-f0-9]{24}(?:\/(?:delivery-method|payment-method|comments|history))?)\/?$/i.test(
    pathname
  );
}

//===================================================================

/** Clients registry and owner client cards do not require a selected pharmacy. */
export function isOwnerClientsListPath(pathname: string): boolean {
  const base = '/pharmacy/clients';

  if (pathname === base) return true;
  if (!pathname.startsWith(`${base}/`)) return false;

  return pathname
    .slice(base.length + 1)
    .split('/')
    .every((segment) =>
      /^(?:pharmacy-|status-|successful-orders-|date-from-|date-to-|search-name-|client-id-|contact-|email-|phone-|address-).+|^(?:page-[1-9]\d*|per-page-(?:20|50|100))$/.test(
        segment
      )
    );
}

//===================================================================

/** Owner-wide Orders list works without an operational current-pharmacy selection. */
export function isOwnerOrdersListPath(pathname: string): boolean {
  const base = '/pharmacy/orders';

  if (pathname === base) return true;
  if (!pathname.startsWith(`${base}/`)) return false;

  const segments = pathname.slice(base.length + 1).split('/');

  if (!isOrdersFilterRoute(segments)) return false;

  const params = { filters: segments };

  return (
    buildOrdersPath(
      parseOrdersSegments(params),
      parseOrdersPaginationSegments(params)
    ) === pathname
  );
}

//===================================================================

/** Only known client detail tabs are account-wide; invalid paths remain closed. */
export function isOwnerClientDetailPath(pathname: string): boolean {
  if (
    /^\/pharmacy\/clients\/[0-9a-f]{24}(?:\/(?:pharmacies|statistics|orders|products|comments))?\/?$/i.test(
      pathname
    )
  ) {
    return true;
  }

  // Client sales chart filters belong to the client card even when no
  // pharmacy is selected in the cabinet.
  const clientSales =
    /^\/pharmacy\/clients\/([0-9a-f]{24})\/(details|statistics)\/(.+)$/i.exec(
      pathname
    );
  if (clientSales) {
    try {
      const base = `/pharmacy/clients/${clientSales[1]}/${clientSales[2]}`;
      const options = { allowPharmacy: clientSales[2] === 'statistics' };

      return (
        buildSalesChartPath(
          base,
          parseSalesChartSegments(clientSales[3]!.split('/'), options),
          options
        ) === pathname
      );
    } catch {
      return false;
    }
  }

  // Purchased-products filters are owner-scoped, including nested category,
  // date and product ID routes; they must never inherit a selected pharmacy.
  const purchased =
    /^\/pharmacy\/clients\/([0-9a-f]{24})\/products\/(.+)$/i.exec(pathname);

  if (purchased) {
    try {
      const parsed = parseClientPurchasedProductsSegments(
        purchased[2]!.split('/')
      );

      return (
        buildClientPurchasedProductsPath(
          purchased[1]!,
          parsed.filters,
          parsed.pagination
        ) === pathname
      );
    } catch {
      return false;
    }
  }

  // Client-specific Orders are owner-scoped and keep their filters in the
  // client card. An additional client-id segment must never override the card.
  const clientOrders =
    /^\/pharmacy\/clients\/([0-9a-f]{24})\/orders\/(.+)$/i.exec(pathname);

  if (clientOrders) {
    const parts = clientOrders[2]!.split('/');

    if (
      !isOrdersFilterRoute(parts) ||
      parts.some((part) => part.startsWith('client-id-'))
    )
      return false;

    try {
      return (
        buildClientOrdersPath(
          clientOrders[1]!,
          parseOrdersSegments({ filters: parts }),
          parseOrdersPaginationSegments({ filters: parts })
        ) === pathname
      );
    } catch {
      return false;
    }
  }

  // Canonical pharmacy filters are still part of the owner-wide client card.
  // Validate the filter grammar instead of treating arbitrary nested paths as
  // selection-free operational routes.
  const match = /^\/pharmacy\/clients\/([0-9a-f]{24})\/pharmacies\/(.+)$/i.exec(
    pathname
  );

  if (!match) return false;

  try {
    const state = parseClientPharmaciesSegments(match[2]!.split('/'));

    return buildClientPharmaciesPath(match[1]!, state) === pathname;
  } catch {
    return false;
  }
}

//===================================================================

/** Own products list/filter pages belong to the owner, not one selected pharmacy. */
export function isOwnerProductsListPath(pathname: string): boolean {
  const base = '/pharmacy/products';

  if (pathname === base) return true;
  if (!pathname.startsWith(`${base}/`)) return false;

  return pathname
    .slice(base.length + 1)
    .split('/')
    .every(isOwnProductsFilterSegment);
}

//===================================================================

/** Owner product cards are owner-wide, like the Own products registry. */
export function isOwnerProductDetailPath(pathname: string): boolean {
  if (
    /^\/pharmacy\/products\/[0-9a-f]{24}(?:\/(?:details|statistics|related-orders|stock-movement|clients|pharmacies|comments))?\/?$/i.test(
      pathname
    )
  ) {
    return true;
  }

  const sales =
    /^\/pharmacy\/products\/([0-9a-f]{24})\/statistics\/(.+)$/i.exec(pathname);
  if (sales) {
    try {
      const base = `/pharmacy/products/${sales[1]}/statistics`;

      return (
        buildSalesChartPath(
          base,
          parseSalesChartSegments(sales[2]!.split('/'), {
            allowPharmacy: true,
          }),
          { allowPharmacy: true }
        ) === pathname
      );
    } catch {
      return false;
    }
  }

  // Owner product pharmacy filters do not require a globally selected pharmacy.
  // Backend membership checks remain authoritative for data returned by the API.
  const pharmacies =
    /^\/pharmacy\/products\/([0-9a-f]{24})\/pharmacies\/(.+)$/i.exec(pathname);
  if (pharmacies) {
    try {
      return (
        buildOwnProductPharmaciesPath(
          pharmacies[1]!,
          parseOwnProductPharmaciesSegments(pharmacies[2]!.split('/'))
        ) === pathname
      );
    } catch {
      return false;
    }
  }

  // Related orders is a product-detail tab even when URL filters are present.
  // Only canonical, valid segments qualify; the API still enforces owner scope.
  const relatedOrders =
    /^\/pharmacy\/products\/([0-9a-f]{24})\/related-orders\/(.+)$/i.exec(
      pathname
    );

  if (relatedOrders) {
    const segments = relatedOrders[2]!.split('/');

    if (!isOrdersFilterRoute(segments)) return false;

    try {
      return (
        buildRelatedProductOrdersPath(
          relatedOrders[1]!,
          parseOrdersSegments({ filters: segments }),
          parseOrdersPaginationSegments({ filters: segments })
        ) === pathname
      );
    } catch {
      return false;
    }
  }

  // Owner-wide stock movement belongs to the product card even without a
  // globally selected pharmacy. The route is only syntactic authorization:
  // backend endpoints must still verify access to the pharmacy in the URL.
  const stock =
    /^\/pharmacy\/products\/([0-9a-f]{24})\/stock-movement\/(.+)$/i.exec(
      pathname
    );

  if (!stock) {
    const buyers =
      /^\/pharmacy\/products\/([0-9a-f]{24})\/clients\/(.+)$/i.exec(pathname);

    if (!buyers) return false;

    try {
      return (
        buildOwnProductClientsPath(
          buyers[1]!,
          parseOwnProductClientsSegments(buyers[2]!.split('/'))
        ) === pathname
      );
    } catch {
      return false;
    }
  }

  try {
    return (
      buildStockMovementPath(
        stock[1]!,
        parseStockMovementSegments(stock[2]!.split('/'))
      ) === pathname
    );
  } catch {
    return false;
  }
}

//===================================================================

let authorizedPharmacyId: string | null = null;

//===================================================================

export function isOperationalPharmacyPath(pathname: string): boolean {
  return (
    (LEGACY_OPERATION.test(pathname) &&
      !isOwnerOrdersListPath(pathname) &&
      !isOwnerOrderDetailPath(pathname) &&
      !isOwnerClientsListPath(pathname) &&
      !isOwnerClientDetailPath(pathname) &&
      !isOwnerProductsListPath(pathname) &&
      !isOwnerProductDetailPath(pathname)) ||
    DETAIL_OPERATION.test(pathname)
  );
}

//===================================================================

export function isLegacyOperationalPharmacyPath(pathname: string): boolean {
  return (
    LEGACY_OPERATION.test(pathname) &&
    !isOwnerOrdersListPath(pathname) &&
    !isOwnerOrderDetailPath(pathname) &&
    !isOwnerClientsListPath(pathname) &&
    !isOwnerClientDetailPath(pathname) &&
    !isOwnerProductsListPath(pathname) &&
    !isOwnerProductDetailPath(pathname)
  );
}

//===================================================================

export function getPharmacyIdFromDetailPath(pathname: string): string | null {
  return (
    CREATE_ORDER_PATH.exec(pathname)?.[1]?.toLowerCase() ??
    DETAIL_OPERATION.exec(pathname)?.[1]?.toLowerCase() ??
    null
  );
}

//===================================================================

/** Settings belongs to the account, never to the cabinet's selected pharmacy. */
export function isOwnerSettingsPath(pathname: string): boolean {
  return /^\/pharmacy\/settings(?:\/|$)/.test(pathname);
}

//===================================================================

/** A malformed explicit query must not silently fall back to another pharmacy. */
export function readExplicitPharmacySelection(
  pathname: string,
  search: string
): { id: string | null; invalid: boolean } {
  const pathId = getPharmacyIdFromDetailPath(pathname);

  if (pathId) return { id: pathId, invalid: false };

  // Order cards are authorized by order ID, not the cabinet's selected pharmacy.
  // Ignore legacy pharmacyId queries until the provider canonicalizes the URL.
  if (
    isOwnerOrderDetailPath(pathname) ||
    isOwnerSettingsPath(pathname) ||
    /^\/pharmacy\/dashboard(?:\/|$)/.test(pathname)
  )
    return { id: null, invalid: false };

  const query = new URLSearchParams(search);
  const all = query.getAll('pharmacyId');

  if (all.length === 0) return { id: null, invalid: false };

  if (all.length !== 1 || !ID.test(all[0] ?? '')) {
    return { id: null, invalid: true };
  }

  return { id: all[0]!.toLowerCase(), invalid: false };
}

//===================================================================

export function withSelectedPharmacyQuery(
  pathname: string,
  search: string,
  pharmacyId: string
): string {
  if (!ID.test(pharmacyId)) throw new TypeError('Invalid pharmacy ID.');

  const params = new URLSearchParams(search);

  params.set('pharmacyId', pharmacyId.toLowerCase());

  return `${pathname}?${params.toString()}`;
}

//===================================================================

/** Memberships are an allow-list; neither URLs nor storage grant access. */
export function resolveSelectedPharmacyId({
  explicit,
  preferredId,
  memberships,
}: Readonly<{
  explicit: Readonly<{ id: string | null; invalid: boolean }>;
  preferredId: string | null;
  memberships: readonly Readonly<{ id: string }>[];
}>): string | null {
  if (explicit.invalid) return null;

  const allowed = (candidate: string | null) =>
    candidate &&
    memberships.some(
      (membership) => membership.id.toLowerCase() === candidate.toLowerCase()
    )
      ? candidate.toLowerCase()
      : null;

  if (explicit.id) return allowed(explicit.id);
  if (preferredId && allowed(preferredId)) return allowed(preferredId);

  return memberships.length === 1 ? allowed(memberships[0]!.id) : null;
}

//===================================================================

/** Only the authenticated selection provider may update this value. */
export function setAuthorizedPharmacySelection(value: string | null): void {
  authorizedPharmacyId = value && ID.test(value) ? value.toLowerCase() : null;
}

//===================================================================

export function getAuthorizedPharmacySelection(): string | null {
  return authorizedPharmacyId;
}
