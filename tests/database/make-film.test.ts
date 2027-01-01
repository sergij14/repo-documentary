import { asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { FatalError, RetryableError } from "workflow";
import { db } from "@/db/client";
import { eras, filmCommits, films } from "@/db/schema";
import { findOrCreateFilm } from "@/films/create-film";
import { fetchCommits, makeFilm } from "@/workflows/make-film";
import { fakeGitHub } from "../fakes/github";
import {
  commitNode,
  commitPage,
  releasePage,
  shaOf,
  tagPage,
} from "../fakes/history";
import { withTemporaryRepository } from "./temporary-repository";

const FIRST_PAGE = { cursor: null, stored: 0, pageSize: 100 };

// Without the workflow compiler, steps run as plain functions, one after another.
const history = [
  commitPage(
    [30, 29, 28, 27, 26, 25].map((day) => commitNode(day)),
    { next: "p2", total: 12 },
  ),
  commitPage(
    [6, 5, 4, 3, 2, 1].map((day) => commitNode(day)),
    { total: 12 },
  ),
  tagPage([{ name: "v1.0.0", target: { committedDate: commitNode(4).committedDate } }]),
  releasePage([]),
];

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await db.$client.end();
});

function withFilm(githubId: number, run: (filmId: string) => Promise<void>) {
  return withTemporaryRepository(githubId, async () => {
    const film = await findOrCreateFilm(db, {
      githubId,
      owner: "octo",
      name: "demo",
      defaultBranch: "main",
      headSha: shaOf(30),
    });
    await run(film.id);
  });
}

async function readFilm(filmId: string) {
  const [film] = await db.select().from(films).where(eq(films.id, filmId));
  return film;
}

test("a film goes from queued to ready, and a repeat changes nothing", () =>
  withFilm(-300, async (filmId) => {
    fakeGitHub(...history, ...history);

    await makeFilm(filmId);
    const firstEras = await db.select().from(eras).where(eq(eras.filmId, filmId));
    await makeFilm(filmId);

    expect(await readFilm(filmId)).toMatchObject({ status: "ready", error: null });
    expect(firstEras).toMatchObject([
      {
        position: 0,
        kind: "beginning",
        facts: {
          start: { reason: "first_commit" },
          commits: 12,
          releases: { majors: ["v1.0.0"] },
        },
      },
    ]);
    expect(
      await db
        .select()
        .from(eras)
        .where(eq(eras.filmId, filmId))
        .orderBy(asc(eras.position)),
    ).toEqual(firstEras);
    expect(await db.$count(filmCommits, eq(filmCommits.filmId, filmId))).toBe(12);
  }));

test("a vanished repository fails with a readable reason, and can be retried", () =>
  withFilm(-301, async (filmId) => {
    fakeGitHub(
      { body: { data: { repository: { object: null } } } },
      ...history,
    );

    await expect(makeFilm(filmId)).rejects.toBeInstanceOf(FatalError);
    expect(await readFilm(filmId)).toMatchObject({
      status: "failed",
      error: expect.stringContaining("Request the film again"),
    });

    await makeFilm(filmId);
    expect(await readFilm(filmId)).toMatchObject({ status: "ready", error: null });
  }));

test("an unexpected failure does not show its details to visitors", () =>
  withFilm(-302, async (filmId) => {
    fakeGitHub({ status: 401, body: { message: "Bad credentials" } });

    await expect(makeFilm(filmId)).rejects.toThrow();

    expect((await readFilm(filmId))?.error).toBe(
      "Something went wrong while making this film. Request it again to retry.",
    );
  }));

test("a rate limit pauses the step until GitHub allows more", () =>
  withFilm(-303, async (filmId) => {
    fakeGitHub({ status: 429, headers: { "retry-after": "600" }, body: "" });

    const error = await fetchCommits(filmId, FIRST_PAGE).catch(
      (reason: unknown) => reason,
    );

    expect(RetryableError.is(error)).toBe(true);
    expect(error).toMatchObject({ retryAfter: expect.any(Date) });
    const waitMs =
      error instanceof RetryableError ? error.retryAfter.getTime() - Date.now() : 0;
    expect(waitMs).toBeGreaterThan(590_000);
  }));
