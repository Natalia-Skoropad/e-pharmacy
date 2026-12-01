import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

//===================================================================

const ROOT = process.cwd();

//===================================================================

const pharmacy = (path: string) =>
  readFileSync(join(ROOT, 'src', path), 'utf8');

//===================================================================

test('pharmacy operational APIs stay scoped while owner requests use the owner adapter', () => {
  for (const name of ['orders', 'products']) {
    assert.match(
      pharmacy(`lib/api/browser/${name}.api.ts`),
      /operationalLocalApiRequest as localApiRequest/
    );
  }

  const requestsApi = pharmacy('lib/api/browser/product-requests.api.ts');

  assert.match(requestsApi, /localApiRequest.*@e-pharmacy\/next-api\/browser/);
  assert.doesNotMatch(requestsApi, /operationalLocalApiRequest/);

  const clientsApi = pharmacy('lib/api/browser/clients.api.ts');

  assert.match(
    clientsApi,
    /params\.scope === 'owner' \? localApiRequest : operationalLocalApiRequest/
  );

  assert.match(
    clientsApi,
    /params\.scope === 'owner' \? localApiRequest : operationalLocalApiRequest/
  );

  assert.match(
    clientsApi,
    /\)\(path, sanitizeBrowserReadRequestOptions\(options\)\)/
  );

  const scoped = pharmacy('lib/api/browser/operational-request.ts');

  assert.match(scoped, /getAuthorizedPharmacySelection\(\)/);
  assert.match(scoped, /headers\.set\('X-Pharmacy-ID', pharmacyId\)/);
  assert.match(scoped, /from '@e-pharmacy\/next-api\/browser'/);
  assert.doesNotMatch(scoped, /\bfetch\s*\(/);

  assert.match(
    pharmacy('lib/api/browser/pharmacy.api.ts'),
    /operationalLocalApiRequest\(\s*path,\s*sanitizeBrowserReadRequestOptions\(options\)\s*\)/
  );
});

//===================================================================

test('the owner detail mounts the existing operational components, not new copies', () => {
  const detail = pharmacy(
    'components/pharmacies/OwnedPharmacyDetailPageContent/OwnedPharmacyDetailPageContent.tsx'
  );

  for (const name of [
    'OrdersPageContent',
    'ClientsPageContent',
    'OwnerOwnProductsPageContent',
  ]) {
    assert.match(detail, new RegExp(`<${name}\\s+key=`));
    assert.match(detail, new RegExp(`<${name}[^>]+embedded`));
  }

  assert.doesNotMatch(detail, /Pharmacy orders are not connected yet/);

  assert.doesNotMatch(
    detail,
    /<ProductRequestsPageContent|value: 'product-requests'/
  );

  assert.match(detail, /selectedId !== pharmacyId/);
  assert.match(detail, /initialClientPagination/);
  assert.match(detail, /visibleTab === 'reviews'|reviews: \{/);
});

//===================================================================

test('the shell has no global pharmacy selector and only guards explicit order creation', () => {
  const shell = pharmacy('components/layout/PharmacyShell/PharmacyShell.tsx');

  const guard = pharmacy(
    'components/layout/PharmacyShell/ExplicitOrderPharmacyScope.tsx'
  );

  const provider = pharmacy(
    'providers/PharmacySelectionProvider/PharmacySelectionProvider.tsx'
  );

  const scope = pharmacy('lib/pharmacies/selected-pharmacy-scope.ts');

  assert.match(shell, /<PharmacySelectionProvider>/);
  assert.match(shell, /<ExplicitOrderPharmacyScope>/);
  assert.match(shell, /key=\{selectedId \?\? 'unselected'\}/);
  assert.match(shell, /enabled=\{Boolean\(selectedId\)\}/);
  assert.doesNotMatch(shell, /PharmacySelectionControls|Current pharmacy/);

  assert.match(
    guard,
    /if \(!isExplicitOrderCreatePath\(pathname\)\) return children/
  );

  assert.match(guard, /if \(isInvalid \|\| !selectedId\)/);
  assert.match(provider, /getOwnedPharmacyMemberships/);

  assert.match(
    provider,
    /resolveSelectedPharmacyId\(explicitId, memberships\)/
  );

  assert.match(provider, /stripLegacyPharmacyQuery\(pathname, search\)/);
  assert.match(scope, /query\.delete\('pharmacyId'\)/);

  assert.doesNotMatch(
    provider,
    /sessionStorage|withSelectedPharmacyQuery|setPreferred/
  );

  assert.doesNotMatch(
    scope,
    /withSelectedPharmacyQuery|preferredId|memberships\.length === 1/
  );

  for (const menu of [
    'PharmacySidebar/PharmacySidebar.tsx',
    'PharmacyMobileMenu/PharmacyMobileMenu.tsx',
  ]) {
    assert.doesNotMatch(
      pharmacy(`components/layout/${menu}`),
      /withSelectedPharmacyQuery|scopedHref|usePharmacySelection/
    );
  }
});
