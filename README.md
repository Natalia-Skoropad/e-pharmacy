# E-PHARMACY

E-PHARMACY is a full-stack e-commerce project for an online pharmacy. The project is organized as a monorepo with a client storefront, a pharmacy cabinet, a shared backend API, shared workspace packages, and an admin cabinet.

## Live Demo

- **Client:** https://e-pharmacy-client-ten.vercel.app
- **API:** https://e-pharmacy-api-pbaz.onrender.com

## Current Status

Implemented:

- `apps/client` — client storefront
- `apps/pharmacy` — pharmacy cabinet
- `apps/api` — shared Express/MongoDB API
- `apps/admin` — admin cabinet with authentication, permission-gated navigation, owner and pharmacy registries, product requests, settings and activity history
- `packages/*` — shared types, utilities, validation, config, auth, API helpers, hooks, and UI contracts

Admin and Pharmacy employee management and the remaining Admin business modules are subsequent stages; existing navigation does not imply that every module is implemented.

## Main Features

### Client storefront

- Home page and public information pages
- Pharmacies catalog with search, filters, sorting, pagination, details, reviews, and favorites
- Product catalog with search, filters, sorting, pagination, product details, reviews, and favorites
- Cart grouped by pharmacy order
- Checkout with pickup/postal delivery details and client comment
- Client profile, password update, order history, and order details
- Password recovery through email reset flow
- Loading, empty, error, success, not-found, and protected-route states

### Backend API

- Auth with BFF-owned browser httpOnly cookies and backend-validated Session/User state
- User profile and password management
- Products, pharmacies, reviews, favorites, cart, and orders
- MongoDB/Mongoose data models
- Zod validation
- Centralized error handling
- Rate limiting, Helmet, CORS, and Origin/Referer validation for cookie-based mutations
- Role, permission and owner/pharmacy-scope middleware for private resources

### SEO and routing

- Dynamic metadata for public pages
- Canonical URLs for catalog and detail pages
- Root-level product and pharmacy detail URLs
- Dynamic sitemap and robots rules
- Noindex rules for private, auth, service, search, sorting, pagination, and temporary catalog states
- Breadcrumbs generated from route data

## Screenshots

| Home                                                    | Product catalog                                                     | Product details                                                       |
| ------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Home page](./apps/client/public/readme/home-page.jpg) | ![Product catalog](./apps/client/public/readme/product-catalog.jpg) | ![Product details page](./apps/client/public/readme/product-page.jpg) |

| Pharmacy catalog                                                      | Cart                                                    | Order confirmation                                                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| ![Pharmacy catalog](./apps/client/public/readme/pharmacy-catalog.jpg) | ![Cart page](./apps/client/public/readme/cart-page.jpg) | ![Order confirmation page](./apps/client/public/readme/order-confirmation-page.jpg) |

## Tech Stack

### Frontend

- Next.js 16
- React 19
- TypeScript
- CSS Modules
- Lucide React
- clsx

### Backend

- Node.js
- Express
- TypeScript
- MongoDB
- Mongoose
- Zod
- Nodemailer
- Handlebars

### Tooling

- pnpm workspaces
- Turborepo
- ESLint
- Prettier

## Project Structure

```txt
apps/
  client/    # client storefront
  pharmacy/  # pharmacy cabinet
  api/       # shared backend API
  admin/     # admin cabinet

packages/
  api-client/
  auth/
  hooks/
  next-api/
  config/
  types/
  ui/
  utils/
  validation/
```

## Shared Packages

Current shared packages are intentionally small and are used where reuse already makes sense.

- `@e-pharmacy/api-client` — HTTP contracts and normalization of external API responses, including strict pagination parsing
- `@e-pharmacy/config` — explicit shared runtime contracts, safe cookie names, business limits, and typed domain presentation maps
- `@e-pharmacy/types` — shared TypeScript domain and API contract types
- `@e-pharmacy/ui` — shared React 19/Next.js 16 UI system with explicit primitives, forms, navigation, overlays, layout, cabinet, media, feedback, status-page, and statistics entrypoints
- `@e-pharmacy/utils` — pure environment-independent utilities for money, dates, numbers, strings, collections, and type guards
- `@e-pharmacy/validation` — frontend validation contracts, canonical domain parsers, normalizers, limits, and patterns

Dependency rules:

- `packages/utils` must not depend on React, Next.js, browser globals, API transport, or application code.
- API response parsing belongs to `packages/api-client`; application routes and navigation stay inside their owning app.
- Cross-application links use environment-owned origins rather than shared pathname constants.
- Canonical working-hours parsing belongs to `packages/validation/pharmacy`.
- Typed domain presentation maps belong to the explicit `@e-pharmacy/config/presentation` entrypoint; `packages/types` contains data contracts and domain types only.
- Calendar dates (`YYYY-MM-DD`) and API instants are separate contracts: instants must include `Z` or an explicit offset, while date-only values use the calendar-date formatter.
- Data/API layers must not import UI types; reusable data contracts live in `packages/types`.
- Backend-only helpers remain inside `apps/api` and must not import workspace packages.

## Environment Variables

Use app-level examples as the source of truth:

```txt
apps/client/.env.example
apps/pharmacy/.env.example
apps/admin/.env.example
apps/api/.env.example
```

Main local values:

```env
# apps/client
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_PHARMACY_APP_URL=http://localhost:3002
NEXT_PUBLIC_ADMIN_APP_URL=http://localhost:3001
API_BASE_URL=http://localhost:4000
# Optional only for local `pnpm dev`: dev scripts auto-provision one shared secret.
BFF_PROXY_SECRET=

# apps/api
NODE_ENV=development
PORT=4000
MONGODB_URI=mongodb+srv://...
JWT_SECRET=...
CLIENT_APP_URL=http://localhost:3000
PHARMACY_APP_URL=http://localhost:3002
ADMIN_APP_URL=http://localhost:3001
TRUSTED_APP_ORIGINS=
AUTH_COOKIE_SAME_SITE=lax
```

## Run Locally

Install dependencies:

```bash
git clone https://github.com/Natalia-Skoropad/e-pharmacy
cd e-pharmacy
pnpm install
```

Create env files:

```txt
apps/client/.env.local
apps/pharmacy/.env.local
apps/admin/.env.local
apps/api/.env
```

Run the API:

```bash
pnpm dev:api
```

Run the client:

```bash
pnpm dev:client
```

Run the pharmacy cabinet:

```bash
pnpm dev:pharmacy
```

Run the admin cabinet:

```bash
pnpm dev:admin
```

Admin: http://localhost:3001. Private cabinet routes require an authenticated, authorized administrator.

Seed the database when needed:

```bash
pnpm seed:api
```

## Quality Checks

```bash
pnpm lint
pnpm type-check
pnpm test
pnpm build
pnpm check:before-deploy
```


`check:before-deploy` runs the following 12 gates in order and stops at the first failure:

1. `check:source:api`
2. `check:source:shared`
3. `check:source:client`
4. `check:source:pharmacy`
5. `check:source:admin`
6. `check:lint:serial`
7. `check:type-check:serial`
8. `check:test:serial`
9. `check:react:serial`
10. `check:integration:serial`
11. `check:build:serial`
12. `check:deploy-artifact`

The source gates include backend independence, BFF route parity, shared UI/style contracts, catalog structure/accessibility/performance, hook lifecycles, profile transitions and Admin access/shell contracts. Additional standalone structural checks under `scripts/checks` are useful for focused audits; the full set is not identical to the 12 gates. Keep regression coverage in existing tests when feasible; remove obsolete tests only when their production contract is retired or their useful assertions are covered elsewhere.

## Responsive UI contract

Mobile-first styles use the base rules, then only `min-width: 768px` (Tablet) and `min-width: 1440px` (Desktop) for viewport-width breakpoints. Shared container tokens define maximum outer widths of 375 / 768 / 1440 px with inline padding of 20 / 32 / 64 px and border-box sizing. Other viewport sizes used in QA are test points, not additional breakpoints. Prefer shared responsive photo components and CSS intrinsic layout; preserve reduced-motion rules. Browser applications use the same-origin BFF, while the API remains independent of all `@e-pharmacy/*` imports.

## Clean Source Archive

Create the final source ZIP with the repository-owned command:

```bash
pnpm archive:source
```

The command stages the source tree, creates `.artifacts/e-pharmacy-source.zip`, and verifies the **actual ZIP entries**. The verifier rejects generated directories and files such as `node_modules`, `.turbo`, `.next`, `dist`, coverage output, `*.tsbuildinfo`, `next-env.d.ts`, and nested ZIP archives containing forbidden content.

Verify an existing final artifact explicitly:

```bash
pnpm check:archive-artifact -- path/to/e-pharmacy-source.zip
```

Do not assemble release archives by zipping the working directory or by nesting app ZIP files manually; use `archive:source` so the final artifact follows the same policy checked by `check:before-deploy`.

Config-specific architecture and parity checks:

```bash
pnpm check:config-boundaries
pnpm check:config-public-api
pnpm check:config-unused-exports
pnpm check:config-contracts
```

Useful scoped checks:

```bash
pnpm check:client
pnpm check:pharmacy
pnpm check:admin
pnpm check:api
```

## Implementation Notes

The strongest completed parts of the project are the client storefront, pharmacy cabinet, backend API, SEO routing, cookie-based auth flow, cart/checkout/order logic, and shared monorepo structure.

The Admin cabinet uses shared cabinet UI, auth lifecycle, permission gates and private BFF routes. It disables indexing and intentionally has no sitemap.

## Canonical cart, stock, and order rules

- Stock is stored only on `ProductOffer` as `totalQuantity`, `availableQuantity`, and `reservedQuantity`.
- The invariant is `totalQuantity = availableQuantity + reservedQuantity`; availability is derived from `availableQuantity > 0`.
- One Client User has one multi-pharmacy Cart. Each pharmacy group creates one separate Order.
- A Cart may contain products from no more than 15 pharmacies to prevent accidental creation of an excessive number of orders. The client should confirm existing groups before adding another pharmacy.
- Cart items reference `ProductOffer` and display its current price. Price becomes immutable only when an Order is confirmed.
- Order stock stays reserved while the Order is `new` or `in_progress`; it is committed on `successful` and released on `rejected`.
- Canonical types are `PaymentMethod` and `DeliveryMethod`; postal delivery uses `postal_delivery`.
- Product categories are dynamic database records managed through the authorized Admin settings API.
