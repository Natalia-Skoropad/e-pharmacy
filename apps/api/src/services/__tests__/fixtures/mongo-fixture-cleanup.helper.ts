import type { TestContext } from 'node:test';
import mongoose from 'mongoose';

//===================================================================

export type RegisterMongoFixtureCleanup = (
  cleanup: () => Promise<void>
) => void;

//===================================================================

// Wait for every started setup/cleanup write before proceeding, even if
// one rejects. Promise.all alone can leave unfinished writes racing cleanup.
export async function settleMongoFixtureWrites(
  operations: readonly PromiseLike<unknown>[]
): Promise<void> {
  const results = await Promise.allSettled(operations);

  const errors = results.flatMap((result) =>
    result.status === 'rejected' ? [result.reason as unknown] : []
  );

  if (errors.length) {
    throw new AggregateError(errors, 'Mongo fixture writes failed');
  }
}

//===================================================================

// Register before any connection/fixture write. Run every registered cleanup
// even after setup failure and release the connection if cleanup itself fails.
export function registerMongoFixtureCleanup(
  t: TestContext
): RegisterMongoFixtureCleanup {
  const cleanups: Array<() => Promise<void>> = [];

  t.after(async () => {
    const errors: unknown[] = [];

    try {
      for (const cleanup of cleanups.reverse()) {
        try {
          await cleanup();
        } catch (error) {
          errors.push(error);
        }
      }

      if (errors.length) {
        throw new AggregateError(errors, 'Mongo fixture cleanup failed');
      }
    } finally {
      await mongoose.disconnect();
    }
  });

  return (cleanup) => {
    cleanups.push(cleanup);
  };
}
