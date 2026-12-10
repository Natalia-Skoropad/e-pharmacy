# Repository scripts

The scripts are grouped by responsibility:

- `checks/boundaries/` — package, hooks, API, and UI dependency boundaries;
- `checks/contracts/` — frontend/backend parity and transport contracts;
- `checks/hooks/` — hooks public entrypoints, consumers, tests, and deep-import policy;
- `checks/routes/` — BFF route and backend-route parity;
- `checks/types/` — public API and unused-export checks for `packages/types`;
- `checks/ui/` — CSS and UI style contracts;
- `test-runners/` — shared Node TypeScript test discovery, extension resolution, and execution;
- `archive/` — clean source-archive staging and archive-policy verification.

Repository-level checks are invoked from the root package scripts. Shared test runners operate from the package that calls them and support production-style extensionless relative TypeScript imports.

## Mongo integration runner

MongoDB integration files execute serially. The default file timeout remains
180 seconds. The existing `product-request-workflow.mongo.integration.test.ts`
uses a bounded 600-second file timeout because it covers the full request,
product, media, publication and inventory lifecycle. The runner executes
contiguous batches in sorted order, preserving failures in the final exit code.
The longer timeout is not applied to unit tests or other integration files.
A timeout remains a failure; no test scenarios are skipped.

## Hooks checks

```bash
pnpm check:hooks-boundaries
pnpm check:hooks-public-api
pnpm check:hooks-lifecycle
```

These checks reject backend imports, deep imports, unexpected root exports, internal UI hooks in the public package, untested public hooks, and public hooks without independent consumers. The lifecycle check additionally guards overlay event ownership, auth-scoped async state, mutation locks, abortable network effects, shared debounce consumers, and the single pharmacy-profile request owner.
Only the active source/deployment checks from the root `package.json` are required by `pnpm check:before-deploy`; the remaining hook diagnostics are optional.

## Clean source archives

Prepare a clean source tree before creating an audit or deployment archive:

```bash
pnpm archive:source
```

Verify both the archive policy and the actual staged source-tree content with:

```bash
pnpm check:archive-hygiene
```

The staged source tree is written to `.artifacts/e-pharmacy-source` and intentionally excludes `.artifacts`, `node_modules`, `.turbo`, `.next`, `dist`, `coverage`, logs, TypeScript build info, and nested ZIP archives. The hygiene check builds a temporary source tree and recursively verifies its real contents, so a broken exclusion can no longer pass merely because the policy text looks correct.

## Client component checks

```bash
pnpm check:client-components-boundaries
pnpm check:client-components-public-api
pnpm check:client-components-a11y
pnpm check:client-components-styles
pnpm check:client-content-contracts
```

These checks cover the audited `common`, `home`, `info`, and `layout` layers. They reject cross-layer feature imports, no-op shared re-exports, one-line nested barrels, duplicate or stale CSS, `!important`, invisible desktop modal hiding, missing skip/dialog/rating/pending semantics, invalid revision metadata, generated title anchors, misleading home claims, and placeholder social URLs. Product-details presentation CSS is included where it owns the local order-information card.

## Completed API reorganization

The one-time API folder reorganization is complete. Historical relocation scripts,
file-count snapshots, hashes, and their audit reports are no longer part of this
working tree; the Git history preserves the completed refactoring. Do not add
new snapshot checks that require a fixed number of source files, function names,
or source-code line positions.

Use the maintained commands in the root `package.json` (`lint`, `type-check`,
`build`, `check:source:*`, and `check:before-deploy`) while developing new
Admin, Client, Pharmacy, and API features.
