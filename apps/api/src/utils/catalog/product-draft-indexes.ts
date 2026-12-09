import {
  PRODUCT_ARTICLE_INDEX_NAME,
  PRODUCT_ARTICLE_PARTIAL_FILTER,
  PRODUCT_LEGACY_ARTICLE_INDEX_NAME,
  PRODUCT_SOURCE_REQUEST_INDEX_NAME,
  PRODUCT_SOURCE_REQUEST_PARTIAL_FILTER,
} from '../../constants/catalog/product-indexes';

//===================================================================

// Structural type shared by the driver, migration and dependency-free tests.
type ProductIndex = {
  name?: string;
  key: Record<string, unknown>;
  unique?: boolean;
  sparse?: boolean;
  collation?: unknown;
  partialFilterExpression?: unknown;
};

//===================================================================

type IndexSpec = {
  name: string;
  key: Record<string, 1>;
  filter: Record<string, unknown>;
};

//===================================================================

export const productDraftIndexSpecs: readonly IndexSpec[] = [
  {
    name: PRODUCT_ARTICLE_INDEX_NAME,
    key: { article: 1 },
    filter: PRODUCT_ARTICLE_PARTIAL_FILTER,
  },
  {
    name: PRODUCT_SOURCE_REQUEST_INDEX_NAME,
    key: { sourceRequestId: 1 },
    filter: PRODUCT_SOURCE_REQUEST_PARTIAL_FILTER,
  },
];

//===================================================================

export function matchesProductDraftIndex(
  index: ProductIndex | undefined,
  spec: IndexSpec
): boolean {
  return Boolean(
    index?.unique === true &&
    !index.sparse &&
    !index.collation &&
    JSON.stringify(index.key) === JSON.stringify(spec.key) &&
    JSON.stringify(index.partialFilterExpression) ===
      JSON.stringify(spec.filter)
  );
}

//===================================================================

export function inspectProductDraftIndexes(indexes: readonly ProductIndex[]) {
  const legacy = indexes.find(
    (index) => index.name === PRODUCT_LEGACY_ARTICLE_INDEX_NAME
  );

  const expectedLegacy =
    !legacy ||
    (legacy.key.article === 1 &&
      Object.keys(legacy.key).length === 1 &&
      legacy.unique === true &&
      !legacy.partialFilterExpression &&
      !legacy.sparse &&
      !legacy.collation);

  const unexpectedArticleIndexes = indexes
    .filter(
      (index) =>
        Object.keys(index.key).length === 1 &&
        (index.key.article === 1 || index.key.article === -1) &&
        index.unique === true &&
        index.name !== PRODUCT_ARTICLE_INDEX_NAME &&
        index.name !== PRODUCT_LEGACY_ARTICLE_INDEX_NAME
    )
    .map((index) => index.name ?? '(unnamed)');

  const missingIndexes: string[] = [];
  const mismatchedIndexes: string[] = [];

  for (const spec of productDraftIndexSpecs) {
    const existing = indexes.find((index) => index.name === spec.name);

    if (!existing) missingIndexes.push(spec.name);
    else if (!matchesProductDraftIndex(existing, spec))
      mismatchedIndexes.push(spec.name);
  }

  return {
    ready:
      !legacy &&
      missingIndexes.length === 0 &&
      mismatchedIndexes.length === 0 &&
      unexpectedArticleIndexes.length === 0,

    legacyArticleIndexPresent: Boolean(legacy),
    expectedLegacy,
    missingIndexes,
    mismatchedIndexes,
    unexpectedArticleIndexes,
  };
}
