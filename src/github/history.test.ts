import { afterEach, describe, expect, test, vi } from "vitest";
import {
  GitHubNotFoundError,
  GitHubRateLimitError,
  GitHubUnavailableError,
} from "@/github/client";
import {
  fetchCommitPage,
  fetchReleasePage,
  fetchTagPage,
} from "@/github/history";
import { fakeGitHub } from "../../tests/fakes/github";
import {
  commitNode,
  commitPage,
  releasePage,
  shaOf,
  tagPage,
} from "../../tests/fakes/history";

const repository = { githubId: 1, owner: "octo", name: "demo" };
const request = { repository, headSha: shaOf(9), cursor: null, pageSize: 100 };

function sentVariables(fetchMock: ReturnType<typeof fakeGitHub>) {
  return fetchMock.mock.calls.map(
    ([, init]) => JSON.parse(String(init?.body)).variables,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("commits", () => {
  test("are read from the pinned head commit", async () => {
    const fetchMock = fakeGitHub(
      commitPage([commitNode(9)], { next: "next-page", total: 2 }),
    );

    expect(await fetchCommitPage(request)).toEqual({
      commits: [
        {
          sha: shaOf(9),
          committedAt: new Date("2020-01-10T00:00:00Z"),
          subject: "Commit 9",
          additions: 9,
          deletions: 1,
          changedFiles: 1,
          isMerge: false,
          isBot: false,
          authorKey: expect.stringMatching(/^[0-9a-f]{32}$/),
        },
      ],
      nextCursor: "next-page",
      totalCommits: 2,
      pageSize: 100,
    });
    expect(sentVariables(fetchMock)).toEqual([
      { owner: "octo", name: "demo", headSha: shaOf(9), cursor: null, pageSize: 100 },
    ]);
  });

  test("keep only the first line of the message, without control characters", async () => {
    fakeGitHub(
      commitPage([
        commitNode(1, { message: "\n  Fix\u0000 it\r\n\r\nSigned-off-by: Ada <a@b.c>" }),
        commitNode(2, { message: "" }),
        commitNode(3, { message: "x".repeat(2_000) }),
      ]),
    );

    const { commits } = await fetchCommitPage(request);

    expect(commits.map((commit) => commit.subject)).toEqual([
      "Fix it",
      "",
      "x".repeat(500),
    ]);
  });

  test("hide email addresses in the subject, but keep package versions", async () => {
    fakeGitHub(
      commitPage([
        commitNode(1, { message: "Thanks <ada.l@mail.example.com> for lodash@4.17.x" }),
      ]),
    );

    const { commits } = await fetchCommitPage(request);

    expect(commits[0]?.subject).toBe("Thanks <[email]> for lodash@4.17.x");
  });

  test("mark merges and bots, and never expose names or emails", async () => {
    const bot = {
      name: "dependabot[bot]",
      email: "bot@example.com",
      user: { databaseId: 5, login: "dependabot[bot]" },
    };
    fakeGitHub(
      commitPage([
        commitNode(1, { parents: { totalCount: 2 } }),
        commitNode(2, { author: bot }),
        commitNode(3, { author: null }),
      ]),
    );

    const { commits } = await fetchCommitPage(request);

    expect(commits.map(({ isMerge, isBot }) => [isMerge, isBot])).toEqual([
      [true, false],
      [false, true],
      [false, false],
    ]);
    expect(JSON.stringify(commits)).not.toMatch(/example\.com|Ada|dependabot/);
  });

  test("come in smaller pages when GitHub times out", async () => {
    const timeout = { errors: [{ message: "Something went wrong while executing your query. This may be the result of a timeout" }] };
    const fetchMock = fakeGitHub(
      { status: 502, body: "<html>" },
      { body: timeout },
      commitPage([commitNode(1)]),
    );

    expect(await fetchCommitPage(request)).toMatchObject({ pageSize: 25 });
    expect(sentVariables(fetchMock).map((sent) => sent.pageSize)).toEqual([
      100, 50, 25,
    ]);
  });

  test("give up when even the smallest page times out", async () => {
    const fetchMock = fakeGitHub(
      ...Array.from({ length: 10 }, () => ({ status: 504, body: "" })),
    );

    await expect(fetchCommitPage(request)).rejects.toBeInstanceOf(
      GitHubUnavailableError,
    );
    expect(fetchMock.mock.calls.length).toBeLessThan(10);
  });

  test("do not retry when the rate limit is reached", async () => {
    const fetchMock = fakeGitHub({ status: 429, body: "" });

    await expect(fetchCommitPage(request)).rejects.toBeInstanceOf(
      GitHubRateLimitError,
    );
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  test("fail clearly when the head commit no longer exists", async () => {
    fakeGitHub({ body: { data: { repository: { object: null } } } });

    await expect(fetchCommitPage(request)).rejects.toBeInstanceOf(
      GitHubNotFoundError,
    );
  });
});

test("tags use the date of the commit they point to", async () => {
  const committedDate = "2020-01-01T00:00:00Z";
  fakeGitHub(
    tagPage(
      [
        { name: "v2", target: { committedDate } },
        { name: "v1", target: { target: { committedDate } } },
        { name: "a-file", target: {} },
        { name: "signed-file", target: { target: {} } },
      ],
      "more",
    ),
  );

  expect(await fetchTagPage({ repository, cursor: null })).toEqual({
    tags: [
      { tag: "v2", committedAt: new Date(committedDate) },
      { tag: "v1", committedAt: new Date(committedDate) },
    ],
    nextCursor: "more",
  });
});

test("releases skip drafts and empty titles", async () => {
  const createdAt = "2020-01-01T00:00:00Z";
  const release = { createdAt, isDraft: false, isPrerelease: false };
  fakeGitHub(
    releasePage([
      { ...release, tagName: "v2", name: "Second", isPrerelease: true },
      { ...release, tagName: "v1", name: " " },
      { ...release, tagName: "v3", name: "Draft", isDraft: true },
    ]),
  );

  expect(await fetchReleasePage({ repository, cursor: null })).toEqual({
    releases: [
      { tag: "v2", title: "Second", isPrerelease: true, createdAt: new Date(createdAt) },
      { tag: "v1", title: null, isPrerelease: false, createdAt: new Date(createdAt) },
    ],
    nextCursor: null,
  });
});
