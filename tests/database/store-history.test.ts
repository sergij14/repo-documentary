import { asc, eq } from "drizzle-orm";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { db } from "@/db/client";
import { commits, filmCommits, films, releases, repos } from "@/db/schema";
import {
  FIRST_COMMIT_PAGE,
  storeCommitPage,
  storeReleasePage,
  storeTagPage,
} from "@/films/store-history";
import { fakeGitHub } from "../fakes/github";
import {
  commitNode,
  commitPage,
  releasePage,
  shaOf,
  tagPage,
} from "../fakes/history";
import { rolledBack, type Transaction } from "./rolled-back";

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await db.$client.end();
});

async function addRepo(tx: Transaction) {
  const [repo] = await tx
    .insert(repos)
    .values({ githubId: -100, owner: "octo", name: "demo", defaultBranch: "main" })
    .returning();
  if (!repo) throw new Error("No repo");
  return repo.id;
}

async function addFilm(tx: Transaction, repoId: number, head: number) {
  const [film] = await tx
    .insert(films)
    .values({ repoId, headSha: shaOf(head), pipelineVersion: 1 })
    .returning();
  if (!film) throw new Error("No film");
  return film.id;
}

async function storedShas(tx: Transaction, filmId: string) {
  const rows = await tx
    .select({ position: filmCommits.position, sha: commits.sha })
    .from(filmCommits)
    .innerJoin(commits, eq(commits.id, filmCommits.commitId))
    .where(eq(filmCommits.filmId, filmId))
    .orderBy(asc(filmCommits.position));
  expect(rows.map((row) => row.position)).toEqual(rows.map((_, i) => i));
  return rows.map((row) => row.sha);
}

test("stores history page by page, newest first", () =>
  rolledBack(async (tx) => {
    const filmId = await addFilm(tx, await addRepo(tx), 4);
    const fetchMock = fakeGitHub(
      commitPage([commitNode(4), commitNode(3)], { next: "p2", total: 3 }),
      commitPage([commitNode(2)], { total: 3 }),
    );

    const first = await storeCommitPage(tx, filmId, FIRST_COMMIT_PAGE);
    expect(first).toEqual({ cursor: "p2", stored: 2, pageSize: 100 });
    if (!first) throw new Error("Expected a second page");
    expect(await storeCommitPage(tx, filmId, first)).toBeNull();

    expect(await storedShas(tx, filmId)).toEqual([4, 3, 2].map(shaOf));
    expect(String(fetchMock.mock.calls[1]?.[1]?.body)).toContain('"cursor":"p2"');
    const [film] = await tx.select().from(films).where(eq(films.id, filmId));
    expect(film).toMatchObject({
      totalCommits: 3,
      progressDone: 3,
      progressTotal: 3,
    });
  }));

test("repeating a page changes nothing", () =>
  rolledBack(async (tx) => {
    const repoId = await addRepo(tx);
    const filmId = await addFilm(tx, repoId, 2);
    const page = commitPage([commitNode(2), commitNode(1)]);
    fakeGitHub(page, page);

    await storeCommitPage(tx, filmId, FIRST_COMMIT_PAGE);
    await storeCommitPage(tx, filmId, FIRST_COMMIT_PAGE);

    expect(await storedShas(tx, filmId)).toEqual([2, 1].map(shaOf));
    expect(await tx.$count(commits, eq(commits.repoId, repoId))).toBe(2);
  }));

test("stops at the newest 5,000 commits", () =>
  rolledBack(async (tx) => {
    const filmId = await addFilm(tx, await addRepo(tx), 2);
    const fetchMock = fakeGitHub(
      commitPage([commitNode(2), commitNode(1)], { next: "more", total: 9_000 }),
    );

    const next = await storeCommitPage(tx, filmId, {
      cursor: "late",
      stored: 4_998,
      pageSize: 100,
    });

    expect(next).toBeNull();
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toContain('"pageSize":2');
  }));

test("a film after a force-push leaves out the removed commits", () =>
  rolledBack(async (tx) => {
    const repoId = await addRepo(tx);
    const before = await addFilm(tx, repoId, 3);
    const after = await addFilm(tx, repoId, 5);
    fakeGitHub(
      commitPage([commitNode(3), commitNode(2), commitNode(1)]),
      commitPage([commitNode(5), commitNode(1)]),
    );

    await storeCommitPage(tx, before, FIRST_COMMIT_PAGE);
    await storeCommitPage(tx, after, FIRST_COMMIT_PAGE);

    expect(await storedShas(tx, before)).toEqual([3, 2, 1].map(shaOf));
    expect(await storedShas(tx, after)).toEqual([5, 1].map(shaOf));
    expect(await tx.$count(commits, eq(commits.repoId, repoId))).toBe(4);
  }));

test("keeps tags from the covered period and adds release details", () =>
  rolledBack(async (tx) => {
    const filmId = await addFilm(tx, await addRepo(tx), 9);
    const tag = (name: string, day: number) => ({
      name,
      target: { committedDate: commitNode(day).committedDate },
    });
    const release = { isDraft: false, createdAt: commitNode(6).committedDate };
    const tags = tagPage([tag("after-head", 10), tag("v2", 6), tag("v1", 5)], "t2");
    const details = releasePage([
      { ...release, tagName: "v2", name: "Second", isPrerelease: true },
      { ...release, tagName: "unknown", name: "Lost", isPrerelease: false },
    ]);
    const fetchMock = fakeGitHub(
      commitPage([commitNode(9), commitNode(5)]),
      tags,
      tagPage([tag("v0", 1)], "t3"),
      details,
      tags,
      details,
    );

    await storeCommitPage(tx, filmId, FIRST_COMMIT_PAGE);
    expect(await storeTagPage(tx, filmId, null)).toBe("t2");
    // A whole page older than the film ends the search.
    expect(await storeTagPage(tx, filmId, "t2")).toBeNull();
    expect(await storeReleasePage(tx, filmId, null)).toBeNull();
    // Repeated steps change nothing.
    await storeTagPage(tx, filmId, null);
    await storeReleasePage(tx, filmId, null);

    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(
      await tx
        .select()
        .from(releases)
        .where(eq(releases.filmId, filmId))
        .orderBy(asc(releases.tag)),
    ).toEqual([
      { filmId, tag: "v1", committedAt: new Date("2020-01-06T00:00:00Z"), title: null, isPrerelease: null },
      { filmId, tag: "v2", committedAt: new Date("2020-01-07T00:00:00Z"), title: "Second", isPrerelease: true },
    ]);
  }));
