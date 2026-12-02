import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

//===================================================================

const READ_ADAPTERS = [
  'clients.api.ts',
  'orders.api.ts',
  'products.api.ts',
  'product-requests.api.ts',
  'pharmacy.api.ts',
  'pharmacy-notes.api.ts',
  'owner-audit.api.ts',
] as const;

//===================================================================

test('pharmacy browser read adapters expose only the narrow read options contract', () => {
  const browserDirectory = join(process.cwd(), 'src', 'lib', 'api', 'browser');

  for (const fileName of READ_ADAPTERS) {
    const source = readFileSync(join(browserDirectory, fileName), 'utf8');

    assert.doesNotMatch(source, /options\??:\s*JsonResponseRequestOptions/);
    assert.doesNotMatch(source, /localApiRequest\(path,\s*options\)/);
    assert.match(source, /BrowserReadRequestOptions/);
    assert.match(source, /sanitizeBrowserReadRequestOptions\(options\)/);
  }
});

//===================================================================

test('aggregate statistics helpers cannot widen browser transport options', () => {
  const sourceFiles = [
    join(process.cwd(), 'src', 'lib', 'clients', 'client-statistics.ts'),
    join(process.cwd(), 'src', 'lib', 'products', 'product-statistics.ts'),

    join(
      process.cwd(),
      'src',
      'lib',
      'product-requests',
      'product-request-statistics.ts'
    ),
  ];

  for (const sourceFile of sourceFiles) {
    const source = readFileSync(sourceFile, 'utf8');
    assert.match(source, /BrowserReadRequestOptions/);
    assert.doesNotMatch(source, /JsonResponseRequestOptions/);
  }
});

//===================================================================

test('owner activity uses only owner BFF routes and scopes every details request', () => {
  const source = readFileSync(
    join(process.cwd(), 'src/lib/api/browser/owner-audit.api.ts'),
    'utf8'
  );

  const view = readFileSync(
    join(
      process.cwd(),
      'src/components/settings/ActivitySettings/ActivitySettings.tsx'
    ),
    'utf8'
  );

  assert.match(
    source,
    /appendQueryParams\(\s*pharmacyApiRoutes\.pharmacyOwners\.myActivityDetails\(id\),\s*scope\s*,?\s*\)/
  );

  assert.match(
    source,
    /parseAdminAuditDetailsResponse\(\{ auditLog: value \}\)/
  );

  assert.doesNotMatch(source, /ADMIN_API_ROUTES|adminApiRoutes|ownerUserId/);
  assert.match(view, /<ActivityHistoryView/);
  assert.doesNotMatch(view, /OwnedPharmacySearch|Select pharmacy/);

  assert.match(
    view,
    /getOwnerAuditDetails\(selectedAuditId, scope, \{ signal \}\)/
  );

  assert.match(view, /getOwnerAuditActors\(scope, \{ signal \}\)/);
  assert.match(view, /JSON\.stringify\(\[accountId, scope\]\)/);
  assert.doesNotMatch(view, /extraSearch=/);
  assert.doesNotMatch(view, /showOwnerSearch|employeeActorType|updateOwner=/);

  assert.match(
    view,
    /availableActorTypes=\{\s*commentScoped\s*\? \[\]\s*:\s*orderId\s*\? \['pharmacyEmployee', 'client'\]\s*:\s*productRequestId \|\| pharmacyId/
  );

  const sharedView = readFileSync(
    join(
      process.cwd(),
      '../../packages/ui/src/cabinet/ActivityHistory/ActivityHistoryView.tsx'
    ),
    'utf8'
  );

  assert.match(sharedView, /label="Changed by"/);

  assert.doesNotMatch(
    sharedView,
    /availableActorTypes\?\.length === 0|filtersOnlyGrid/
  );

  assert.match(view, /actorUserId: state\.employeeUserId/);
  assert.match(view, /productRequestId\s*\?\s*\{ productRequestId \}/);
  assert.match(view, /result\?\.key === key/);
  assert.match(view, /controller\.abort\(\)/);

  // Historical parent links are not evidence that a resource still exists.
  assert.match(
    view,
    /location\.section === 'pharmacies'[\s\S]*?location\.section === 'productRequests'[\s\S]*?location\.section === 'clients'[\s\S]*?location\.section === 'ownProducts'\) &&\s*!preview\.data[\s\S]*?href: undefined/
  );

  assert.match(view, /product\.isAddedToOwner/);
});
