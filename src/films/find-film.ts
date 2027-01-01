import { and, desc, eq, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { films, repos } from "@/db/schema";

/** The newest film for a name, because names can move between repositories. */
export async function findFilmByName(
  database: Database,
  { owner, name }: { owner: string; name: string },
) {
  const [film] = await database
    .select({
      id: films.id,
      owner: repos.owner,
      name: repos.name,
      status: films.status,
      error: films.error,
      progressDone: films.progressDone,
      progressTotal: films.progressTotal,
      // No progress for this long means a crash, or a wait that GitHub asked for.
      isStalled: sql<boolean>`${films.updatedAt} < now() - interval '5 minutes'`,
    })
    .from(films)
    .innerJoin(repos, eq(repos.id, films.repoId))
    .where(
      and(
        sql`lower(${repos.owner}) = lower(${owner})`,
        sql`lower(${repos.name}) = lower(${name})`,
      ),
    )
    .orderBy(desc(films.createdAt))
    .limit(1);
  return film ?? null;
}
