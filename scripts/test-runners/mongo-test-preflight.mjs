// Keep the API test runner fail-closed before any test process can connect.
// This module never connects to MongoDB and never includes URIs in errors.

const integrationSuffix = '.integration.test.ts';
const testDatabaseName = /(?:^|[-_])(test|tests|integration)(?:$|[-_])/i;

//===================================================================

// Match the suffix selection semantics of run-tsx-tests.mjs, including its
// default and last-option-wins behavior. Partial integration selections
// must not bypass the safety preflight.
export function selectsIntegrationTests(args) {
  let matches = ['.test.ts'];
  let excludes = [];

  for (const arg of args) {
    const suffixes = (prefix) =>
      arg
        .slice(prefix.length)
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);

    if (arg.startsWith('--match=')) matches = suffixes('--match=');
    if (arg.startsWith('--exclude=')) excludes = suffixes('--exclude=');
  }

  return (
    matches.some(
      (suffix) =>
        integrationSuffix.endsWith(suffix) || suffix.endsWith(integrationSuffix)
    ) && !excludes.some((suffix) => integrationSuffix.endsWith(suffix))
  );
}

//===================================================================

// MongoDB supports multiple hosts, SRV and percent-encoded credentials.
// Extract the explicit database path without treating a multi-host URI as
// a standard WHATWG URL or mistaking authSource for the target database.
function explicitDatabaseName(uri) {
  if (typeof uri !== 'string') return null;

  const match =
    /^mongodb(?:\+srv)?:\/\/[^/?#\s]+\/([^/?#\s]+)(?:\?([^#\s]*))?$/.exec(
      uri.trim()
    );

  if (!match) return null;

  try {
    // dbName in the query is ambiguous with the URI path. Reject a test
    // URI containing any such override, even if the names happen to match.
    const overrides = [...new URLSearchParams(match[2] ?? '')].filter(
      ([name]) => name.toLowerCase() === 'dbname'
    );

    return { path: decodeURIComponent(match[1]), overrides };
  } catch {
    return null;
  }
}

//===================================================================

export function assertDedicatedTestMongoUri(testUri, applicationUri) {
  const target = explicitDatabaseName(testUri);
  const database = target?.path;

  if (
    !database ||
    target.overrides.length > 0 ||
    !/^[a-z0-9_-]+$/i.test(database) ||
    !testDatabaseName.test(database)
  ) {
    throw new Error(
      'Mongo integration tests require E_PHARMACY_TEST_MONGODB_URI with an explicit dedicated test/tests/integration database name (for example, e-pharmacy-test).'
    );
  }

  // Reusing the configured application's database name is ambiguous even
  // with a different host or credentials. Require a distinct test name.
  const application = explicitDatabaseName(applicationUri);

  const applicationNames = application
    ? [application.path, ...application.overrides.map(([, value]) => value)]
    : [];

  if (
    applicationNames.some(
      (name) => name.toLowerCase() === database.toLowerCase()
    )
  ) {
    throw new Error(
      'The Mongo integration database name must differ from the configured application database name.'
    );
  }

  return testUri.trim();
}
