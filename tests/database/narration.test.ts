import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db/client";
import { makeFilm } from "@/workflows/make-film";
import { fakeGitHub } from "../fakes/github";
import { shaOf } from "../fakes/history";
import { fakeClaude } from "../fakes/model";
import { history, readBeats, readFilm, withFilm } from "./made-up-film";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await db.$client.end();
});

const scene = {
  title: "The First Steps",
  beats: [
    { text: "The first commit lands.", commits: ["c1"] },
    { text: "More follow.", commits: ["c2", "c12"] },
  ],
};
const filmText = { title: "Small Steps", closingLine: "The commits rest." };
const isFilmPrompt = (prompt: string) => prompt.includes("<film>");

test("narration is saved with the commits it cites, and paid for once", () =>
  withFilm(-304, async (filmId) => {
    fakeGitHub(...history, ...history);
    const requests = fakeClaude((prompt) =>
      isFilmPrompt(prompt) ? filmText : scene,
    );

    await makeFilm(filmId);
    await makeFilm(filmId);

    expect(requests).toHaveLength(2);
    expect(await readFilm(filmId)).toMatchObject({ status: "ready", ...filmText });
    const expected = { title: "The First Steps", source: "model" };
    expect(await readBeats(filmId)).toEqual([
      { ...expected, text: "The first commit lands.", sha: shaOf(1) },
      { ...expected, text: "More follow.", sha: shaOf(2) },
      { ...expected, text: "More follow.", sha: shaOf(30) },
    ]);
  }));

test.each([
  ["invents commits", -305, () => ({ ...scene, beats: [{ text: "It grows.", commits: ["c99"] }] })],
  ["is overloaded", -306, () => new Response("{}", { status: 529 })],
  ["rejects the key", -307, () => new Response("{}", { status: 401 })],
])("a film is still finished when the model %s", (_, githubId, answer) =>
  withFilm(githubId, async (filmId) => {
    fakeGitHub(...history);
    fakeClaude(answer);

    await makeFilm(filmId);

    expect(await readFilm(filmId)).toMatchObject({
      status: "ready",
      title: "The History of demo",
    });
    const [first] = await readBeats(filmId);
    expect(first).toMatchObject({ source: "fallback", sha: shaOf(1) });
  }),
);
