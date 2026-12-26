import { readFileSync } from 'node:fs';

//===================================================================

// Source paths are relative to the Pharmacy Owners module, not this test folder.
const OWNER_MODULE_URL = new URL('../', import.meta.url);

//===================================================================

export function readOwnerTestSource(relativePath: string): string {
  return readFileSync(new URL(relativePath, OWNER_MODULE_URL), 'utf8');
}
