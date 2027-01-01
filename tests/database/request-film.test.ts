import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { db } from "@/db/client";
import { requestFilm } from "@/films/request-film";
import { fakeGitHub } from "../fakes/github";
import { shaOf } from "../fakes/history";
import { rolledBack } from "./rolled-back";

const found = {
  fullDatabaseId: "1",
  name: "demo",
  owner: { login: "octo" },
  isPrivate: false,
  defaultBranchRef: { name: "main", target: { oid: shaOf(1) } },
};
const answer = (repository: unknown) => ({ body: { data: { repository } } });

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

test("accepts a public repository and uses GitHub's spelling", () =>
  rolledBack(async (tx) => {
    fakeGitHub(answer(found));

    expect(await requestFilm(tx, "github.com/OCTO/Demo")).toMatchObject({
      status: "accepted",
      owner: "octo",
      name: "demo",
      film: { isNew: true, status: "queued" },
    });
  }));

test("does not ask GitHub about input that is not a repository", () =>
  rolledBack(async (tx) => {
    const fetchMock = fakeGitHub();

    expect(await requestFilm(tx, "https://evil.com/a/b")).toEqual({
      status: "invalid_input",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  }));

test.each([
  ["not_found", { body: { data: { repository: null }, errors: [{ type: "NOT_FOUND", message: "" }] } }],
  ["private", answer({ ...found, isPrivate: true })],
  ["empty", answer({ ...found, defaultBranchRef: null })],
])("reports %s", (status, response) =>
  rolledBack(async (tx) => {
    fakeGitHub(response);

    expect(await requestFilm(tx, "octo/demo")).toEqual({ status });
  }),
);

test("says when to return after a GitHub rate limit", () =>
  rolledBack(async (tx) => {
    fakeGitHub({ status: 429, headers: { "retry-after": "90" }, body: "" });

    const result = await requestFilm(tx, "octo/demo");

    expect(result).toEqual({
      status: "github_unavailable",
      retryAt: expect.any(Date),
    });
  }));

test("explains a GitHub outage without a time", () =>
  rolledBack(async (tx) => {
    fakeGitHub({ status: 502, body: "" });

    expect(await requestFilm(tx, "octo/demo")).toEqual({
      status: "github_unavailable",
      retryAt: null,
    });
    expect(console.error).toHaveBeenCalled();
  }));
