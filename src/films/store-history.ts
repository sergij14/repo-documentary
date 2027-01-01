import { and, eq, max, min, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { commits, filmCommits, films, releases, repos } from "@/db/schema";
import {
  fetchCommitPage,
  fetchReleasePage,
  fetchTagPage,
  type GitHubCommit,
  MAX_PAGE_SIZE,
} from "@/github/history";

export const MAX_COMMITS = 5_000;

export type CommitPagePosition = {
  cursor: string | null;
  stored: number;
  pageSize: number;
};

export const FIRST_COMMIT_PAGE: CommitPagePosition = {
  cursor: null,
  stored: 0,
  pageSize: MAX_PAGE_SIZE,
};

/** Stores one page. Returns where the next one starts, or null at the end. */
export async function storeCommitPage(
  database: Database,
  filmId: string,
  { cursor, stored, pageSize }: CommitPagePosition,
): Promise<CommitPagePosition | null> {
  const film = await findFilm(database, filmId);
  const page = await fetchCommitPage({
    repository: film.repository,
    headSha: film.headSha,
    cursor,
    pageSize: Math.min(pageSize, MAX_COMMITS - stored),
  });

  await database.transaction(async (tx) => {
    await tx
      .update(films)
      .set({
        totalCommits: page.totalCommits,
        progressDone: stored + page.commits.length,
        progressTotal: Math.min(page.totalCommits, MAX_COMMITS),
      })
      .where(eq(films.id, filmId));
    await saveCommits(tx, { ...film, filmId }, stored, page.commits);
  });

  const nowStored = stored + page.commits.length;
  if (page.nextCursor === null || nowStored >= MAX_COMMITS) return null;
  return {
    cursor: page.nextCursor,
    stored: nowStored,
    pageSize: page.pageSize,
  };
}

async function saveCommits(
  database: Database,
  { filmId, repoId }: { filmId: string; repoId: number },
  firstPosition: number,
  page: GitHubCommit[],
) {
  if (page.length === 0) return;

  const saved = await database
    .insert(commits)
    // Always in the same order, so films saving at the same time cannot deadlock.
    .values(
      page
        .map((commit) => ({ ...commit, repoId }))
        .sort((a, b) => (a.sha < b.sha ? -1 : 1)),
    )
    // An update that changes nothing, because only then are existing rows returned.
    .onConflictDoUpdate({
      target: [commits.repoId, commits.sha],
      set: { sha: sql`excluded.sha` },
    })
    .returning({ id: commits.id, sha: commits.sha });
  const ids = new Map(saved.map(({ id, sha }) => [sha, id]));

  await database
    .insert(filmCommits)
    .values(
      page.flatMap(({ sha }, index) => {
        const commitId = ids.get(sha);
        return commitId === undefined
          ? []
          : [{ filmId, commitId, position: firstPosition + index }];
      }),
    )
    .onConflictDoNothing();
}

/** Needs the film's commits. Returns the next cursor, or null at the end. */
export async function storeTagPage(
  database: Database,
  filmId: string,
  cursor: string | null,
): Promise<string | null> {
  const { repository } = await findFilm(database, filmId);
  const period = await findPeriod(database, filmId);
  const { tags, nextCursor } = await fetchTagPage({ repository, cursor });

  const covered = tags.filter(
    ({ committedAt }) => committedAt >= period.start && committedAt <= period.end,
  );
  if (covered.length > 0) {
    await database
      .insert(releases)
      .values(covered.map((tag) => ({ ...tag, filmId })))
      .onConflictDoNothing();
  }

  return isAllBefore(period.start, tags.map((tag) => tag.committedAt))
    ? null
    : nextCursor;
}

/** Needs the film's tags. Returns the next cursor, or null at the end. */
export async function storeReleasePage(
  database: Database,
  filmId: string,
  cursor: string | null,
): Promise<string | null> {
  const { repository } = await findFilm(database, filmId);
  const period = await findPeriod(database, filmId);
  const page = await fetchReleasePage({ repository, cursor });

  await database.execute(sql`
    update ${releases}
    set title = details.title, is_prerelease = details."isPrerelease"
    from jsonb_to_recordset(${JSON.stringify(page.releases)}::jsonb)
      as details(tag text, title text, "isPrerelease" boolean)
    where ${and(eq(releases.filmId, filmId), sql`${releases.tag} = details.tag`)}
  `);

  return isAllBefore(
    period.start,
    page.releases.map((release) => release.createdAt),
  )
    ? null
    : page.nextCursor;
}

// GitHub's order is only roughly newest first, so one old date proves nothing.
function isAllBefore(start: Date, dates: Date[]) {
  return dates.length > 0 && dates.every((date) => date < start);
}

async function findFilm(database: Database, filmId: string) {
  const [film] = await database
    .select({
      repoId: repos.id,
      headSha: films.headSha,
      repository: {
        githubId: repos.githubId,
        owner: repos.owner,
        name: repos.name,
      },
    })
    .from(films)
    .innerJoin(repos, eq(repos.id, films.repoId))
    .where(eq(films.id, filmId));
  if (!film) throw new Error(`Film ${filmId} does not exist.`);
  return film;
}

async function findPeriod(database: Database, filmId: string) {
  const [period] = await database
    .select({ start: min(commits.committedAt), end: max(commits.committedAt) })
    .from(filmCommits)
    .innerJoin(commits, eq(commits.id, filmCommits.commitId))
    .where(eq(filmCommits.filmId, filmId));
  if (!period?.start || !period.end) {
    throw new Error(`Film ${filmId} has no commits yet.`);
  }
  return { start: period.start, end: period.end };
}
