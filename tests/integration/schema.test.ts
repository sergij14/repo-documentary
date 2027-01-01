import { migrate } from "drizzle-orm/node-postgres/migrator";
import { describe, expect, test } from "vitest";
import { db } from "@/db/client";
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

const UNIQUE_VIOLATION = { cause: { code: "23505" } };
const FOREIGN_KEY_VIOLATION = { cause: { code: "23503" } };
const CHECK_VIOLATION = { cause: { code: "23514" } };

function only<T>(rows: T[]): T {
  const [row] = rows;
  if (row === undefined || rows.length > 1) {
    throw new Error(`Expected one row, got ${rows.length}`);
  }
  return row;
}

async function addRepo(githubId = 1) {
  return only(
    await db
      .insert(repos)
      .values({ githubId, owner: "octo", name: "demo", defaultBranch: "main" })
      .returning(),
  );
}

async function addFilm(repoId: number, headSha = "a".repeat(40)) {
  return only(
    await db
      .insert(films)
      .values({ repoId, headSha, pipelineVersion: 1 })
      .returning(),
  );
}

async function addCommit(repoId: number, sha = "a".repeat(40)) {
  return only(
    await db
      .insert(commits)
      .values({
        repoId,
        sha,
        committedAt: new Date("2020-01-01T00:00:00Z"),
        subject: "Initial commit",
        additions: 10,
        deletions: 0,
        isMerge: false,
        isBot: false,
      })
      .returning(),
  );
}

async function addEra(filmId: string, position = 0) {
  return only(
    await db
      .insert(eras)
      .values({
        filmId,
        position,
        startsAt: new Date("2020-01-01T00:00:00Z"),
        endsAt: new Date("2020-06-01T00:00:00Z"),
        kind: "beginning",
        facts: { commitCount: 1 },
      })
      .returning(),
  );
}

async function addScene(eraId: number) {
  return only(
    await db
      .insert(scenes)
      .values({ eraId, title: "First light", source: "model" })
      .returning(),
  );
}

async function addBeat(sceneId: number, position = 0) {
  return only(
    await db
      .insert(beats)
      .values({ sceneId, position, text: "A repository appears." })
      .returning(),
  );
}

async function addFullFilm() {
  const repo = await addRepo();
  const film = await addFilm(repo.id);
  const commit = await addCommit(repo.id);
  const era = await addEra(film.id);
  const scene = await addScene(era.id);
  const beat = await addBeat(scene.id);
  await db.insert(beatCommits).values({ beatId: beat.id, commitId: commit.id });
  return { repo, film, commit, era, scene, beat };
}

describe("unique constraints", () => {
  test("a GitHub repository is stored once, even under a new name", async () => {
    await addRepo(42);

    await expect(
      db.insert(repos).values({
        githubId: 42,
        owner: "renamed",
        name: "renamed",
        defaultBranch: "main",
      }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  test("one film per repository, head commit and pipeline version", async () => {
    const repo = await addRepo();
    const film = await addFilm(repo.id);

    await expect(addFilm(repo.id, film.headSha)).rejects.toMatchObject(
      UNIQUE_VIOLATION,
    );
    await db
      .insert(films)
      .values({ repoId: repo.id, headSha: film.headSha, pipelineVersion: 2 });
    await addFilm(repo.id, "b".repeat(40));

    expect(await db.$count(films)).toBe(3);
  });

  test("a commit is stored once per repository", async () => {
    const first = await addRepo(1);
    const fork = await addRepo(2);
    await addCommit(first.id);
    await addCommit(fork.id);

    await expect(addCommit(first.id)).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  test("eras, scenes, beats and citations cannot be duplicated", async () => {
    const { film, era, scene, beat, commit } = await addFullFilm();

    await expect(addEra(film.id, era.position)).rejects.toMatchObject(
      UNIQUE_VIOLATION,
    );
    await expect(addScene(era.id)).rejects.toMatchObject(UNIQUE_VIOLATION);
    await expect(addBeat(scene.id, beat.position)).rejects.toMatchObject(
      UNIQUE_VIOLATION,
    );
    await expect(
      db.insert(beatCommits).values({ beatId: beat.id, commitId: commit.id }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  test("usage has one row per day, and per visitor and day", async () => {
    const day = "2020-01-01";
    await db.insert(dailyUsage).values({ day });
    await db.insert(visitorUsage).values({ day, visitorHash: "abc" });

    await expect(db.insert(dailyUsage).values({ day })).rejects.toMatchObject(
      UNIQUE_VIOLATION,
    );
    await expect(
      db.insert(visitorUsage).values({ day, visitorHash: "abc" }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
  });
});

describe("films", () => {
  test("start queued, with no cost", async () => {
    const repo = await addRepo();

    expect(await addFilm(repo.id)).toMatchObject({
      status: "queued",
      costMicroUsd: 0,
      error: null,
    });
  });

  test("cannot fail without a readable reason", async () => {
    const repo = await addRepo();

    await expect(
      db.insert(films).values({
        repoId: repo.id,
        headSha: "a".repeat(40),
        pipelineVersion: 1,
        status: "failed",
      }),
    ).rejects.toMatchObject(CHECK_VIOLATION);
  });
});

test("daily usage cannot go below zero", async () => {
  await expect(
    db.insert(dailyUsage).values({ day: "2020-01-01", reservedMicroUsd: -1 }),
  ).rejects.toMatchObject(CHECK_VIOLATION);
});

test("deleting a film removes its story but keeps the commits", async () => {
  await addFullFilm();

  await db.delete(films);

  expect(await db.$count(eras)).toBe(0);
  expect(await db.$count(scenes)).toBe(0);
  expect(await db.$count(beats)).toBe(0);
  expect(await db.$count(beatCommits)).toBe(0);
  expect(await db.$count(commits)).toBe(1);
});

test("a commit cited by a film cannot be deleted", async () => {
  await addFullFilm();

  await expect(db.delete(commits)).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
});

test("running migrations again keeps existing data", async () => {
  await addFullFilm();

  await migrate(db, { migrationsFolder: "src/db/migrations" });

  expect(await db.$count(films)).toBe(1);
});
