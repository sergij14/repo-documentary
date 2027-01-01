import { eq } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { db } from "@/db/client";
import { isDatabaseReachable } from "@/db/health";
import {
  beatCommits,
  beats,
  commits,
  dailyUsage,
  eras,
  films,
  repos,
  scenes,
  visitorUsage,
} from "@/db/schema";
import { madeUpFacts } from "../fakes/made-up-era";
import {
  expectPostgresError,
  rolledBack,
  type Transaction,
} from "./rolled-back";

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";

// Values real data never uses: GitHub IDs are positive, and this day is long gone.
const GITHUB_ID = -1;
const DAY = "1970-01-01";
const SHA = "a".repeat(40);
const START = new Date("2020-01-01T00:00:00Z");

afterAll(async () => {
  await db.$client.end();
});

function only<T>(rows: T[]): T {
  const [row] = rows;
  if (row === undefined || rows.length > 1) {
    throw new Error(`Expected one row, got ${rows.length}`);
  }
  return row;
}

async function addRepo(tx: Transaction, githubId = GITHUB_ID) {
  return only(
    await tx
      .insert(repos)
      .values({ githubId, owner: "octo", name: "demo", defaultBranch: "main" })
      .returning(),
  );
}

async function addFilm(
  tx: Transaction,
  repoId: number,
  { headSha = SHA, pipelineVersion = 1 } = {},
) {
  return only(
    await tx
      .insert(films)
      .values({ repoId, headSha, pipelineVersion })
      .returning(),
  );
}

async function addCommit(tx: Transaction, repoId: number) {
  return only(
    await tx
      .insert(commits)
      .values({
        repoId,
        sha: SHA,
        committedAt: START,
        subject: "Initial commit",
        additions: 10,
        deletions: 0,
        isMerge: false,
        isBot: false,
        authorKey: "test",
      })
      .returning(),
  );
}

async function addEra(tx: Transaction, filmId: string) {
  return only(
    await tx
      .insert(eras)
      .values({
        filmId,
        position: 0,
        startsAt: START,
        endsAt: START,
        kind: "beginning",
        facts: madeUpFacts(),
      })
      .returning(),
  );
}

async function addScene(tx: Transaction, eraId: number) {
  return only(
    await tx
      .insert(scenes)
      .values({ eraId, title: "First light", source: "model" })
      .returning(),
  );
}

async function addBeat(tx: Transaction, sceneId: number) {
  return only(
    await tx
      .insert(beats)
      .values({ sceneId, position: 0, text: "A repository appears." })
      .returning(),
  );
}

async function addFullFilm(tx: Transaction) {
  const repo = await addRepo(tx);
  const film = await addFilm(tx, repo.id);
  const commit = await addCommit(tx, repo.id);
  const era = await addEra(tx, film.id);
  const scene = await addScene(tx, era.id);
  const beat = await addBeat(tx, scene.id);
  await tx.insert(beatCommits).values({ beatId: beat.id, commitId: commit.id });
  return { repo, film, commit, era, scene, beat };
}

test("the database is reachable", async () => {
  expect(await isDatabaseReachable()).toBe(true);
});

test("a GitHub repository is stored once", () =>
  rolledBack(async (tx) => {
    await addRepo(tx);

    await expectPostgresError(tx, UNIQUE_VIOLATION, (sp) => addRepo(sp));
  }));

test("one film per repository, head commit and pipeline version", () =>
  rolledBack(async (tx) => {
    const repo = await addRepo(tx);
    await addFilm(tx, repo.id);

    await expectPostgresError(tx, UNIQUE_VIOLATION, (sp) =>
      addFilm(sp, repo.id),
    );
    await addFilm(tx, repo.id, { pipelineVersion: 2 });
    await addFilm(tx, repo.id, { headSha: "b".repeat(40) });

    expect(await tx.$count(films, eq(films.repoId, repo.id))).toBe(3);
  }));

test("a commit is stored once per repository", () =>
  rolledBack(async (tx) => {
    const repo = await addRepo(tx);
    const fork = await addRepo(tx, GITHUB_ID - 1);
    await addCommit(tx, repo.id);
    await addCommit(tx, fork.id);

    await expectPostgresError(tx, UNIQUE_VIOLATION, (sp) =>
      addCommit(sp, repo.id),
    );
  }));

test("eras, scenes, beats and citations cannot be duplicated", () =>
  rolledBack(async (tx) => {
    const { film, era, scene, beat, commit } = await addFullFilm(tx);

    await expectPostgresError(tx, UNIQUE_VIOLATION, (sp) => addEra(sp, film.id));
    await expectPostgresError(tx, UNIQUE_VIOLATION, (sp) => addScene(sp, era.id));
    await expectPostgresError(tx, UNIQUE_VIOLATION, (sp) =>
      addBeat(sp, scene.id),
    );
    await expectPostgresError(tx, UNIQUE_VIOLATION, (sp) =>
      sp.insert(beatCommits).values({ beatId: beat.id, commitId: commit.id }),
    );
  }));

test("usage has one row per day, and per visitor and day", () =>
  rolledBack(async (tx) => {
    const visitor = { day: DAY, visitorHash: "test" };
    await tx.insert(dailyUsage).values({ day: DAY });
    await tx.insert(visitorUsage).values(visitor);

    await expectPostgresError(tx, UNIQUE_VIOLATION, (sp) =>
      sp.insert(dailyUsage).values({ day: DAY }),
    );
    await expectPostgresError(tx, UNIQUE_VIOLATION, (sp) =>
      sp.insert(visitorUsage).values(visitor),
    );
  }));

test("films start queued, with no cost", () =>
  rolledBack(async (tx) => {
    const repo = await addRepo(tx);

    expect(await addFilm(tx, repo.id)).toMatchObject({
      status: "queued",
      costMicroUsd: 0,
      error: null,
    });
  }));

test("a film cannot fail without a readable reason", () =>
  rolledBack(async (tx) => {
    const repo = await addRepo(tx);
    const film = await addFilm(tx, repo.id);

    await expectPostgresError(tx, CHECK_VIOLATION, (sp) =>
      sp.update(films).set({ status: "failed" }).where(eq(films.id, film.id)),
    );
  }));

test("daily usage cannot go below zero", () =>
  rolledBack(async (tx) => {
    await expectPostgresError(tx, CHECK_VIOLATION, (sp) =>
      sp.insert(dailyUsage).values({ day: DAY, reservedMicroUsd: -1 }),
    );
  }));

test("deleting a film removes its story but keeps the commits", () =>
  rolledBack(async (tx) => {
    const { film, era, scene, beat, commit } = await addFullFilm(tx);

    await tx.delete(films).where(eq(films.id, film.id));

    expect(await tx.$count(eras, eq(eras.id, era.id))).toBe(0);
    expect(await tx.$count(scenes, eq(scenes.id, scene.id))).toBe(0);
    expect(await tx.$count(beats, eq(beats.id, beat.id))).toBe(0);
    expect(
      await tx.$count(beatCommits, eq(beatCommits.beatId, beat.id)),
    ).toBe(0);
    expect(await tx.$count(commits, eq(commits.id, commit.id))).toBe(1);
  }));

test("a commit cited by a film cannot be deleted", () =>
  rolledBack(async (tx) => {
    const { commit } = await addFullFilm(tx);

    await expectPostgresError(tx, FOREIGN_KEY_VIOLATION, (sp) =>
      sp.delete(commits).where(eq(commits.id, commit.id)),
    );
  }));
