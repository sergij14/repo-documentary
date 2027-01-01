import { TransactionRollbackError } from "drizzle-orm";
import { expect } from "vitest";
import { db } from "@/db/client";

export type Transaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0];

/**
 * Runs a test against the production database and always undoes it.
 * Only touch rows the test created: others stay locked until it ends.
 */
export async function rolledBack(run: (tx: Transaction) => Promise<void>) {
  try {
    await db.transaction(async (tx) => {
      await run(tx);
      tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }
}

/** Expects a Postgres error, inside a savepoint so the test can continue. */
export async function expectPostgresError(
  tx: Transaction,
  code: string,
  run: (savepoint: Transaction) => Promise<unknown>,
) {
  await expect(tx.transaction(run)).rejects.toMatchObject({ cause: { code } });
}
