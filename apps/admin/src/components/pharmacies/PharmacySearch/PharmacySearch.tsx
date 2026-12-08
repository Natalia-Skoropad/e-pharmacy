'use client';

import { useEffect, useMemo, useState } from 'react';
import { Building2, Search } from 'lucide-react';

import { useDebouncedValue } from '@e-pharmacy/hooks/timing';
import type { AdminPharmacyOption } from '@e-pharmacy/types/admin';
import { formatInitials } from '@e-pharmacy/ui/data-display';

import {
  SearchableSelect,
  type SearchableSelectOption,
} from '@e-pharmacy/ui/forms';

import { TableImagePreview } from '@e-pharmacy/ui/media';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';
import { formatPharmacyLocation } from '@e-pharmacy/utils';

import { getAdminPharmacyOptions } from '@/lib/api/browser/admin-pharmacy-registry.api';

//===================================================================

type PharmacySearchProps = Readonly<{
  value: string;
  ownerId?: string;
  label?: string;
  statisticsScope?: boolean;
  disabled?: boolean;
  onChange: (pharmacyId: string) => void;

  loadOptions?: (
    query: string,
    signal: AbortSignal,
    page?: number
  ) => Promise<readonly AdminPharmacyOption[]>;

  id?: string;
}>;

//===================================================================

function sanitizeSearch(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
}

//===================================================================

function toOption(
  pharmacy: AdminPharmacyOption
): SearchableSelectOption<string> {
  const name = pharmacy.name?.trim() || `Pharmacy #${pharmacy.id}`;

  return {
    value: pharmacy.id,
    label: name,

    leading: (
      <TableImagePreview
        src={pharmacy.imageUrl}
        alt={`${name} photo`}
        fallback={formatInitials(name, 'P')}
        size={30}
      />
    ),

    searchText: [
      pharmacy.id,
      pharmacy.email,
      pharmacy.phone,
      formatPharmacyLocation(pharmacy.location),
    ]
      .filter(Boolean)
      .join(' '),
  };
}

//===================================================================

export function PharmacySearch({
  value,
  ownerId,
  label = 'Pharmacy search',
  statisticsScope = false,
  disabled = false,
  onChange,
  loadOptions,
  id = 'pharmacy-registry-search',
}: PharmacySearchProps) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim(), 250);
  const [page, setPage] = useState(1);
  const [reloadPage, setReloadPage] = useState(0);
  const [loadingPage, setLoadingPage] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const [suggestions, setSuggestions] = useState<Readonly<{
    query: string;
    items: readonly AdminPharmacyOption[];
    unavailable: boolean;
    hasMore: boolean;
  }> | null>(null);

  const [selected, setSelected] = useState<Readonly<{
    value: string;
    pharmacy: AdminPharmacyOption | null;
  }> | null>(null);

  useEffect(() => {
    if (disabled) return;

    const controller = new AbortController();
    const requestQuery = debouncedQuery;

    void (
      loadOptions
        ? loadOptions(requestQuery, controller.signal, page).then((items) => ({
            items,
          }))
        : getAdminPharmacyOptions(
            {
              ...(requestQuery ? { search: requestQuery } : {}),
              ...(ownerId ? { ownerId } : {}),

              limit: 20,
              page,
            },
            { signal: controller.signal }
          )
    )
      .then((result) => {
        if (!controller.signal.aborted)
          setSuggestions((previous) => ({
            query: requestQuery,

            items:
              page > 1 && previous?.query === requestQuery
                ? [
                    ...previous.items,

                    ...result.items.filter(
                      (item) =>
                        !previous.items.some(
                          (existing) => existing.id === item.id
                        )
                    ),
                  ]
                : result.items,

            unavailable: false,
            hasMore: result.items.length === 20,
          }));
      })

      .catch(() => {
        if (!controller.signal.aborted) {
          if (page > 1) setLoadMoreError('Could not load more pharmacies.');
          else
            setSuggestions({
              query: requestQuery,
              items: [],
              unavailable: true,
              hasMore: false,
            });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingPage(false);
      });

    return () => controller.abort();
  }, [debouncedQuery, disabled, loadOptions, ownerId, page, reloadPage]);

  // A deep link can select a pharmacy outside the first 20 suggestions.
  useEffect(() => {
    if (disabled || !value || selected?.value === value) return;

    const controller = new AbortController();

    void (
      loadOptions
        ? loadOptions(value, controller.signal).then((items) => ({ items }))
        : getAdminPharmacyOptions(
            { search: value, limit: 20, ...(ownerId ? { ownerId } : {}) },
            { signal: controller.signal }
          )
    )
      .then((result) => {
        if (!controller.signal.aborted)
          setSelected({
            value,
            pharmacy: result.items.find((item) => item.id === value) ?? null,
          });
      })

      .catch(() => {
        if (!controller.signal.aborted) setSelected({ value, pharmacy: null });
      });

    return () => controller.abort();
  }, [disabled, loadOptions, ownerId, selected?.value, value]);

  const currentSuggestions = suggestions?.query === debouncedQuery;

  const items = useMemo(
    () => (currentSuggestions ? (suggestions?.items ?? []) : []),
    [currentSuggestions, suggestions]
  );

  const options = useMemo<Array<SearchableSelectOption<string>>>(() => {
    const result = items.map(toOption);

    if (
      !query.trim() &&
      value &&
      !result.some((item) => item.value === value)
    ) {
      result.unshift(
        selected?.value === value && selected.pharmacy
          ? toOption(selected.pharmacy)
          : { value, label: value }
      );
    }

    if (!query.trim()) result.unshift({ value: '', label: 'All pharmacies' });

    return result;
  }, [items, query, selected, value]);

  return (
    <SearchableSelect
      id={id}
      label={label}
      labelAccessory={
        <InfoTooltip
          label={`${label} help`}
          title={label}
          icon={<Building2 size={20} aria-hidden="true" />}
          escapeOverflow
          preferTopLayer
          scrollable
          items={[
            {
              title: 'Search fields',
              description:
                'Find a pharmacy by ID, name, email, phone, street address, settlement, or region.',
              icon: <Search size={17} aria-hidden="true" />,
            },

            ...(statisticsScope
              ? [
                  {
                    title: 'Statistics scope',
                    description:
                      'All pharmacies combines successful sales across this owner’s pharmacies. Select one pharmacy to review its sales only.',
                    icon: <Building2 size={17} aria-hidden="true" />,
                  },
                ]
              : []),
          ]}
        />
      }
      value={value}
      options={options}
      placeholder="Name, ID, email, phone, or address"
      emptyMessage={
        currentSuggestions && suggestions?.unavailable
          ? 'Suggestions are temporarily unavailable.'
          : 'No pharmacies found'
      }
      loadingMessage="Loading pharmacies..."
      isActive={Boolean(value)}
      isOptionsLoading={
        !disabled &&
        (!currentSuggestions || Boolean(value && selected?.value !== value))
      }
      filterOptions={false}
      disabled={disabled}
      maxLength={120}
      sanitizeQuery={sanitizeSearch}
      hasMoreOptions={Boolean(currentSuggestions && suggestions?.hasMore)}
      isLoadingMore={page > 1 && loadingPage}
      loadMoreError={loadMoreError ?? undefined}
      loadMoreErrorVariant="notice"
      onLoadMore={() => {
        if (loadingPage) return;

        setLoadingPage(true);
        setLoadMoreError(null);

        if (loadMoreError) setReloadPage((count) => count + 1);
        else setPage((current) => current + 1);
      }}
      onQueryChange={(next) => {
        setQuery(next);
        setPage(1);
        setLoadingPage(false);
        setLoadMoreError(null);
      }}
      onChange={(nextValue) => {
        if (!nextValue) {
          setSelected(null);
          onChange('');
          return;
        }

        const pharmacy = items.find((item) => item.id === nextValue);

        if (pharmacy) setSelected({ value: nextValue, pharmacy });

        onChange(nextValue);
      }}
    />
  );
}

export default PharmacySearch;
