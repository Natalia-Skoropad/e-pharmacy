'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, UsersRound } from 'lucide-react';

import type { AdminClientOption } from '@e-pharmacy/types/admin';
import { useDebouncedValue } from '@e-pharmacy/hooks/timing';
import { isValidObjectId } from '@e-pharmacy/validation/url';

import {
  SearchableSelect,
  type SearchableSelectOption,
} from '@e-pharmacy/ui/forms';

import { formatInitials } from '@e-pharmacy/ui/data-display';
import { TableImagePreview } from '@e-pharmacy/ui/media';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';

import { getAdminProductClientOptions } from '@/lib/api/browser/admin-products.api';
import { getAdminClientOptions } from '@/lib/api/browser/admin-clients.api';

import { getAdminClientDisplayName } from '@/lib/clients/client-display-name';

//===================================================================

type AdminClientSearchProps = Readonly<{
  value: string;
  productId?: string;
  ownerId?: string;
  pharmacyId?: string;
  onChange: (clientId: string) => void;
}>;

type Suggestions = Readonly<{
  query: string;
  items: readonly AdminClientOption[];
  unavailable: boolean;
}>;

//===================================================================

function sanitizeSearch(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80);
}

//===================================================================

function toOption(client: AdminClientOption): SearchableSelectOption<string> {
  return {
    value: client.id,
    label: getAdminClientDisplayName(client),

    leading: (
      <TableImagePreview
        src={client.photoUrl ?? undefined}
        alt={`${client.name} photo`}
        fallback={formatInitials(client.name, 'C')}
        size={30}
      />
    ),

    searchText: [client.id, client.pharmacyName].filter(Boolean).join(' '),
  };
}

//===================================================================

export function AdminClientSearch({
  value,
  productId,
  ownerId,
  pharmacyId,
  onChange,
}: AdminClientSearchProps) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim(), 250);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);

  const [selected, setSelected] = useState<Readonly<{
    id: string;
    client: AdminClientOption | null;
  }> | null>(null);

  const loadOptions = useCallback(
    (
      params: Parameters<typeof getAdminClientOptions>[0],
      options: Parameters<typeof getAdminClientOptions>[1]
    ) =>
      productId
        ? getAdminProductClientOptions(productId, params, options)
        : getAdminClientOptions(params, options),
    [productId]
  );

  useEffect(() => {
    const controller = new AbortController();
    const currentQuery = debouncedQuery;

    void loadOptions(
      {
        ...(ownerId ? { ownerId } : {}),
        ...(pharmacyId ? { pharmacyId } : {}),
        ...(currentQuery ? { search: currentQuery } : {}),

        page: 1,
        perPage: 100,
      },
      { signal: controller.signal }
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setSuggestions({
            query: currentQuery,
            items: result.items,
            unavailable: false,
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSuggestions({
            query: currentQuery,
            items: [],
            unavailable: true,
          });
        }
      });

    return () => controller.abort();
  }, [debouncedQuery, ownerId, pharmacyId, loadOptions]);

  useEffect(() => {
    if (!value || selected?.id === value || !isValidObjectId(value)) return;

    const controller = new AbortController();

    void loadOptions(
      {
        ...(ownerId ? { ownerId } : {}),
        ...(pharmacyId ? { pharmacyId } : {}),

        clientId: value,
        page: 1,
        perPage: 20,
      },

      { signal: controller.signal }
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setSelected({ id: value, client: result.items[0] ?? null });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSelected({ id: value, client: null });
        }
      });

    return () => controller.abort();
  }, [ownerId, pharmacyId, loadOptions, selected?.id, value]);

  const suggestionsReady =
    suggestions?.query === debouncedQuery && debouncedQuery === query.trim();

  const items = useMemo(
    () => (suggestionsReady ? (suggestions?.items ?? []) : []),
    [suggestionsReady, suggestions]
  );

  const options = useMemo<SearchableSelectOption<string>[]>(() => {
    const result = items.map(toOption);

    if (
      !query.trim() &&
      value &&
      !result.some((item) => item.value === value)
    ) {
      result.unshift(
        selected?.id === value && selected.client
          ? toOption(selected.client)
          : { value, label: value }
      );
    }

    if (!query.trim()) result.unshift({ value: '', label: 'All clients' });

    return result;
  }, [items, query, selected, value]);

  return (
    <SearchableSelect
      id="admin-clients-search"
      label="Client search"
      labelAccessory={
        <InfoTooltip
          label="Client search help"
          title="Client search"
          icon={<UsersRound size={20} aria-hidden="true" />}
          items={[
            {
              title: 'Search fields',
              description:
                'Find a client by ID, name, email, phone number, address, or the bound pharmacy name for Walk-in accounts.',
              icon: <Search size={17} aria-hidden="true" />,
            },
          ]}
        />
      }
      value={value}
      options={options}
      placeholder="Name, ID, email, phone, or address"
      emptyMessage={
        suggestionsReady && suggestions?.unavailable
          ? 'Suggestions are temporarily unavailable.'
          : 'No clients found'
      }
      loadingMessage="Loading clients..."
      isActive={Boolean(value)}
      isOptionsLoading={
        !suggestionsReady || Boolean(value && selected?.id !== value)
      }
      selectedFallbackLabel={value}
      filterOptions={false}
      maxLength={80}
      sanitizeQuery={sanitizeSearch}
      onQueryChange={setQuery}
      onChange={(nextValue) => {
        if (!nextValue) {
          setSelected(null);
          onChange('');
          return;
        }

        const client = items.find((item) => item.id === nextValue);

        if (client) setSelected({ id: nextValue, client });

        onChange(nextValue);
      }}
    />
  );
}
