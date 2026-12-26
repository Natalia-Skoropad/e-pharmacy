import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

//===================================================================

// Each subdomain has exactly one canonical source; no legacy facade or barrel.
const MODULES = [
  'admin-pharmacy-owner-filters.ts',
  'admin-pharmacy-owner-registry.service.ts',
  'admin-pharmacy-owner-detail.service.ts',
  'admin-pharmacy-owner-pharmacies.service.ts',
  'admin-pharmacy-owner-activity.service.ts',
  'admin-pharmacy-owner-sales.service.ts',
  'admin-pharmacy-owner-sessions.service.ts',
] as const;

//===================================================================

function read(name: string): string {
  return readFileSync(resolve(__dirname, name), 'utf8');
}

//===================================================================

test('owner read removes its monolith and imports canonical functions directly', () => {
  assert.equal(
    existsSync(resolve(__dirname, 'admin-pharmacy-owner-read.service.ts')),
    false
  );

  const controller = [
    'admin-owner-read.controller.ts',
    'admin-activity.controller.ts',
  ]
    .map((name) => read(`../../../controllers/admin/${name}`))
    .join('\n');

  const contracts = [
    [
      'getAdminPharmacyOwnerDetailService',
      'admin-pharmacy-owner-detail.service',
    ],
    [
      'getAdminPharmacyOwnerSalesStatisticsService',
      'admin-pharmacy-owner-sales.service',
    ],
    [
      'listAdminPharmacyOwnerSessionsService',
      'admin-pharmacy-owner-sessions.service',
    ],
    ['listAdminPharmacyOwnersService', 'admin-pharmacy-owner-registry.service'],
    [
      'listAdminPharmacyOwnerPharmaciesService',
      'admin-pharmacy-owner-pharmacies.service',
    ],
    [
      'listAdminPharmacyOwnerActivityService',
      'admin-pharmacy-owner-activity.service',
    ],
  ] as const;

  for (const [name, path] of contracts) {
    assert.match(controller, new RegExp(`\\b${name}\\b`));
    assert.ok(controller.includes(`../services/admin/owners/${path}`));
  }

  assert.doesNotMatch(controller, /admin-pharmacy-owner-read\.service/);
});

//===================================================================

test('owner modules are connected without cycles, missing paths, or re-export proxies', () => {
  const graph = new Map<string, string[]>();

  for (const name of MODULES) {
    const source = read(name);
    const dependencies: string[] = [];

    assert.doesNotMatch(source, /export\s*\*\s*from/);

    for (const match of source.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      const target = resolve(__dirname, match[1]);

      assert.ok(
        existsSync(`${target}.ts`) ||
          existsSync(`${target}.tsx`) ||
          existsSync(target),
        `${name}: ${match[1]}`
      );

      const local = MODULES.find(
        (candidate) => resolve(__dirname, candidate) === `${target}.ts`
      );

      if (local) dependencies.push(local);
    }

    graph.set(name, dependencies);
  }

  const visited = new Set<string>();
  const active = new Set<string>();

  function visit(name: string) {
    assert.ok(!active.has(name), `circular import: ${name}`);

    if (visited.has(name)) return;

    active.add(name);

    for (const dependency of graph.get(name) ?? []) visit(dependency);

    active.delete(name);
    visited.add(name);
  }

  for (const name of MODULES) visit(name);
});
