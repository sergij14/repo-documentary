import { afterEach, expect, test, vi } from "vitest";
import { GitHubRateLimitError } from "@/github/client";
import { lookUpRepository } from "@/github/repository";
import { fakeGitHub } from "../../tests/fakes/github";

const HEAD = "a".repeat(40);

function repositoryBody(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      repository: {
        fullDatabaseId: "70107786",
        name: "next.js",
        owner: { login: "vercel" },
        isPrivate: false,
        defaultBranchRef: { name: "canary", target: { oid: HEAD } },
        ...overrides,
      },
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test("finds a public repository and pins its head commit", async () => {
  const fetchMock = fakeGitHub({ body: repositoryBody() });

  expect(await lookUpRepository({ owner: "vercel", name: "next.js" })).toEqual({
    status: "found",
    repository: {
      githubId: 70107786,
      owner: "vercel",
      name: "next.js",
      defaultBranch: "canary",
      headSha: HEAD,
    },
  });
  expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
    variables: { owner: "vercel", name: "next.js" },
  });
});

test("uses the current name of a renamed repository", async () => {
  fakeGitHub({ body: repositoryBody({ owner: { login: "vercel" } }) });

  const result = await lookUpRepository({ owner: "zeit", name: "next.js" });

  expect(result).toMatchObject({ repository: { owner: "vercel" } });
});

test("reports a missing repository", async () => {
  fakeGitHub({
    body: {
      data: { repository: null },
      errors: [{ type: "NOT_FOUND", message: "Could not resolve" }],
    },
  });

  expect(await lookUpRepository({ owner: "no", name: "no" })).toEqual({
    status: "not_found",
  });
});

test("rejects a private repository, even if the token can read it", async () => {
  fakeGitHub({ body: repositoryBody({ isPrivate: true }) });

  expect(await lookUpRepository({ owner: "a", name: "b" })).toEqual({
    status: "private",
  });
});

test("reports a repository without commits", async () => {
  fakeGitHub({ body: repositoryBody({ defaultBranchRef: null }) });

  expect(await lookUpRepository({ owner: "a", name: "b" })).toEqual({
    status: "empty",
  });
});

test("passes rate limits on to the caller", async () => {
  fakeGitHub({ status: 429, body: "" });

  await expect(
    lookUpRepository({ owner: "a", name: "b" }),
  ).rejects.toBeInstanceOf(GitHubRateLimitError);
});
