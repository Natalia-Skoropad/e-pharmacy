import mongoose, { type ClientSession } from 'mongoose';

//===============================================================

/** Use a database transaction only if MongoDB supports it. Standalone MongoDB
 * allows ordinary writes but rejects the transaction sequence; the previous
 * fallback still tried to write with a newly-created ClientSession. For the
 * standalone path we intentionally use normal model operations (matching
 * existing pharmacy comments), compensating a note write if auditing fails.
 *
 * This check is performed for mutations only, not for read-only requests.
 */
async function supportsCommentTransactions(): Promise<boolean> {
  const database = mongoose.connection.db;

  if (!database) return false;

  try {
    const hello = await database.admin().command({ hello: 1 });

    return Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    // Treat an unknown topology conservatively and use compensating writes.
    return false;
  }
}

//===============================================================

function isUnsupportedMongoTransaction(error: unknown): boolean {
  if (!(error instanceof Error)) return false;

  const code = (error as Error & { code?: number }).code;

  return (
    (code === 20 || code === 263 || code === 303 || code === undefined) &&
    /(?:transaction numbers are only allowed|transactions? (?:are|is) not supported|not supported in a transaction|cannot create namespace.*transaction|replica set member or mongos)/i.test(
      error.message
    )
  );
}

//===============================================================

export async function runCommentAuditMutation(
  mutation: (
    session: ClientSession | undefined,
    compensate: boolean
  ) => Promise<void>
): Promise<void> {
  if (!(await supportsCommentTransactions())) {
    await mutation(undefined, true);

    return;
  }

  const session = await mongoose.startSession();

  let useCompensation = false;

  try {
    try {
      await session.withTransaction(() => mutation(session, false));
    } catch (error) {
      if (!isUnsupportedMongoTransaction(error)) throw error;
      useCompensation = true;
    }
  } finally {
    await session.endSession();
  }

  if (useCompensation) await mutation(undefined, true);
}
