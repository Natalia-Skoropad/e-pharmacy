/** Temporary test-data fallback. Replace with external inventory integration later.
 * Existing positive legacy prices are preserved; pharmacy prices are persisted
 * only when initial stock is received, never recalculated on a read.
 */
export function initialDemoOfferPrice(
  productId: string,
  pharmacyId: string,
  legacyPrice?: number | null
): number {
  if (
    typeof legacyPrice === 'number' &&
    Number.isFinite(legacyPrice) &&
    legacyPrice > 0
  )
    return legacyPrice;

  let hash = 2166136261;

  for (const char of `${productId.toLowerCase()}:${pharmacyId.toLowerCase()}`)
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);

  return 200 + ((hash >>> 0) % 100);
}

//===================================================================

// Only the two known synthetic arrival paths may qualify for a manual repair.
export const DEMO_INITIAL_ARRIVAL_COMMENTS = [
  'Initial stock added from the owner-wide product catalog.',
  'Initial stock quantity added when the product was added to the pharmacy.',
] as const;

//===================================================================

const INITIAL_COMMENTS = new Set<string>(DEMO_INITIAL_ARRIVAL_COMMENTS);

//===================================================================

type InitialOffer = {
  productId: { toString(): string };
  pharmacyId: { toString(): string };
  price: number;
  totalQuantity: number;
  reservedQuantity: number;
  availableQuantity: number;
};

//===================================================================

type InitialMovement = {
  productId: { toString(): string };
  pharmacyId: { toString(): string };
  eventType: string;
  source: string;
  comment: string;
  orderId?: unknown;
  stockDelta: number;
  reservedDelta: number;
  availableDelta: number;
  stockAfter: number;
  reservedAfter: number;
  availableAfter: number;
  unitPrice: number;
};

//===================================================================

export function isUntouchedInitialArrival(
  offer: InitialOffer,
  rows: readonly InitialMovement[]
): boolean {
  const productId = String(offer.productId);

  if (!/^[a-f0-9]{24}$/i.test(productId)) return false;

  const expected = 100 + (Number.parseInt(productId.slice(-2), 16) % 35);
  const row = rows[0];

  return (
    offer.price === 0 &&
    rows.length === 1 &&
    !!row &&
    String(row.productId) === productId &&
    String(row.pharmacyId) === String(offer.pharmacyId) &&
    offer.totalQuantity === expected &&
    offer.availableQuantity === expected &&
    offer.reservedQuantity === 0 &&
    row.eventType === 'arrival' &&
    row.source === 'pharmacy_stock' &&
    INITIAL_COMMENTS.has(row.comment) &&
    !row.orderId &&
    row.unitPrice === 0 &&
    row.stockDelta === expected &&
    row.availableDelta === expected &&
    row.reservedDelta === 0 &&
    row.stockAfter === expected &&
    row.availableAfter === expected &&
    row.reservedAfter === 0
  );
}
