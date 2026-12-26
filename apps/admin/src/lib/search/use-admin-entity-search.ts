'use client';

import { useEffect, useMemo, useState } from 'react';

import { useDebouncedValue } from '@e-pharmacy/hooks/timing';

//===================================================================

export const ADMIN_ENTITY_SEARCH_PAGE_SIZE = 20;

//===================================================================

type Entity = Readonly<{ id: string }>;

//===================================================================

export type AdminEntitySearchSource<T extends Entity> = Readonly<{
  loadPage: (
    query: string,
    signal: AbortSignal,
    page: number
  ) => Promise<readonly T[]>;

  loadSelected: (id: string, signal: AbortSignal) => Promise<readonly T[]>;
}>;

//===================================================================

type SearchKey<T extends Entity> = Readonly<{
  source: AdminEntitySearchSource<T>;
  query: string;
}>;

//===================================================================

type PageRequest<T extends Entity> = Readonly<{
  key: SearchKey<T>;
  page: number;
  attempt: number;
}>;

//===================================================================

type PageResult<T extends Entity> = PageRequest<T> &
  Readonly<{
    items: readonly T[];
    hasMore: boolean;
    failed: boolean;
  }>;

//===================================================================

type SelectionResult<T extends Entity> = Readonly<{
  source: AdminEntitySearchSource<T>;
  value: string;
  item: T | null;
  failed: boolean;
}>;

//===================================================================

/** The caller memoizes the source with all permission/scope dependencies. */
export function useAdminEntitySearch<T extends Entity>({
  source,
  value,
  disabled,
}: Readonly<{
  source: AdminEntitySearchSource<T>;
  value: string;
  disabled: boolean;
}>) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim(), 250);
  const queryReady = query.trim() === debouncedQuery;

  const key = useMemo(
    () => ({ source, query: debouncedQuery }),
    [source, debouncedQuery]
  );

  const [requested, setRequested] = useState<PageRequest<T> | null>(null);
  const page = requested?.key === key ? requested.page : 1;
  const attempt = requested?.key === key ? requested.attempt : 0;
  const [result, setResult] = useState<PageResult<T> | null>(null);
  const current = queryReady && result?.key === key ? result : null;

  const pending =
    !current || current.page !== page || current.attempt !== attempt;

  const suggestionsFailed = Boolean(!pending && current?.failed);
  const [selection, setSelection] = useState<SelectionResult<T> | null>(null);

  const selected =
    selection?.source === source && selection.value === value
      ? selection
      : null;

  const selectedItem = selected?.item ?? null;
  const selectionFailed = Boolean(selected?.failed);

  const selectionMissing = Boolean(
    selected && !selected.failed && !selected.item
  );

  const selectionReady = !value || Boolean(selected);

  useEffect(() => {
    if (disabled || !queryReady) return;

    const controller = new AbortController();

    void source
      .loadPage(debouncedQuery, controller.signal, page)
      .then((items) => {
        if (controller.signal.aborted) return;

        setResult((previous) => {
          const existing =
            page > 1 && previous?.key === key ? previous.items : [];

          const merged = new Map(existing.map((item) => [item.id, item]));

          for (const item of items) merged.set(item.id, item);

          return {
            key,
            page,
            attempt,
            items: [...merged.values()],
            hasMore: items.length === ADMIN_ENTITY_SEARCH_PAGE_SIZE,
            failed: false,
          };
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;

        setResult((previous) => ({
          key,
          page,
          attempt,
          items: page > 1 && previous?.key === key ? previous.items : [],
          hasMore: page > 1 && previous?.key === key ? previous.hasMore : false,
          failed: true,
        }));
      });

    return () => controller.abort();
  }, [attempt, debouncedQuery, disabled, key, page, queryReady, source]);

  useEffect(() => {
    if (disabled || !value || selected) return;

    const controller = new AbortController();

    void source
      .loadSelected(value, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted)
          setSelection({
            source,
            value,
            item: items.find((item) => item.id === value) ?? null,
            failed: false,
          });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setSelection({ source, value, item: null, failed: true });
      });

    return () => controller.abort();
  }, [disabled, selected, source, value]);

  const items = disabled ? [] : (current?.items ?? []);

  const updateQuery = (next: string) => {
    if (disabled || next === query) return;

    setQuery(next);

    if (next.trim() !== query.trim()) setRequested(null);
  };

  const loadMore = () => {
    if (disabled || pending || suggestionsFailed || !current?.hasMore) return;

    setRequested({ key, page: page + 1, attempt: 0 });
  };

  const retry = () => {
    if (disabled) return;
    if (selectionFailed) setSelection(null);
    if (suggestionsFailed) setRequested({ key, page, attempt: attempt + 1 });
  };

  const choose = (id: string): boolean => {
    if (disabled) return false;

    if (!id) {
      setSelection(null);
      return true;
    }

    const item =
      items.find((candidate) => candidate.id === id) ??
      (selectedItem?.id === id ? selectedItem : null);

    if (!item) return false;

    setSelection({ source, value: id, item, failed: false });

    return true;
  };

  return {
    query,
    items,
    selectedItem: disabled ? null : selectedItem,
    selectionFailed: !disabled && selectionFailed,
    selectionMissing: !disabled && selectionMissing,
    suggestionsFailed: !disabled && suggestionsFailed,
    isOptionsLoading: !disabled && ((page === 1 && pending) || !selectionReady),
    isLoadingMore: !disabled && page > 1 && pending,
    hasMoreOptions: !disabled && Boolean(current?.hasMore),
    loadMore,
    retry,
    updateQuery,
    choose,
    failedFirstPage: !disabled && suggestionsFailed && page === 1,
  };
}
