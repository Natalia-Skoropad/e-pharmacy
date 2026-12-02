# Client catalog architecture

This directory owns application-local presentation foundations shared by the
public product and pharmacy catalogs. It does not own product or pharmacy
domain rules and is intentionally not exported from `packages/ui`.

## Component ownership

| Component | Input | State owner | Consumers | Role |
| --- | --- | --- | --- | --- |
| `CatalogEntityCard` | presentation slots | none | product and pharmacy cards | card surface, media, title, summary and footer |
| `CatalogGrid` | card elements | page composition | both catalog lists | semantic `role="list"` / `role="listitem"` grid |
| `CatalogPageShell` | page slots | server page | both catalog pages | breadcrumbs, heading, filters, results, pagination and SEO composition |
| `CatalogResourceState` | resolved resource state | server data mapper | both catalog pages | exclusive success, empty or unavailable rendering |
| `CatalogFiltersShell` | filter controls and status | domain filter form | both filter forms | named responsive region and pending-navigation presentation |
| `ProductCard` | `ProductCardSummary` | `FavoritesProvider` | catalog, home, profile and cart discovery | product-specific card composition |
| `PharmacyCard` | `PharmacyCardSummary` | `FavoritesProvider` | catalog, home and profile | pharmacy-specific card composition |
| Product details | `ProductDetails` | server wrapper, providers and local panel hooks | product detail route | full offers, cart, reviews and product panels |
| Pharmacy details | `PublicPharmacy` | server wrapper and bank-details hook | pharmacy detail route | contacts, payment details, about and reviews |

## DTO policy

- Public catalog, home previews, favorites and continue-shopping use compact
  `ProductCardSummary` or `PharmacyCardSummary` items.
- Product offers are present only in explicit full product-detail or
  pharmacy-management responses.
- Bank details never appear in pharmacy card responses.
- Summary payload budgets are enforced by
  `check:client-catalog-performance`.

## Lifecycle policy

- Catalog URL filters are server-owned committed state.
- SearchableSelect commits a selected ID through the canonical URL. Remote
  product and pharmacy options are scoped by other filters and paged at 50.
- Remote search debounces input, cancels stale first and next pages and uses
  request generations to reject late results. A query change releases the
  pagination lock; cleanup must not release a newer request’s lock.
- `useCatalogNavigation` owns transition and `aria-busy` state.
- Cards never fetch favorite collections; `FavoritesProvider` is the single
  identity-scoped owner.
- `CartProvider` owns cart bootstrap and serialized mutations.
- The product detail coordinator does not repeat SSR reads. The offers panel
  refreshes live availability; a scoped ProductCard may read details only
  after a server-rejected stock mutation, not on mount.
- Pharmacy bank details use an abortable, retryable resource state.

## Public API policy

The stable feature barrels expose only:

```text
product-catalog: ProductCard, ProductCatalogPageContent
pharmacies:      PharmacyCard, PharmaciesPageContent
```

Lists, filters, detail client components, panels and hooks are internal leaf
imports. Nested one-line barrels and local shared-package re-export wrappers
are forbidden.

## Tabs and routing decisions

Detail tabs use canonical URL paths and complete tab/tabpanel ARIA relationships.
Back, Forward and reload preserve the selected tab.

Remote paginated selectors are now used for the public catalogs. Selected
values remain visible even when they are outside the current result page;
pharmacy option pages have a bounded, expiring cache.

## Verification

The catalog-specific deployment checks are:

```bash
pnpm check:client-catalog-components
pnpm check:client-catalog-contracts
pnpm check:client-catalog-performance
pnpm check:client-catalog-a11y
pnpm check:client-catalog-styles
pnpm check:client-detail-components
```

They run in `check:source:client`, used by both `check:client` and
`check:before-deploy`.
