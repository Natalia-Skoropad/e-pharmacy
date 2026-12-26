'use client';

import { useMemo } from 'react';
import { Search, UserCog } from 'lucide-react';

import type { AdminPharmacyOwnerOption } from '@e-pharmacy/types/admin';

import {
  SearchableSelect,
  type SearchableSelectOption,
} from '@e-pharmacy/ui/forms';

import { TableImagePreview } from '@e-pharmacy/ui/media';
import { InfoTooltip } from '@e-pharmacy/ui/overlays';
import { formatInitials } from '@e-pharmacy/ui/data-display';

import { getAdminPharmacyOwnerOptions } from '@/lib/api/browser/admin-pharmacy-owners.api';

import {
  ADMIN_ENTITY_SEARCH_PAGE_SIZE,
  useAdminEntitySearch,
  type AdminEntitySearchSource,
} from '@/lib/search/use-admin-entity-search';

//===================================================================

type OwnerSuggestion = Pick<
  AdminPharmacyOwnerOption,
  'id' | 'name' | 'pictureUrl'
> &
  Partial<Pick<AdminPharmacyOwnerOption, 'email' | 'phone'>>;

//===================================================================

type OwnerOptionsLoader = (
  params: Readonly<{
    ownerId?: string;
    search?: string;
    limit?: number;
    page?: number;
  }>,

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
  const source = useMemo<AdminEntitySearchSource<OwnerSuggestion>>(
    () => ({
      loadPage: async (query, signal, page) =>
        (
          await loadOptions(
            {
              ...(query ? { search: query } : {}),
              page,
              limit: ADMIN_ENTITY_SEARCH_PAGE_SIZE,
            },
            { signal }
          )
        ).items,

      loadSelected: async (id, signal) =>
        (
          await loadOptions(
            loadOptions === getAdminPharmacyOwnerOptions
              ? { ownerId: id, limit: ADMIN_ENTITY_SEARCH_PAGE_SIZE }
              : { search: id, limit: ADMIN_ENTITY_SEARCH_PAGE_SIZE },

            { signal }
          )
        ).items,
    }),
    [loadOptions]
  );

  const search = useAdminEntitySearch({ source, value, disabled });
  const options = search.items.map(toSearchableOption);

  if (!search.query.trim()) {
    if (value && !options.some((option) => option.value === value)) {
      if (search.selectedItem)
        options.unshift(toSearchableOption(search.selectedItem));
      else if (search.selectionFailed || search.selectionMissing)
        options.unshift({
          value,
          label: 'Selected owner unavailable',
          disabled: true,
        });
    }

    options.unshift({ value: '', label: 'All pharmacy owners' });

    if (
      !value &&
      !search.isOptionsLoading &&
      !search.suggestionsFailed &&
      !search.items.length
    )
      options.push({
        value: '__empty__',
        label: 'No pharmacy owners found',
        disabled: true,
      });
  }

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
      emptyMessage="No pharmacy owners found"
      loadingMessage="Loading pharmacy owners..."
      selectedFallbackLabel="Selected owner"
      isActive={Boolean(value)}
      isOptionsLoading={search.isOptionsLoading}
      filterOptions={false}
      disabled={disabled}
      maxLength={120}
      sanitizeQuery={sanitizeSearch}
      hasMoreOptions={search.hasMoreOptions}
      isLoadingMore={search.isLoadingMore}
      loadMoreError={
        search.failedFirstPage
          ? 'Suggestions are temporarily unavailable.'
          : search.suggestionsFailed
            ? 'Could not load more pharmacy owners.'
            : search.selectionFailed
              ? 'Could not load the selected pharmacy owner.'
              : undefined
      }
      loadMoreErrorVariant="notice"
      onRetryOptions={search.retry}
      onLoadMore={search.loadMore}
      onQueryChange={search.updateQuery}
      onChange={(nextValue) => {
        if (search.choose(nextValue)) onChange(nextValue);
      }}
    />
  );
}

export default PharmacyOwnerSearch;
