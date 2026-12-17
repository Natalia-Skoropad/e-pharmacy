import {
  useCallback,
  useMemo,
  type Dispatch,
  type SetStateAction,
} from 'react';

import { Boxes } from 'lucide-react';

import { FiltersButton } from '@e-pharmacy/ui/primitives';
import { CountLabel, DataTable } from '@e-pharmacy/ui/data-display';
import { PaginationView } from '@e-pharmacy/ui/navigation';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  RowsPerPageSelect,
  type RowsPerPageValue,
  type SelectOption,
} from '@e-pharmacy/ui/forms';

import type { OwnedPharmacyOption } from '@e-pharmacy/types/pharmacies';

import type { PharmacyClientPurchasedProduct } from '@/lib/clients/clients';

import {
  getClientPharmacies,
  getPharmacyClientProducts,
} from '@/lib/api/browser/clients.api';

import {
  OwnerProductSearch,
  type ProductSuggestionsLoader,
} from '@/components/all-products/OwnerProductSearch/OwnerProductSearch';

import { OwnedPharmacySearch } from '@/components/pharmacies/OwnedPharmacySearch/OwnedPharmacySearch';

import { PRODUCT_ROWS_PER_PAGE_OPTIONS } from './ClientDetailFilters';
import { buildClientProductColumns } from './ClientDetailTableColumns';

import css from './ClientDetailsPageContent.module.css';

//===================================================================

type ProductsTabProps = Readonly<{
  clientId: string;

  categoryOptions: readonly (SelectOption<string> & {
    icon?: string;
    categoryId?: string;
  })[];

  pharmacyId: string;
  onPharmacyIdChange: (id: string) => void;
  productId: string;
  onProductIdChange: (id: string) => void;
  productFiltersCount: number;
  isProductsFiltersOpen: boolean;
  setIsProductsFiltersOpen: (value: boolean) => void;
  productsRowsPerPage: RowsPerPageValue;
  onRowsPerPageChange: (value: RowsPerPageValue) => void;
  onPageChange: (page: number) => void;
  productsStatus: 'idle' | 'loading' | 'success' | 'error';
  products: readonly PharmacyClientPurchasedProduct[];
  productsTotal: number;
  productsError: string;
  setProductsRetryVersion: Dispatch<SetStateAction<number>>;
  productsPage: number;
  productsTotalPages: number;
}>;

//===================================================================

export function ClientProductsTab({
  clientId,
  categoryOptions,
  pharmacyId,
  onPharmacyIdChange,
  productId,
  onProductIdChange,
  productFiltersCount,
  isProductsFiltersOpen,
  setIsProductsFiltersOpen,
  productsRowsPerPage,
  onRowsPerPageChange,
  onPageChange,
  productsStatus,
  products,
  productsTotal,
  productsError,
  setProductsRetryVersion,
  productsPage,
  productsTotalPages,
}: ProductsTabProps) {
  const loadSearchOptions = useCallback(
    async (
      search: string,
      signal: AbortSignal
    ): Promise<readonly OwnedPharmacyOption[]> => {
      const response = await getClientPharmacies(
        clientId,
        { pharmacySearch: search || undefined, perPage: 20 },
        { signal }
      );

      return response.items.map((item) => ({
        id: item.pharmacyId,
        name: item.pharmacyName,

        ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
        ...(item.email ? { email: item.email } : {}),
        ...(item.phone ? { phone: item.phone } : {}),
        ...(item.location ? { location: item.location } : {}),

        status: item.status,

        ...(item.reviewState ? { reviewState: item.reviewState } : {}),

        membershipRole: 'owner' as const,
      }));
    },
    [clientId]
  );

  const loadPurchasedProducts = useCallback<ProductSuggestionsLoader>(
    async (params, options) => {
      const result = await getPharmacyClientProducts(
        clientId,
        {
          scope: 'owner',
          pharmacyId: pharmacyId || undefined,
          keyword: params.keyword,
          productId: params.productId,
          page: params.page,
          perPage: params.perPage,
        },

        options
      );

      return {
        page: result.page,
        totalPages: result.totalPages,

        items: result.items.map((product) => ({
          id: product.productId,
          article: product.article,
          name: product.name,
          photoUrl: product.photoUrl,
        })),
      };
    },
    [clientId, pharmacyId]
  );

  const columns = useMemo(
    () =>
      buildClientProductColumns(
        new Map<string, string | undefined>(
          categoryOptions.flatMap((item) => {
            const pairs: Array<readonly [string, string | undefined]> = [
              [item.value, item.icon],
            ];

            if (item.categoryId) pairs.push([item.categoryId, item.icon]);

            return pairs;
          })
        )
      ),
    [categoryOptions]
  );

  return (
    <div className={css.sectionStack}>
      <ProfileSectionHeader
        title="Purchased products"
        description="Products in this client's successful orders across your pharmacies."
        icon={<Boxes size={21} aria-hidden="true" />}
      />

      <section className={css.sectionCard}>
        <div className={css.searchGrid}>
          <OwnedPharmacySearch
            id="client-products-pharmacy-search"
            value={pharmacyId}
            loadOptions={loadSearchOptions}
            onChange={onPharmacyIdChange}
          />

          <OwnerProductSearch
            key={`${clientId}:${pharmacyId}`}
            id="client-purchased-products-search"
            value={productId}
            loadProducts={loadPurchasedProducts}
            description="Find a product by ID, article or name. Suggestions load progressively; only this client's purchased products appear in the results."
            onChange={onProductIdChange}
          />

          <div className={css.searchAction}>
            <FiltersButton
              activeCount={productFiltersCount}
              controlsId="client-products-filters-panel"
              isExpanded={isProductsFiltersOpen}
              className={css.filterButton}
              onClick={() => setIsProductsFiltersOpen(true)}
            />
          </div>
        </div>
      </section>

      <section className={css.sectionCard}>
        <div className={css.tableStack}>
          <div className={css.tableToolbar}>
            <div className={css.rowsControl}>
              <RowsPerPageSelect
                id="client-products-rows-per-page"
                value={productsRowsPerPage}
                options={PRODUCT_ROWS_PER_PAGE_OPTIONS}
                onChange={onRowsPerPageChange}
              />
            </div>

            {productsStatus !== 'error' ? (
              <CountLabel
                className={css.countLabel}
                shown={productsStatus === 'success' ? products.length : 0}
                total={productsStatus === 'success' ? productsTotal : 0}
                label="products"
                fullWidthOnMobile
              />
            ) : null}
          </div>

          {productsStatus === 'error' ? (
            <ProfileResourceState
              variant="error"
              title="Purchased products could not be loaded"
              description={productsError}
              retryLabel="Try again"
              sideActionOnDesktop
              onRetry={() => setProductsRetryVersion((version) => version + 1)}
            />
          ) : (
            <DataTable
              columns={columns}
              items={products}
              getItemKey={(item) => item.id}
              isLoading={
                productsStatus === 'idle' || productsStatus === 'loading'
              }
              minWidth={980}
              labels={{
                loading: 'Loading purchased products...',
                empty: 'No successful-order products match the filters.',
              }}
            />
          )}

          {productsStatus === 'success' ? (
            <PaginationView
              currentPage={productsPage}
              totalPages={productsTotalPages}
              onPageChange={onPageChange}
            />
          ) : null}
        </div>
      </section>
    </div>
  );
}
