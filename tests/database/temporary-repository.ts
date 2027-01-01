import { eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { films, repos } from "@/db/schema";

/**
 * For tests that need several connections or code that opens its own, which
 * cannot share a rollback. Saves for real, then deletes exactly this repository.
 */
export async function withTemporaryRepository(
  githubId: number,
  run: (githubId: number) => Promise<void>,
) {
  if (githubId >= 0) throw new Error("GitHub IDs are positive. Use a negative one.");

  await remove(githubId);
  try {
    await run(githubId);
  } finally {
    await remove(githubId);
  }
}

async function remove(githubId: number) {
  const repo = db
    .select({ id: repos.id })
    .from(repos)
    .where(eq(repos.githubId, githubId));

  // Films first, because their commits cannot be deleted while a film uses them.
  await db.delete(films).where(inArray(films.repoId, repo));
  await db.delete(repos).where(eq(repos.githubId, githubId));
}
