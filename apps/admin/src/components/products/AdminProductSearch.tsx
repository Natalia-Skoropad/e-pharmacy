'use client';

import { useEffect, useMemo, useState } from 'react';
import { PackageSearch, Search } from 'lucide-react';

import { useDebouncedValue } from '@e-pharmacy/hooks/timing';

import {
  SearchableSelect,
  type SearchableSelectOption,
} from '@e-pharmacy/ui/forms';

import { TableImagePreview } from '@e-pharmacy/ui/media';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';

import type {
  AdminProductOption,
  AdminProductQuery,
} from '@e-pharmacy/types/products';

import { getAdminProductThumbnail } from '@/lib/products/admin-product-image';
import { getAdminProductOptions } from '@/lib/api/browser/admin-products.api';

//===================================================================

const PAGE_SIZE = 50;

//===================================================================

const sanitizeQuery = (value: string) =>
  value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);

//===================================================================

function toOption(request: AdminProductOption): SearchableSelectOption<string> {
  return {
    value: request.id,
    label: request.name,
    searchText: `${request.article ?? ''} ${request.status} ${request.id}`,

    leading: (
      <TableImagePreview
        src={getAdminProductThumbnail(request)}
        alt={`${request.name} photo`}
        fallback={request.name.charAt(0)}
        size={30}
      />
    ),
  };
}

//===================================================================

type Result = Readonly<{
  query: string;
  page: number;
  items: readonly AdminProductOption[];
  hasMore: boolean;
  unavailable: boolean;
}>;

//===================================================================

// Parent keys this component by scope; a change of pharmacy or other filters cancels the old generation.
export function AdminProductSearch({
  value,
  relatedFilters,
  fixedScope,
  onMissingSelection,
  onChange,
}: Readonly<{
  value: string;
  relatedFilters: AdminProductQuery;
  fixedScope?: Pick<AdminProductQuery, 'ownerId' | 'pharmacyId'>;
  onMissingSelection?: (id: string) => void;
  onChange: (id: string) => void;
}>) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim(), 250);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  const [pageError, setPageError] = useState<{
    query: string;
    page: number;
  } | null>(null);

  const [selected, setSelected] = useState<{
    id: string;
    row: AdminProductOption | null;
    failed: boolean;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    if (debouncedQuery !== query.trim()) return () => controller.abort();

    void getAdminProductOptions(
      {
        ...relatedFilters,
        search: debouncedQuery || undefined,
        page,
        perPage: PAGE_SIZE,
      },
      { signal: controller.signal }
    )
      .then((response) => {
        if (controller.signal.aborted) return;

        setResult((previous) => ({
          query: debouncedQuery,
          page,
          hasMore: response.page < response.totalPages,
          unavailable: false,

          items:
            page > 1 && previous?.query === debouncedQuery
              ? [
                  ...previous.items,
                  ...response.items.filter(
                    (item) => !previous.items.some((old) => old.id === item.id)
                  ),
                ]
              : response.items,
        }));

        setPageError(null);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        if (page > 1) setPageError({ query: debouncedQuery, page });
        else
          setResult({
            query: debouncedQuery,
            page,
            items: [],
            hasMore: false,
            unavailable: true,
          });
      });

    return () => controller.abort();
  }, [debouncedQuery, query, page, relatedFilters, retry]);

  useEffect(() => {
    if (!value || selected?.id === value) return;

    const controller = new AbortController();

    void getAdminProductOptions(
      {
        ...fixedScope,
        productId: value,
        page: 1,
        perPage: 1,
      },
      { signal: controller.signal }
    )
      .then((response) => {
        if (!controller.signal.aborted)
          setSelected({
            id: value,
            row: response.items.find((item) => item.id === value) ?? null,
            failed: false,
          });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setSelected({ id: value, row: null, failed: true });
      });

    return () => controller.abort();
  }, [value, selected?.id, fixedScope]);

  // Only an authoritative empty result can invalidate a restored selection.
  // A failed request retains the selected ID and exposes Retry instead.
  useEffect(() => {
    if (value && selected?.id === value && !selected.failed && !selected.row)
      onMissingSelection?.(value);
  }, [value, selected, onMissingSelection]);

  const selectionFailed = Boolean(
    selected && selected.id === value && selected.failed
  );

  const current =
    result?.query === debouncedQuery && debouncedQuery === query.trim();

  const items = useMemo(
    () => (current ? (result?.items ?? []) : []),
    [current, result]
  );

  const selectedRow = selected?.id === value ? selected.row : null;

  const failedPage =
    pageError?.query === debouncedQuery && pageError.page === page;

  const initialError = Boolean(current && result?.unavailable);

  const loadingMore =
    page > 1 && current && result?.page !== page && !failedPage;

  const options = useMemo(() => {
    const next = items.map(toOption);

    if (!query.trim()) {
      if (value && !next.some((option) => option.value === value))
        next.unshift(
          selectedRow ? toOption(selectedRow) : { value, label: value }
        );

      next.unshift({ value: '', label: 'All products' });

      if (current && !result?.unavailable && items.length === 0)
        next.push({
          value: '__empty__',
          label: 'No products found',
          disabled: true,
        });
    }

    return next;
  }, [items, query, value, selectedRow, current, result?.unavailable]);

  return (
    <SearchableSelect
      id="admin-products-product-search"
      label="Product search"
      labelAccessory={
        <InfoTooltip
          label="Product search help"
          title="Product search"
          icon={<PackageSearch size={20} aria-hidden="true" />}
          items={[
            {
              title: 'Search fields',
              description: 'Find a product by name, article or product ID.',
              icon: <Search size={17} aria-hidden="true" />,
            },
          ]}
        />
      }
      value={value}
      options={options}
      placeholder="Product name, article, or ID"
      selectedFallbackLabel={selectedRow?.name ?? value}
      emptyMessage={
        current && result?.unavailable
          ? 'Suggestions are temporarily unavailable.'
          : 'No products found'
      }
      loadingMessage="Loading products..."
      isActive={Boolean(value)}
      isOptionsLoading={!current || Boolean(value && selected?.id !== value)}
      filterOptions={false}
      maxLength={120}
      sanitizeQuery={sanitizeQuery}
      hasMoreOptions={Boolean(current && result?.hasMore)}
      isLoadingMore={loadingMore}
      loadMoreError={
        initialError
          ? 'Suggestions are temporarily unavailable.'
          : failedPage
            ? 'Could not load more products.'
            : selectionFailed
              ? 'Could not load the selected product.'
              : undefined
      }
      loadMoreErrorVariant="notice"
      onRetryOptions={() => {
        if (selectionFailed) setSelected(null);

        if (initialError || failedPage) {
          if (initialError) setResult(null);

          setPageError(null);
          setRetry((v) => v + 1);
        }
      }}
      onLoadMore={() => {
        if (!current || loadingMore || failedPage || !result?.hasMore) return;
        setPage((v) => v + 1);
      }}
      onQueryChange={(next) => {
        setQuery(next);
        setPage(1);
        setPageError(null);
      }}
      onChange={(id) => {
        const found = items.find((item) => item.id === id);

        setSelected(found ? { id, row: found, failed: false } : null);
        onChange(id);
      }}
    />
  );
}
