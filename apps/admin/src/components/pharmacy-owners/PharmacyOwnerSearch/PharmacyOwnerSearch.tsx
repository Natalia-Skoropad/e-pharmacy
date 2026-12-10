'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search, UserCog } from 'lucide-react';

import { useDebouncedValue } from '@e-pharmacy/hooks/timing';
import type { AdminPharmacyOwnerOption } from '@e-pharmacy/types/admin';

import {
  SearchableSelect,
  type SearchableSelectOption,
} from '@e-pharmacy/ui/forms';

import { TableImagePreview } from '@e-pharmacy/ui/media';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';
import { formatInitials } from '@e-pharmacy/ui/data-display';

import { getAdminPharmacyOwnerOptions } from '@/lib/api/browser/admin-pharmacy-owners.api';

//===================================================================

type OwnerSuggestion = Pick<
  AdminPharmacyOwnerOption,
  'id' | 'name' | 'pictureUrl'
> &
  Partial<Pick<AdminPharmacyOwnerOption, 'email' | 'phone'>>;

//===================================================================

type OwnerOptionsLoader = (
  params: Readonly<{ search?: string; limit?: number; page?: number }>,
  options?: Readonly<{ signal?: AbortSignal }>
) => Promise<Readonly<{ items: readonly OwnerSuggestion[] }>>;

//===================================================================

type PharmacyOwnerSearchProps = Readonly<{
  value: string;
  disabled?: boolean;
  requireOwnerForPharmacy?: boolean;
  requireOwnerForProductRequest?: boolean;
  onChange: (ownerId: string) => void;
  loadOptions?: OwnerOptionsLoader;
}>;

//===================================================================

function sanitizeSearch(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
}

//===================================================================

function toSearchableOption(
  owner: OwnerSuggestion
): SearchableSelectOption<string> {
  return {
    value: owner.id,
    label: owner.name,

    leading: (
      <TableImagePreview
        src={owner.pictureUrl}
        alt={`${owner.name} photo`}
        fallback={formatInitials(owner.name, 'O')}
        size={30}
      />
    ),

    searchText: [owner.id, owner.email, owner.phone].join(' '),
  };
}

//===================================================================

export function PharmacyOwnerSearch({
  value,
  disabled = false,
  requireOwnerForPharmacy = false,
  requireOwnerForProductRequest = false,
  onChange,
  loadOptions = getAdminPharmacyOwnerOptions,
}: PharmacyOwnerSearchProps) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim(), 250);
  const [page, setPage] = useState(1);
  const [reloadPage, setReloadPage] = useState(0);
  const [loadingPage, setLoadingPage] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const [selectedOwnerResult, setSelectedOwnerResult] = useState<Readonly<{
    value: string;
    owner: OwnerSuggestion | null;
  }> | null>(null);

  const [suggestionsResult, setSuggestionsResult] = useState<Readonly<{
    query: string;
    items: readonly OwnerSuggestion[];
    unavailable: boolean;
    hasMore: boolean;
  }> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const requestQuery = debouncedQuery;

    void loadOptions(
      {
        ...(requestQuery ? { search: requestQuery } : {}),
        limit: 20,
        page,
      },
      { signal: controller.signal }
    )
      .then((response) => {
        if (controller.signal.aborted) return;

        setSuggestionsResult((previous) => ({
          query: requestQuery,

          items:
            page > 1 && previous?.query === requestQuery
              ? [
                  ...previous.items,
                  ...response.items.filter(
                    (item) =>
                      !previous.items.some(
                        (existing) => existing.id === item.id
                      )
                  ),
                ]
              : response.items,

          unavailable: false,
          hasMore: response.items.length === 20,
        }));
      })

      .catch(() => {
        if (controller.signal.aborted) return;

        if (page > 1) setLoadMoreError('Could not load more pharmacy owners.');
        else
          setSuggestionsResult({
            query: requestQuery,
            items: [],
            unavailable: true,
            hasMore: false,
          });
      })

      .finally(() => {
        if (!controller.signal.aborted) setLoadingPage(false);
      });

    return () => controller.abort();
  }, [debouncedQuery, loadOptions, page, reloadPage]);

  useEffect(() => {
    if (!value || selectedOwnerResult?.value === value) return;

    const controller = new AbortController();

    void loadOptions({ search: value, limit: 8 }, { signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;

        setSelectedOwnerResult({
          value,
          owner: response.items.find((owner) => owner.id === value) ?? null,
        });
      })

      .catch(() => {
        if (!controller.signal.aborted) {
          setSelectedOwnerResult({ value, owner: null });
        }
      });

    return () => controller.abort();
  }, [selectedOwnerResult?.value, value, loadOptions]);

  const selectedOwner =
    selectedOwnerResult?.value === value ? selectedOwnerResult.owner : null;

  const hasCurrentSuggestions =
    suggestionsResult?.query === debouncedQuery &&
    debouncedQuery === query.trim();

  const owners = useMemo(
    () => (hasCurrentSuggestions ? (suggestionsResult?.items ?? []) : []),
    [hasCurrentSuggestions, suggestionsResult]
  );

  const isOptionsLoading =
    !hasCurrentSuggestions ||
    Boolean(value && selectedOwnerResult?.value !== value);

  const suggestionsUnavailable = Boolean(
    hasCurrentSuggestions && suggestionsResult.unavailable
  );

  const options = useMemo<Array<SearchableSelectOption<string>>>(() => {
    const ownerOptions = owners.map(toSearchableOption);

    if (
      !query.trim() &&
      selectedOwner &&
      value === selectedOwner.id &&
      !ownerOptions.some((option) => option.value === selectedOwner.id)
    ) {
      ownerOptions.unshift(toSearchableOption(selectedOwner));
    } else if (
      !query.trim() &&
      value &&
      selectedOwnerResult?.value === value &&
      !ownerOptions.some((option) => option.value === value)
    ) {
      ownerOptions.unshift({ value, label: value });
    }

    if (!query.trim()) {
      ownerOptions.unshift({ value: '', label: 'All pharmacy owners' });

      if (
        hasCurrentSuggestions &&
        !suggestionsUnavailable &&
        owners.length === 0
      ) {
        ownerOptions.push({
          value: '__empty__',
          label: 'No pharmacy owners found',
          disabled: true,
        });
      }
    }

    return ownerOptions;
  }, [
    owners,
    query,
    selectedOwner,
    selectedOwnerResult?.value,
    value,
    hasCurrentSuggestions,
    suggestionsUnavailable,
  ]);

  return (
    <SearchableSelect
      id="pharmacy-owner-search"
      label="Pharmacy owner search"
      labelAccessory={
        <InfoTooltip
          label="Pharmacy owner search help"
          title="Pharmacy owner search"
          icon={<UserCog size={20} aria-hidden="true" />}
          items={[
            {
              title: 'Search fields',
              description:
                'Find a pharmacy owner by their full name, account ID, email address, or phone number.',
              icon: <Search size={17} aria-hidden="true" />,
            },

            ...(requireOwnerForPharmacy
              ? [
                  {
                    title: 'Select an owner first',
                    description:
                      'Pharmacy search is disabled until you select a pharmacy owner. Only pharmacies belonging to that owner can be selected. Clearing or changing the owner resets the pharmacy filter.',
                    icon: <UserCog size={17} aria-hidden="true" />,
                  },
                ]
              : []),

            ...(requireOwnerForProductRequest
              ? [
                  {
                    title: 'Select an owner first',
                    description:
                      'Product request search is disabled until you select a pharmacy owner. Only requests belonging to that owner can be selected. Clearing or changing the owner resets the request filter.',
                    icon: <UserCog size={17} aria-hidden="true" />,
                  },
                ]
              : []),
          ]}
        />
      }
      value={value}
      options={options}
      placeholder="Name, ID, email, or phone"
      emptyMessage={
        suggestionsUnavailable
          ? 'Suggestions are temporarily unavailable.'
          : 'No pharmacy owners found'
      }
      loadingMessage="Loading pharmacy owners..."
      isActive={Boolean(value)}
      isOptionsLoading={isOptionsLoading}
      filterOptions={false}
      disabled={disabled}
      maxLength={120}
      sanitizeQuery={sanitizeSearch}
      hasMoreOptions={Boolean(
        hasCurrentSuggestions && suggestionsResult?.hasMore
      )}
      isLoadingMore={page > 1 && loadingPage}
      loadMoreError={
        suggestionsUnavailable
          ? 'Suggestions are temporarily unavailable.'
          : (loadMoreError ?? undefined)
      }
      loadMoreErrorVariant="notice"
      onLoadMore={() => {
        if (loadingPage) return;

        if (suggestionsUnavailable) {
          setSuggestionsResult(null);
          setPage(1);
          setReloadPage((count) => count + 1);
          return;
        }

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
          setSelectedOwnerResult(null);
          onChange('');
          return;
        }

        const owner = owners.find((item) => item.id === nextValue);

        if (owner) {
          setSelectedOwnerResult({ value: owner.id, owner });
        }

        onChange(nextValue);
      }}
    />
  );
}

export default PharmacyOwnerSearch;
