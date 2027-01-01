import { asc, eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { commits, filmCommits, films, releases } from "@/db/schema";
import type { History } from "@/history/types";

/** Exactly the commits and releases that this film covers. */
export async function loadHistory(
  database: Database,
  filmId: string,
): Promise<History> {
  const [film] = await database
    .select({ totalCommits: films.totalCommits })
    .from(films)
    .where(eq(films.id, filmId));

  const filmHistory = await database
    .select({
      sha: commits.sha,
      committedAt: commits.committedAt,
      subject: commits.subject,
      additions: commits.additions,
      deletions: commits.deletions,
      changedFiles: commits.changedFiles,
      isMerge: commits.isMerge,
      isBot: commits.isBot,
      authorKey: commits.authorKey,
    })
    .from(filmCommits)
    .innerJoin(commits, eq(commits.id, filmCommits.commitId))
    .where(eq(filmCommits.filmId, filmId))
    .orderBy(asc(filmCommits.position));

  return {
    commits: filmHistory,
    releases: await database
      .select()
      .from(releases)
      .where(eq(releases.filmId, filmId)),
    isTruncated: (film?.totalCommits ?? 0) > filmHistory.length,
  };
}
