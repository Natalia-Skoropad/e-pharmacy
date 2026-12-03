import 'dotenv/config';
import mongoose from 'mongoose';

import { reconcilePrivateProductPhotos } from '../../services/media/product-photo-lifecycle';

//===================================================================

async function main() {
  const args = process.argv.slice(2);

  const allowed = [
    '--test-db',
    '--apply',
    '--maintenance-approved',
    '--production-approved',
  ];
  if (args.some((arg) => !allowed.includes(arg)))
    throw new Error('Unknown maintenance argument.');

  const test = args.includes('--test-db');
  const apply = args.includes('--apply');

  const uri = (
    test ? process.env.E_PHARMACY_TEST_MONGODB_URI : process.env.MONGODB_URI
  )?.trim();

  if (!uri) throw new Error('Selected MongoDB URI is required.');

  if (test && uri === process.env.MONGODB_URI?.trim())
    throw new Error('Test URI must not equal application URI.');

  if (apply && !args.includes('--maintenance-approved'))
    throw new Error('Stop all writers and confirm a backup before applying.');

  if (apply && !test && !args.includes('--production-approved'))
    throw new Error('Application database requires explicit approval.');

  await mongoose.connect(uri, {
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 10_000,
  });

  try {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const result = await reconcilePrivateProductPhotos(apply, cutoff);

    console.log(
      JSON.stringify({
        database: mongoose.connection.name,
        mode: apply ? 'apply' : 'preview',
        cutoff,
        ...result,
      })
    );
  } finally {
    await mongoose.disconnect();
  }
}

//===================================================================

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'Product photo reconciliation failed.'
  );

  process.exitCode = 1;
});
