import { PHARMACY_STATUSES, USER_STATUSES } from '../../constants/auth/auth';

//===================================================================

// A read-only inventory of the legacy catalog. No dates or quantities are
// synthesized here: the next migration step must consume a fresh plan.
type OwnerRow = { id: string; status: string };
type PharmacyRow = { id: string; ownerId: string; status: string };
type ProductRow = { id: string; status: string };

//===================================================================

type SelectionRow = {
  id: string;
  ownerId: string;
  productId: string;
  createdAt?: Date;
};

//===================================================================

type OfferRow = {
  id: string;
  pharmacyId: string;
  productId: string;
  createdAt?: Date;
  price: number;
  totalQuantity: number;
  reservedQuantity: number;
  availableQuantity: number;
};

//===================================================================

type CatalogSnapshot = {
  owners: OwnerRow[];
  pharmacies: PharmacyRow[];
  products: ProductRow[];
  selections: SelectionRow[];
  offers: OfferRow[];
};

//===================================================================

type MissingSelection = {
  ownerId: string;
  productId: string;
  earliestKnownDate: string | null;
};

//===================================================================

type MissingOffer = {
  ownerId: string;
  pharmacyId: string;
  productId: string;
  pharmacyStatus: string;
  productStatus: string;
};

//===================================================================

const SAMPLE_LIMIT = 20;

//===================================================================

const pairKey = (left: string, right: string) => `${left}:${right}`;
const validId = (id: string) => /^[a-f0-9]{24}$/.test(id);

//===================================================================

const validDate = (date: Date | undefined): date is Date =>
  date instanceof Date && Number.isFinite(date.getTime());

//===================================================================

function increment(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1;
}

//===================================================================

function sample<T>(rows: T[], row: T): void {
  if (rows.length < SAMPLE_LIMIT) rows.push(row);
}

//===================================================================

/** Compare the union of valid legacy offers and explicit choices with every
 * existing pharmacy of the owner, regardless of pharmacy/account status.
 * The result is diagnostic only; invalid or ambiguous data is never repaired.
 */
export function planOwnerCatalogMigration(
  snapshot: CatalogSnapshot,

  options: {
    includeMissingSelections?: boolean;
    includeMissingOffers?: boolean;
  } = {}
) {
  const blockingIssues: Record<string, number> = {};
  const warnings: Record<string, number> = {};
  const issueSamples: { code: string; id: string }[] = [];

  function issue(code: string, id: string, warning = false) {
    increment(warning ? warnings : blockingIssues, code);
    sample(issueSamples, { code, id });
  }

  const blockedOffers = new Map<
    string,
    (OfferRow & { ownerId: string; pharmacyStatus: string })[]
  >();

  const owners = new Map(snapshot.owners.map((row) => [row.id, row]));
  const products = new Map(snapshot.products.map((row) => [row.id, row]));
  const pharmacies = new Map(snapshot.pharmacies.map((row) => [row.id, row]));
  const pharmaciesByOwner = new Map<string, PharmacyRow[]>();
  const selectedByOwner = new Map<string, Map<string, Date | null>>();
  const explicitPairs = new Set<string>();
  const existingOffers = new Set<string>();
  const selectionPairs = new Set<string>();
  const offerPairs = new Set<string>();

  function select(ownerId: string, productId: string, date?: Date) {
    const selected =
      selectedByOwner.get(ownerId) ?? new Map<string, Date | null>();

    const previous = selected.get(productId);

    if (validDate(date) && (!previous || date < previous))
      selected.set(productId, date);
    else if (!selected.has(productId)) selected.set(productId, null);

    selectedByOwner.set(ownerId, selected);
  }

  function validOwner(id: string): boolean {
    const owner = owners.get(id);

    return (
      validId(id) &&
      !!owner &&
      Object.values<string>(USER_STATUSES).includes(owner.status)
    );
  }

  function publishedProduct(id: string): boolean {
    const product = products.get(id);

    return (
      validId(id) && !!product && ['active', 'blocked'].includes(product.status)
    );
  }

  function validPharmacy(row: PharmacyRow): boolean {
    return (
      validId(row.id) &&
      validOwner(row.ownerId) &&
      Object.values<string>(PHARMACY_STATUSES).includes(row.status)
    );
  }

  for (const pharmacy of snapshot.pharmacies) {
    if (!validPharmacy(pharmacy)) {
      issue('invalid_pharmacy_or_owner', pharmacy.id);
      continue;
    }

    const rows = pharmaciesByOwner.get(pharmacy.ownerId) ?? [];

    rows.push(pharmacy);
    pharmaciesByOwner.set(pharmacy.ownerId, rows);
  }

  for (const selection of snapshot.selections) {
    const key = pairKey(selection.ownerId, selection.productId);

    if (selectionPairs.has(key))
      issue('duplicate_owner_selection', selection.id);

    selectionPairs.add(key);

    if (
      !validId(selection.id) ||
      !validOwner(selection.ownerId) ||
      !publishedProduct(selection.productId)
    ) {
      issue('invalid_owner_selection_reference', selection.id);
      continue;
    }

    if (!validDate(selection.createdAt))
      issue('invalid_selection_date', selection.id);

    explicitPairs.add(key);
    select(selection.ownerId, selection.productId, selection.createdAt);
  }

  for (const offer of snapshot.offers) {
    const key = pairKey(offer.pharmacyId, offer.productId);

    if (offerPairs.has(key)) issue('duplicate_pharmacy_offer', offer.id);

    offerPairs.add(key);

    const pharmacy = pharmacies.get(offer.pharmacyId);

    if (
      !validId(offer.id) ||
      !pharmacy ||
      !validPharmacy(pharmacy) ||
      !publishedProduct(offer.productId)
    ) {
      issue('invalid_offer_reference', offer.id);
      continue;
    }

    existingOffers.add(key);
    select(pharmacy.ownerId, offer.productId, offer.createdAt);

    const quantities = [
      offer.totalQuantity,
      offer.reservedQuantity,
      offer.availableQuantity,
    ];

    if (
      quantities.some((value) => !Number.isSafeInteger(value) || value < 0) ||
      offer.reservedQuantity + offer.availableQuantity !== offer.totalQuantity
    ) {
      issue('invalid_stock_invariant', offer.id);
    }

    if (!Number.isFinite(offer.price) || offer.price < 0)
      issue('invalid_offer_price', offer.id);
    else if (offer.price === 0 && offer.totalQuantity > 0)
      issue('existing_zero_price', offer.id, true);

    if (
      products.get(offer.productId)?.status === 'blocked' &&
      quantities.some((value) => value > 0)
    ) {
      issue('blocked_product_with_stock', offer.id);

      const rows = blockedOffers.get(offer.productId) ?? [];

      rows.push({
        ...offer,
        ownerId: pharmacy.ownerId,
        pharmacyStatus: pharmacy.status,
      });

      blockedOffers.set(offer.productId, rows);
    }

    if (
      pharmacy.status === PHARMACY_STATUSES.NEW &&
      quantities.some((value) => value > 0)
    )
      issue('draft_pharmacy_with_stock', offer.id);

    if (!validDate(offer.createdAt))
      issue('invalid_offer_date', offer.id, true);
  }

  let missingSelections = 0;
  let missingOffers = 0;
  let expectedSelections = 0;
  let expectedOffers = 0;
  let ownersWithoutPharmacies = 0;
  let selectionsWithoutPharmacies = 0;
  let ownersNeedingBackfill = 0;

  const missingOffersByPharmacyStatus: Record<string, number> = {};
  const missingOffersByProductStatus: Record<string, number> = {};
  const missingSelectionSamples: MissingSelection[] = [];
  const missingSelectionRows: MissingSelection[] = [];
  const missingOfferSamples: MissingOffer[] = [];
  const missingOfferRows: MissingOffer[] = [];

  for (const [ownerId, selected] of selectedByOwner) {
    const ownPharmacies = pharmaciesByOwner.get(ownerId) ?? [];

    expectedSelections += selected.size;
    expectedOffers += selected.size * ownPharmacies.length;

    if (!ownPharmacies.length) {
      ownersWithoutPharmacies++;
      selectionsWithoutPharmacies += selected.size;
    }

    if (owners.get(ownerId)?.status === USER_STATUSES.NEW)
      issue('new_owner_with_catalog', ownerId, true);

    let needsBackfill = false;

    for (const [productId, earliest] of selected) {
      if (!explicitPairs.has(pairKey(ownerId, productId))) {
        missingSelections++;
        needsBackfill = true;

        if (!earliest) issue('missing_selection_without_known_date', productId);

        const row = {
          ownerId,
          productId,
          earliestKnownDate: earliest?.toISOString() ?? null,
        };

        sample(missingSelectionSamples, row);

        if (options.includeMissingSelections) missingSelectionRows.push(row);
      }

      for (const pharmacy of ownPharmacies) {
        if (existingOffers.has(pairKey(pharmacy.id, productId))) continue;

        missingOffers++;
        needsBackfill = true;

        const productStatus = products.get(productId)!.status;

        increment(missingOffersByPharmacyStatus, pharmacy.status);
        increment(missingOffersByProductStatus, productStatus);

        const row = {
          ownerId,
          pharmacyId: pharmacy.id,
          productId,
          pharmacyStatus: pharmacy.status,
          productStatus,
        };

        sample(missingOfferSamples, row);
        if (options.includeMissingOffers) missingOfferRows.push(row);
      }
    }

    if (needsBackfill) ownersNeedingBackfill++;
  }

  // Unlike issueSamples, this focused report is complete: the operator needs
  // every affected offer to reconcile existing stock without mutating it.
  const blockedProductStockDetails = Array.from(
    blockedOffers,

    ([productId, rows]) => {
      const sum = (
        key: 'totalQuantity' | 'reservedQuantity' | 'availableQuantity'
      ) => {
        if (rows.some((row) => !Number.isSafeInteger(row[key]) || row[key] < 0))
          return null;

        const total = rows.reduce((value, row) => value + row[key], 0);

        return Number.isSafeInteger(total) ? total : null;
      };

      return {
        productId,
        affectedOffers: rows.length,
        totalQuantity: sum('totalQuantity'),
        reservedQuantity: sum('reservedQuantity'),
        availableQuantity: sum('availableQuantity'),

        offers: rows.map((row) => ({
          offerId: row.id,
          ownerId: row.ownerId,
          pharmacyId: row.pharmacyId,
          pharmacyStatus: row.pharmacyStatus,
          totalQuantity: row.totalQuantity,
          reservedQuantity: row.reservedQuantity,
          availableQuantity: row.availableQuantity,
        })),
      };
    }
  );

  return {
    blockedProductStockDetails,

    scanned: {
      pharmacyAccounts: snapshot.owners.length,
      pharmacies: snapshot.pharmacies.length,
      products: snapshot.products.length,
      selections: snapshot.selections.length,
      offers: snapshot.offers.length,
    },

    expectedSelections,
    expectedOffers,
    missingSelections,
    missingOffers,
    ownersNeedingBackfill,
    ownersWithoutPharmacies,
    selectionsWithoutPharmacies,
    missingOffersByPharmacyStatus,
    missingOffersByProductStatus,
    blockingIssues,
    warnings,

    ...(options.includeMissingSelections ? { missingSelectionRows } : {}),
    ...(options.includeMissingOffers ? { missingOfferRows } : {}),

    missingSelectionSamples,
    missingOfferSamples,
    issueSamples,
    sampleLimit: SAMPLE_LIMIT,
  };
}
