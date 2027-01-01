import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import {
  GitHubError,
  GitHubNotFoundError,
  GitHubRateLimitError,
  GitHubUnavailableError,
  queryGitHub,
} from "@/github/client";
import { fakeGitHub, type FakeResponse } from "../../tests/fakes/github";

const NOW = new Date("2020-01-01T00:00:00Z");
const schema = z.object({ viewer: z.object({ login: z.string() }) });
const ask = () => queryGitHub("query { viewer { login } }", { a: 1 }, schema);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("sends the query and variables to GitHub and returns checked data", async () => {
  const fetchMock = fakeGitHub({ body: { data: { viewer: { login: "x" } } } });

  expect(await ask()).toEqual({ viewer: { login: "x" } });

  const [url, init] = fetchMock.mock.calls[0] ?? [];
  expect(url).toBe("https://api.github.com/graphql");
  expect(new Headers(init?.headers).get("authorization")).toBe(
    "Bearer test-github-token",
  );
  expect(JSON.parse(String(init?.body))).toEqual({
    query: "query { viewer { login } }",
    variables: { a: 1 },
  });
});

test("a last allowed request still succeeds", async () => {
  fakeGitHub({
    headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1577840000" },
    body: { data: { viewer: { login: "x" } } },
  });

  expect(await ask()).toEqual({ viewer: { login: "x" } });
});

describe("rate limits say when to try again", () => {
  test.each<{ name: string; response: FakeResponse; waitSeconds: number }>([
    {
      name: "primary limit, reported with status 200",
      response: {
        headers: {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(NOW.getTime() / 1000 + 900),
        },
        body: { errors: [{ type: "RATE_LIMITED", message: "Exceeded" }] },
      },
      waitSeconds: 900,
    },
    {
      name: "secondary limit with retry-after",
      response: {
        status: 403,
        headers: { "retry-after": "30", "x-ratelimit-remaining": "4000" },
        body: { message: "You have exceeded a secondary rate limit." },
      },
      waitSeconds: 30,
    },
    {
      name: "secondary limit without any hint",
      response: {
        body: { errors: [{ message: "You exceeded a secondary rate limit" }] },
      },
      waitSeconds: 60,
    },
    {
      name: "too many requests",
      response: { status: 429, body: "slow down" },
      waitSeconds: 60,
    },
  ])("$name", async ({ response, waitSeconds }) => {
    fakeGitHub(response);

    const error = await ask().catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(GitHubRateLimitError);
    expect(error).toMatchObject({
      retryAt: new Date(NOW.getTime() + waitSeconds * 1000),
    });
  });
});

describe("failures", () => {
  test("a missing object is its own error", async () => {
    fakeGitHub({
      body: {
        data: { repository: null },
        errors: [{ type: "NOT_FOUND", message: "Could not resolve" }],
      },
    });

    await expect(ask()).rejects.toBeInstanceOf(GitHubNotFoundError);
  });

  test.each([
    ["a rejected token", { status: 401, body: { message: "Bad credentials" } }],
    ["a gateway page", { status: 502, body: "<html>Bad gateway</html>" }],
    ["an unreadable success", { body: "<html>" }],
    ["data in the wrong shape", { body: { data: { viewer: null } } }],
    ["other query errors", { body: { errors: [{ message: "Nope" }] } }],
  ])("%s does not expose the token", async (_name, response) => {
    fakeGitHub(response);

    const error = await ask().catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(GitHubError);
    expect(error).not.toBeInstanceOf(GitHubRateLimitError);
    expect(String(error)).not.toContain("test-github-token");
  });

  test.each<[string, FakeResponse[]]>([
    ["a network failure", []],
    ["a gateway error", [{ status: 502, body: "<html>" }]],
    [
      "a query timeout",
      [{ body: { errors: [{ message: "This may be the result of a timeout" }] } }],
    ],
  ])("%s is worth trying again", async (_name, responses) => {
    fakeGitHub(...responses);

    await expect(ask()).rejects.toBeInstanceOf(GitHubUnavailableError);
  });
});
