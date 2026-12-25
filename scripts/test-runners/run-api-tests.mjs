import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  assertDedicatedTestMongoUri,
  selectsIntegrationTests,
} from './mongo-test-preflight.mjs';

//===================================================================

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const genericRunnerPath = resolve(scriptDirectory, 'run-tsx-tests.mjs');
const argumentsList = process.argv.slice(2);

const isMongoIntegrationRun = selectsIntegrationTests(argumentsList);

//===================================================================

if (isMongoIntegrationRun) {
  const envPath = resolve(process.cwd(), '.env');

  if (existsSync(envPath)) loadEnvFile(envPath);

  try {
    process.env.E_PHARMACY_TEST_MONGODB_URI = assertDedicatedTestMongoUri(
      process.env.E_PHARMACY_TEST_MONGODB_URI,
      process.env.MONGODB_URI
    );
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

//===================================================================

const result = spawnSync(
  process.execPath,

  [genericRunnerPath, ...argumentsList],

  {
    cwd: process.cwd(),

    env: {
      ...process.env,
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/e-pharmacy-test',
      JWT_SECRET: 'test-jwt-secret',
      BFF_PROXY_SECRET: 'test-bff-secret',
    },

    stdio: 'inherit',
    shell: false,
  }
);

if (result.error) throw result.error;

process.exitCode = result.status ?? 1;
