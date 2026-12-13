import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

//===================================================================

async function read(relativePath: string): Promise<string> {
  return readFile(resolve(process.cwd(), relativePath), 'utf8');
}

//===================================================================

test('all products remounts from canonical server filters like the other list routes', async () => {
  const routes = await Promise.all([
    read('src/app/pharmacy/all-products/[[...filters]]/page.tsx'),
    read('src/app/pharmacy/all-products/[productId]/page.tsx'),
  ]);

  for (const route of routes) {
    assert.match(route, /const initialFilters = parseAllProductsSegments/);

    assert.match(
      route,
      /<AllProductsPageContent[\s\S]*?key=\{JSON\.stringify\(\[initialFilters, initialPagination\]\)\}[\s\S]*?initialFilters=\{initialFilters\}[\s\S]*?initialPagination=\{initialPagination\}/
    );
  }
});

//===================================================================

test('list failures expose explicit error states and do not present stale owner-scoped inventory', async () => {
  const sources = await Promise.all([
    read(
      'src/components/all-products/AllProductsPageContent/AllProductsPageContent.tsx'
    ),

    read(
      'src/components/products/OwnProductsPageContent/OwnerOwnProductsPageContent.tsx'
    ),

    read(
      'src/components/product-requests/ProductRequestsPageContent/ProductRequestsPageContent.tsx'
    ),
  ]);

  for (const source of sources) {
    assert.match(source, /const \[loadError, setLoadError\]/);
    assert.match(source, /role="alert"|<ProfileResourceState/);

    if (source === sources[1]) {
      assert.match(source, /setStatisticsUnavailable\(true\)/);
      assert.match(source, /setProducts\(\[\]\)/);
      assert.match(source, /setTotalProducts\(0\)/);
    } else {
      assert.doesNotMatch(
        source,
        /catch\s*\{[\s\S]{0,260}?set(?:Products|Requests)\(\[\]\)/
      );
    }
  }
});

//===================================================================

test('text search and remote selectors debounce before request query construction', async () => {
  const [allProducts, ownProducts, productRequests, ownerSearch] =
    await Promise.all([
      read(
        'src/components/all-products/AllProductsPageContent/AllProductsPageContent.tsx'
      ),

      read(
        'src/components/products/OwnProductsPageContent/OwnerOwnProductsPageContent.tsx'
      ),

      read(
        'src/components/product-requests/ProductRequestsPageContent/ProductRequestsPageContent.tsx'
      ),

      read(
        'src/components/all-products/OwnerProductSearch/OwnerProductSearch.tsx'
      ),
    ]);

  assert.match(allProducts, /useDebouncedValue\(filters\.name, 450\)/);
  assert.match(allProducts, /useDebouncedValue\(filters\.article, 450\)/);
  assert.match(allProducts, /getProductsQueryParams\(\s*requestFilters,/);
  assert.match(ownProducts, /<OwnerProductSearch/);
  assert.match(ownProducts, /loadProducts=\{getOwnerOwnProductSuggestions\}/);
  assert.match(ownerSearch, /useDebouncedValue\(/);
  assert.match(ownProducts, /getOwnerOwnProducts\(queryParams/);
  assert.match(productRequests, /<OwnerProductRequestSearch/);
  assert.doesNotMatch(productRequests, /<OwnerRequestedProductSearch/);
  assert.match(productRequests, /getProductRequestsQueryParams\(filters,/);
  assert.doesNotMatch(productRequests, /requestNumber: debouncedRequestNumber/);

  assert.doesNotMatch(
    productRequests,
    /productArticle: debouncedProductArticle/
  );
});

//===================================================================

test('own products statistics reuse the management list response', async () => {
  const source = await read(
    'src/components/products/OwnProductsPageContent/OwnerOwnProductsPageContent.tsx'
  );

  assert.doesNotMatch(source, /getPharmacyOwnProductStatistics/);
  assert.match(source, /setStatistics\(response\.statistics\)/);
});

//===================================================================

test('product lists clamp pagination after mutations and server total changes', async () => {
  const [allProducts, ownProducts] = await Promise.all([
    read(
      'src/components/all-products/AllProductsPageContent/AllProductsPageContent.tsx'
    ),

    read(
      'src/components/products/OwnProductsPageContent/OwnerOwnProductsPageContent.tsx'
    ),
  ]);

  assert.match(allProducts, /clampProductListPage/);
  assert.match(allProducts, /normalizedPage !== currentPage/);
  assert.match(allProducts, /setCurrentPage\(normalizedPage\)/);

  assert.match(
    allProducts,
    /handleFiltersChange[\s\S]{0,220}?setCurrentPage\(1\)/
  );

  assert.match(
    allProducts,
    /handleRowsPerPageChange[\s\S]{0,220}?setCurrentPage\(1\)/
  );

  assert.match(allProducts, /leavesCurrentResultSet/);
  assert.match(allProducts, /setCurrentPage\(nextPage\)/);
  assert.match(ownProducts, /clampProductListPage/);
  assert.match(ownProducts, /normalizedPage !== page/);
  assert.match(ownProducts, /router\.replace\([\s\S]*?page: normalizedPage/);
  assert.match(ownProducts, /nextPage = 1/);
  assert.match(ownProducts, /navigate\(filters, 1, perPage\)/);

  assert.doesNotMatch(
    ownProducts,
    /removeOwnerOwnProduct|RemoveOwnProductConfirmation/
  );

  assert.match(
    ownProducts,
    /const refresh = \(\) => \{\s*setRefreshVersion\(\(value\) => value \+ 1\)/
  );
});

//===================================================================

test('list requests abort stale generations before they can overwrite newer state', async () => {
  const sources = await Promise.all([
    read(
      'src/components/all-products/AllProductsPageContent/AllProductsPageContent.tsx'
    ),

    read(
      'src/components/products/OwnProductsPageContent/OwnerOwnProductsPageContent.tsx'
    ),

    read(
      'src/components/product-requests/ProductRequestsPageContent/ProductRequestsPageContent.tsx'
    ),
  ]);

  for (const source of sources) {
    assert.match(source, /const controller = new AbortController\(\)/);
    assert.match(source, /signal:\s*controller\.signal/);
    assert.match(source, /controller\.signal\.aborted/);

    assert.match(
      source,
      /return \(\) => (?:\{\s*)?controller\.abort\(\)(?:;\s*\})?/
    );
  }
});

//===================================================================

test('product management list failures expose explicit retry generations', async () => {
  const [allProducts, ownProducts, productRequests] = await Promise.all([
    read(
      'src/components/all-products/AllProductsPageContent/AllProductsPageContent.tsx'
    ),

    read(
      'src/components/products/OwnProductsPageContent/OwnerOwnProductsPageContent.tsx'
    ),

    read(
      'src/components/product-requests/ProductRequestsPageContent/ProductRequestsPageContent.tsx'
    ),
  ]);

  assert.match(allProducts, /title="Product statistics could not be loaded"/);
  assert.match(allProducts, /onRetry=\{reloadStatistics\}/);
  assert.match(allProducts, /retryLabel="Try again"/);
  assert.match(allProducts, /setRefreshVersion/);
  assert.match(ownProducts, /retryLabel="Try again"/);
  assert.match(ownProducts, /setRefreshVersion/);
  assert.match(productRequests, /const \[retryVersion, setRetryVersion\]/);
  assert.match(productRequests, /onRetry=\{reloadStatistics\}/);
  assert.match(productRequests, /StatsLoadingSkeleton/);
  assert.match(productRequests, /title="Product requests could not be loaded"/);
});

//===================================================================

test('product listing errors use the shared resource-state component in both live registries', async () => {
  const [allProducts, ownerProducts] = await Promise.all([
    read(
      'src/components/all-products/AllProductsPageContent/AllProductsPageContent.tsx'
    ),

    read(
      'src/components/products/OwnProductsPageContent/OwnerOwnProductsPageContent.tsx'
    ),
  ]);

  for (const source of [allProducts, ownerProducts]) {
    assert.match(
      source,
      /<ProfileResourceState\s+variant="error"\s+title="(?:Own products|Products) are temporarily unavailable"/
    );

    assert.match(source, /description=\{loadError\}/);
    assert.match(source, /sideActionOnDesktop/);
    assert.match(source, /onRetry=/);

    assert.doesNotMatch(
      source,
      /<StatusBanner[\s\S]{0,140}?title="(?:Own products|Products) are temporarily unavailable"/
    );
  }
});

//===================================================================

test('successful additions update rows and the own-products registry reads server-authoritative inventory', async () => {
  const [allProducts, ownProducts] = await Promise.all([
    read(
      'src/components/all-products/AllProductsPageContent/AllProductsPageContent.tsx'
    ),

    read(
      'src/components/products/OwnProductsPageContent/OwnerOwnProductsPageContent.tsx'
    ),
  ]);

  const allProductsMutation = allProducts.match(
    /const handleConfirmAddProduct = async \(\) => \{([\s\S]*?)\n  \};/
  )?.[1];

  assert.ok(allProductsMutation);
  assert.match(allProductsMutation, /response\.product/);
  assert.match(allProductsMutation, /setProducts/);
  assert.match(allProductsMutation, /reloadStatistics\(\)/);
  assert.doesNotMatch(allProductsMutation, /getOwnerCatalogProducts\(/);

  assert.match(
    allProductsMutation,
    /leavesCurrentResultSet[\s\S]*?currentProducts\.filter/
  );

  assert.match(ownProducts, /getOwnerOwnProducts\(queryParams/);
  assert.match(ownProducts, /setProducts\(\[\.\.\.response\.items\]\)/);

  assert.doesNotMatch(
    ownProducts,
    /removeOwnerOwnProduct|applyRemovedOwnProductStatistics|removeProductFromMyPharmacy/
  );

  assert.match(allProducts, /retryLabel="Try again"/);
  assert.match(ownProducts, /retryLabel="Try again"/);
});
