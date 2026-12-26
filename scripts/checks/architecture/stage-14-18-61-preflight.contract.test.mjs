import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import {
  assertDedicatedTestMongoUri,
  selectsIntegrationTests,
} from '../../test-runners/mongo-test-preflight.mjs';

//===================================================================

const root = process.cwd();

//===================================================================

const source = (file) => readFileSync(path.join(root, file), 'utf8');
const readJson = (file) => JSON.parse(source(file));

//===================================================================

test('read-only architecture contract tests are not mistaken for production proxy calls', () => {
  const checker = source(
    'scripts/checks/boundaries/check-next-api-boundaries.mjs'
  );

  assert.match(checker, /const isStaticContractTest/);
  assert.match(checker, /rel\.startsWith\('scripts\/checks\/'\)/);
  assert.match(checker, /!rel\.startsWith\('packages\/next-api\/'\)/);
  assert.match(checker, /!isStaticContractTest/);
});

//===================================================================

test('BFF route contract identifies Next dynamic segments separately from Express parameters', () => {
  const entries = readJson(
    'scripts/checks/routes/next-api-route-contracts.json'
  );

  for (const name of ['cancel-review', 'lifecycle-history']) {
    const contract = entries.find(
      (item) =>
        item.app === 'pharmacy' &&
        item.route === `/pharmacies/me/pharmacies/[pharmacyId]/${name}`
    );

    assert.ok(contract, `Missing ${name} BFF route`);

    assert.equal(
      contract.backend,
      `/pharmacies/me/pharmacies/:pharmacyId/${name}`
    );
  }
});

//===================================================================

test('owned pharmacy location BFF route and backend retain private access', () => {
  const entries = readJson(
    'scripts/checks/routes/next-api-route-contracts.json'
  );

  const backend = readJson(
    'scripts/checks/routes/backend-route-access-contracts.json'
  );

  const route = '/pharmacies/me/pharmacies/locations';

  assert.deepEqual(
    entries.find((item) => item.app === 'pharmacy' && item.route === route)
      ?.methods,
    { GET: 'private' }
  );

  assert.deepEqual(backend.find((item) => item.backend === route)?.methods, {
    GET: 'private',
  });
});

//===================================================================

test('the existing twelve-gate QA sequence is preserved without a replacement runner', () => {
  const scripts = readJson('package.json').scripts;

  const expected = [
    'check:source:api',
    'check:source:shared',
    'check:source:client',
    'check:source:pharmacy',
    'check:source:admin',
    'check:lint:serial',
    'check:type-check:serial',
    'check:test:serial',
    'check:react:serial',
    'check:integration:serial',
    'check:build:serial',
    'check:deploy-artifact',
  ];

  for (const name of expected)
    assert.equal(typeof scripts[name], 'string', `${name} is missing`);

  assert.deepEqual(
    scripts['check:before-deploy'].split(' && '),
    expected.map((name) => `pnpm ${name}`)
  );

  for (const check of [
    'check:api-client-routes',
    'check:config-public-api',
    'check:config-unused-exports',
    'check:ui-styles',
    'check:hooks-public-api',
    'check:hooks-lifecycle',
    'check:profile-contracts',
  ]) {
    assert.ok(
      scripts['check:source:shared'].split(' && ').includes(`pnpm ${check}`)
    );
  }

  for (const [gate, checks] of [
    [
      'check:source:admin',
      [
        'admin-app-shell',
        'admin-providers',
        'admin-status-pages',
        'admin-auth-foundation',
        'admin-protected-route',
        'admin-shell',
        'admin-permissions',
        'admin-auth-ui',
        'admin-profile',
        'admin-pharmacy-owners',
      ],
    ],
    [
      'check:source:client',
      [
        'client-catalog-components',
        'client-catalog-contracts',
        'client-catalog-performance',
        'client-catalog-a11y',
        'client-catalog-styles',
        'client-detail-components',
      ],
    ],
  ]) {
    const steps = scripts[gate].split(' && ');

    for (const check of checks) {
      assert.equal(
        steps.filter((step) => step === `pnpm check:${check}`).length,
        1
      );
    }
  }
});

//===================================================================

test('API test preflight rejects unsafe Mongo database targets before the runner spawns tests', () => {
  const runner = source('scripts/test-runners/run-api-tests.mjs');

  assert.match(
    runner,
    /if \(isMongoIntegrationRun\) \{[\s\S]*?assertDedicatedTestMongoUri\([\s\S]*?process\.exit\(1\)[\s\S]*?const result = spawnSync\(/
  );

  const app = 'mongodb://localhost:27017/e-pharmacy';

  for (const uri of [
    'mongodb://localhost:27017/e-pharmacy-test',
    'mongodb://localhost:27017,localhost:27018/e-pharmacy-integration?replicaSet=rs0',
    'mongodb+srv://fake:fake@test.example/e-pharmacy-tests?authSource=admin',
    'mongodb://localhost:27017/e-pharmacy%2Dtest',
  ]) {
    assert.equal(assertDedicatedTestMongoUri(uri, app), uri);
  }

  for (const uri of [
    undefined,
    '',
    'mongodb://localhost:27017',
    'mongodb://localhost:27017/?authSource=e-pharmacy-test',
    'mongodb://localhost:27017/e-pharmacy',
    'mongodb://localhost:27017/contest',
    'mongodb://localhost:27017/e-pharmacy-test%2Fproduction',
    'mongodb://localhost:27017/e-pharmacy-test?dbName=e-pharmacy',
    'mongodb://localhost:27017/e-pharmacy-test?DB%4eame=e-pharmacy',
    'mongodb://localhost:27017/e-pharmacy-%ZZ-test',
    'https://localhost/e-pharmacy-test',
  ]) {
    assert.throws(
      () => assertDedicatedTestMongoUri(uri, app),
      /explicit dedicated test\/tests\/integration database name/
    );
  }

  // Do not accept the application's database under a different spelling,
  // host or credential configuration; do not disclose the URI in errors.
  assert.throws(
    () =>
      assertDedicatedTestMongoUri(
        'mongodb://user:secret@localhost:27018/e-pharmacy%2Dtest',
        'mongodb://another-host:27017/e-pharmacy-test'
      ),

    (error) =>
      /must differ/.test(error.message) && !error.message.includes('secret')
  );

  assert.throws(
    () =>
      assertDedicatedTestMongoUri(
        'mongodb://localhost:27017/e-pharmacy-test',
        'mongodb://localhost:27017/e-pharmacy?dbName=e-pharmacy-test'
      ),
    /must differ/
  );

  assert.equal(selectsIntegrationTests([]), true);
  assert.equal(selectsIntegrationTests(['--match=.integration.test.ts']), true);

  assert.equal(
    selectsIntegrationTests(['--match=.mongo.integration.test.ts']),
    true
  );

  assert.equal(
    selectsIntegrationTests([
      '--match=order-lifecycle.mongo.integration.test.ts',
    ]),
    true
  );

  assert.equal(
    selectsIntegrationTests(['--match= .integration.test.ts , .test.ts']),
    true
  );

  assert.equal(
    selectsIntegrationTests([
      '--match=.test.ts',
      '--exclude=.integration.test.ts',
    ]),
    false
  );

  assert.equal(
    selectsIntegrationTests([
      '--match=.integration.test.ts',
      '--match=order-status.test.ts',
    ]),
    false
  );
});
