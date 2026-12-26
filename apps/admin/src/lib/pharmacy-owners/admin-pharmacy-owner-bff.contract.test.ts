import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

//===================================================================

const read = (relativePath: string) =>
  readFile(new URL(relativePath, import.meta.url), 'utf8');

//===================================================================

const routeRoot = '../../app/api/admin/pharmacy-owners';

//===================================================================

const routes = [
  { path: '', member: 'list', methods: ['GET'] },
  { path: '/summary', member: 'summary', methods: ['GET'] },
  { path: '/options', member: 'options', methods: ['GET'] },
  {
    path: '/[ownerId]',
    member: 'details',
    methods: ['GET'],
    params: 'ownerId',
  },
  {
    path: '/[ownerId]/status',
    member: 'status',
    methods: ['PATCH'],
    params: 'ownerId',
  },
  {
    path: '/[ownerId]/pharmacies',
    member: 'pharmacies',
    methods: ['GET'],
    params: 'ownerId',
  },
  {
    path: '/[ownerId]/pharmacies/locations',
    member: 'pharmacyLocations',
    methods: ['GET'],
    params: 'ownerId',
  },
  {
    path: '/[ownerId]/pharmacies/options',
    member: 'pharmacyOptions',
    methods: ['GET'],
    params: 'ownerId',
  },
  {
    path: '/[ownerId]/documents',
    member: 'documents',
    methods: ['GET'],
    params: 'ownerId',
  },
  {
    path: '/[ownerId]/comments',
    member: 'comments',
    methods: ['GET', 'POST'],
    params: 'ownerId',
  },
  {
    path: '/[ownerId]/comments/[commentId]',
    member: 'comment',
    methods: ['DELETE'],
    params: 'ownerId, commentId',
  },
  {
    path: '/[ownerId]/activity',
    member: 'activity',
    methods: ['GET'],
    params: 'ownerId',
  },
  {
    path: '/[ownerId]/activity/actors',
    member: 'activityActors',
    methods: ['GET'],
    params: 'ownerId',
  },
  {
    path: '/[ownerId]/activity/[auditLogId]',
    member: 'activityDetail',
    methods: ['GET'],
    params: 'ownerId, auditLogId',
  },
  {
    path: '/[ownerId]/sessions',
    member: 'sessions',
    methods: ['GET'],
    params: 'ownerId',
  },
  {
    path: '/[ownerId]/sales-statistics',
    member: 'salesStatistics',
    methods: ['GET'],
    params: 'ownerId',
  },
] as const;

//===================================================================

test('each owner BFF route uses its canonical private backend builder and only its allowed methods', async () => {
  for (const route of routes) {
    const source = await read(`${routeRoot}${route.path}/route.ts`);
    const message = route.path || '/';
    const builder = `API_ROUTES.admin.pharmacyOwners.${route.member}`;

    const expectedPath =
      'params' in route ? `${builder}(${route.params})` : builder;

    assert.match(source, /from '@e-pharmacy\/next-api\/proxy'/, message);

    const exportedMethods = [
      ...source.matchAll(
        /export\s+(?:const|(?:async\s+)?function)\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\b/g
      ),
    ].map((match) => match[1]);

    assert.deepEqual(
      exportedMethods.sort(),
      [...route.methods].sort(),
      message
    );

    for (const method of route.methods) {
      const handler = source.match(
        new RegExp(
          `export const ${method} = createPrivateProxyRoute(?:<[^>]+>)?\\(\\{([\\s\\S]*?)\\}\\);`
        )
      )?.[1];

      assert.ok(handler, `${message} ${method} must use the private proxy`);

      assert.match(
        handler,
        new RegExp(`method:\\s*['"]${method}['"]`),
        message
      );

      // The comments resource shares its path function between GET and POST.
      // Resolve that local binding, otherwise require the builder in the handler.
      if (/\bbackendPath\s*,/.test(handler)) {
        const binding = source.match(/const backendPath\s*=([\s\S]*?);/)?.[1];

        assert.ok(binding?.trim().endsWith(expectedPath), message);
      } else {
        const expression = handler.match(
          /backendPath:\s*([\s\S]*?),\s*method:/
        )?.[1];

        assert.ok(expression?.trim().endsWith(expectedPath), message);
      }
    }

    assert.doesNotMatch(
      source,
      /fetch\(|NextResponse|NEXT_PUBLIC_API/,
      message
    );
  }
});

//===================================================================

test('owner document download stays on the binary-safe private GET proxy', async () => {
  const route = await read(
    `${routeRoot}/[ownerId]/documents/[documentId]/route.ts`
  );

  assert.match(route, /export const GET = createPrivateDownloadProxyRoute/);

  assert.match(
    route,
    /API_ROUTES\.admin\.pharmacyOwners\.document\(ownerId, documentId\)/
  );

  assert.doesNotMatch(route, /createPrivateProxyRoute|fetch\(|NEXT_PUBLIC_API/);

  assert.doesNotMatch(
    route,
    /export\s+(?:const|(?:async\s+)?function)\s+(POST|PUT|PATCH|DELETE)\b/
  );
});

//===================================================================

test('owner browser API stays same-origin, validates ids and preserves response contracts', async () => {
  const source = await read('../api/browser/admin-pharmacy-owners.api.ts');

  assert.match(source, /localApiRequest/);
  assert.match(source, /assertAdminPharmacyOwnerEntityId/);
  assert.match(source, /ownerId\(rawOwnerId\)/);

  assert.match(
    source,
    /downloadAdminPharmacyOwnerDocument[\s\S]*?nestedId\(rawDocumentId, 'document id'\)[\s\S]*?responseType: 'blob'/
  );

  assert.match(
    source,
    /deleteAdminPharmacyOwnerComment[\s\S]*?nestedId\(rawCommentId, 'comment id'\)[\s\S]*?responseType: 'no-content'/
  );

  assert.match(
    source,
    /getAdminPharmacyOwnerSalesStatistics[\s\S]*?salesStatistics\(ownerId\(rawOwnerId\)\)[\s\S]*?normalizeOrderSalesStatistics/
  );

  assert.match(
    source,
    /getAdminPharmacyOwnerSessions[\s\S]*?sessions\(ownerId\(rawOwnerId\)\)[\s\S]*?parseActiveSessionsResponse/
  );

  assert.doesNotMatch(
    source,
    /(?:create|upload|update|delete)AdminPharmacyOwnerDocument/
  );

  assert.doesNotMatch(source, /fetch\(|NEXT_PUBLIC_API|process\.env/);
});
