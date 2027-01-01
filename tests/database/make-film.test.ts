import { asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { FatalError, RetryableError } from "workflow";
import { db } from "@/db/client";
import { eras, filmCommits } from "@/db/schema";
import { fetchCommits, makeFilm } from "@/workflows/make-film";
import { fakeGitHub } from "../fakes/github";
import { history, readBeats, readFilm, withFilm } from "./made-up-film";

const FIRST_PAGE = { cursor: null, stored: 0, pageSize: 100 };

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

test("a film goes from queued to ready, and a repeat changes nothing", () =>
  withFilm(-300, async (filmId) => {
    fakeGitHub(...history, ...history);

    await makeFilm(filmId);
    const firstEras = await db.select().from(eras).where(eq(eras.filmId, filmId));
    const firstBeats = await readBeats(filmId);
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
    expect(firstBeats.length).toBeGreaterThan(2);
    expect(await readBeats(filmId)).toEqual(firstBeats);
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
