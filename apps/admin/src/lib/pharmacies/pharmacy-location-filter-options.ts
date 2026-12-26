/** Options are derived from a complete location snapshot, not the currently filtered table page. */
export type PharmacyLocationOption = Readonly<{
  settlement?: string;
  region?: string;
}>;

//===================================================================

type Row = Readonly<{ location?: PharmacyLocationOption }>;

//===================================================================

export function normalizePharmacyLocationSlug(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '-');
}

//===================================================================

/** Keep location text reversible: spaces and existing hyphens are distinct. */
export function normalizePharmacyLocationText(value: unknown): string {
  return typeof value === 'string'
    ? value
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .trim()
        .slice(0, 120)
    : '';
}

//===================================================================

export function buildPharmacyLocationSegment(
  value: string,
  field: 'region' | 'settlement'
): string {
  const text = normalizePharmacyLocationText(value).toLowerCase();

  if (field === 'region') {
    // Preserve established region slugs (including Kyiv City). A literal
    // hyphen before a suffix must remain distinct from a space.
    if (/^\S+ (region|oblast|city)$/.test(text))
      return encodeURIComponent(normalizePharmacyLocationSlug(text));

    if (!text.includes(' ') && /-(region|oblast|city)$/.test(text))
      return encodeURIComponent(`~${text}`);
  }

  return encodeURIComponent(text);
}

//===================================================================

export function readPharmacyLocationSegment(
  value: string,
  field: 'region' | 'settlement'
): string {
  try {
    const decoded = normalizePharmacyLocationText(decodeURIComponent(value));

    if (field !== 'region' || decoded.includes(' ')) return decoded;
    if (/^~[^~]+-(region|oblast|city)$/i.test(decoded)) return decoded.slice(1);

    return decoded.replace(/-(region|oblast|city)$/i, ' $1');
  } catch {
    return '';
  }
}

//===================================================================

const normalize = (value?: string) => value?.trim() ?? '';

//===================================================================

function choices(values: string[]): string[] {
  const byKey = new Map<string, string>();

  values.filter(Boolean).forEach((value) => {
    const key = value.toLocaleLowerCase();

    if (!byKey.has(key)) byKey.set(key, value);
  });

  return [...byKey.values()].sort((a, b) =>
    a.localeCompare(b, 'uk', { sensitivity: 'base' })
  );
}

//===================================================================

export function getPharmacyLocationFilterOptions(
  rows: readonly Row[],
  settlement: string,
  region: string
) {
  const settlements = choices(
    rows
      .filter(
        (row) =>
          !region ||
          normalize(row.location?.region).toLocaleLowerCase() ===
            region.toLocaleLowerCase()
      )
      .map((row) => normalize(row.location?.settlement))
      .concat(settlement)
  );

  const regions = choices(
    rows.map((row) => normalize(row.location?.region)).concat(region)
  );

  return { settlements, regions };
}
