import { describe, expect, test } from "vitest";
import { detectEras } from "@/history/eras";
import {
  commit,
  commitsBetween,
  historyOf,
  onDay,
  release,
} from "../../tests/fakes/made-up-history";
import { loadHistory } from "../../tests/fixtures/load";

const startsOf = (history: Parameters<typeof detectEras>[0]) =>
  detectEras(history).map((era) => era.facts.start);

describe("small histories", () => {
  test("without commits have no eras", () => {
    expect(detectEras(historyOf([]))).toEqual([]);
  });

  test("with a few commits are one beginning", () => {
    const eras = detectEras(historyOf(commitsBetween(0, 5)));

    expect(eras).toMatchObject([
      {
        kind: "beginning",
        startsAt: onDay(0),
        endsAt: onDay(4),
        facts: { start: { reason: "first_commit" }, commits: 5 },
      },
    ]);
  });

  test("made in a single moment are still one era", () => {
    const sameTime = Array.from({ length: 50 }, () => commit(0));

    expect(detectEras(historyOf(sameTime))).toHaveLength(1);
  });
});

describe("turning points", () => {
  test("a return after a long silence", () => {
    const back = commit(500);
    const history = historyOf([
      ...commitsBetween(0, 200, 4),
      back,
      ...commitsBetween(501, 700, 4),
    ]);

    expect(startsOf(history)).toContainEqual({
      reason: "return",
      quietDays: 304,
      sha: back.sha,
    });
  });

  test("a major release", () => {
    const history = historyOf(commitsBetween(0, 600, 3), {
      releases: [release(300, "v2.0.0"), release(150, "v1.4.0")],
    });

    expect(startsOf(history)).toContainEqual({ reason: "release", tag: "v2.0.0" });
  });

  test("a rewrite", () => {
    const rewrite = commit(300, {
      additions: 4_000,
      deletions: 3_000,
      changedFiles: 80,
    });
    const eras = detectEras(
      historyOf([
        commit(0, { additions: 4_000, changedFiles: 50 }),
        ...commitsBetween(1, 300, 3),
        rewrite,
        ...commitsBetween(301, 600, 3),
      ]),
    );

    expect(eras.find((era) => era.kind === "rewrite")).toMatchObject({
      startsAt: onDay(300),
      facts: { start: { reason: "rewrite", sha: rewrite.sha } },
    });
  });

  test.each([
    ["rewrite", { additions: 4_000, deletions: 3_000 }],
    ["large_replacement", { additions: 1_500, deletions: 1_500 }],
    ["clear_out", { additions: 100, deletions: 3_000 }],
  ])("a %s is named by how much code it replaces", (reason, size) => {
    const change = commit(300, { ...size, changedFiles: 80 });
    const history = historyOf([
      commit(0, { additions: 4_000, changedFiles: 50 }),
      ...commitsBetween(1, 300, 3),
      change,
      ...commitsBetween(301, 600, 3),
    ]);

    expect(startsOf(history)).toContainEqual({ reason, sha: change.sha });
  });

  test("a clear change of pace, up and down", () => {
    const eras = detectEras(
      historyOf([
        ...commitsBetween(0, 365, 15),
        ...commitsBetween(366, 731, 1),
        ...commitsBetween(732, 1_100, 15),
      ]),
    );

    expect(eras.map((era) => [era.kind, era.facts.start.reason])).toEqual([
      ["beginning", "first_commit"],
      ["busy", "faster"],
      ["quiet", "slower"],
    ]);
  });

  test("a silence explains a new era better than the pace around it", () => {
    const history = historyOf([
      ...commitsBetween(0, 1_500, 2),
      ...commitsBetween(1_900, 3_000, 20),
    ]);

    const eras = detectEras(history);

    expect(eras.find((era) => era.startsAt >= onDay(1_900))).toMatchObject({
      startsAt: onDay(1_900),
      facts: { start: { reason: "return", quietDays: 402 } },
    });
  });

  test("a handful of commits is never a busy era", () => {
    const eras = detectEras(
      historyOf([
        ...commitsBetween(0, 800, 10),
        ...commitsBetween(1_200, 1_206),
        ...commitsBetween(1_500, 2_000, 10),
      ]),
    );

    expect(eras.find((era) => era.facts.commits === 6)?.kind).toBe("steady");
  });

  test("an era that starts slower is never called busy", () => {
    const eras = detectEras(
      historyOf([
        ...commitsBetween(0, 400, 40),
        ...commitsBetween(400, 700, 0.25),
        ...commitsBetween(700, 1_000, 1),
        ...commitsBetween(1_000, 3_000, 40),
      ]),
    );
    const slower = eras.filter((era) => era.facts.start.reason === "slower");

    expect(slower.length).toBeGreaterThan(0);
    expect(slower.map((era) => era.kind)).not.toContain("busy");
  });

  test("a long era is divided at its most central major release", () => {
    const history = historyOf(commitsBetween(0, 3_000, 3), {
      releases: Array.from({ length: 30 }, (_, i) =>
        release(i * 100, `v${i + 1}.0.0`),
      ),
    });
    const shares = detectEras(history).map((era) => era.facts.shareOfAllCommits);

    expect(Math.max(...shares)).toBeLessThanOrEqual(40);
  });

  test("random small ups and downs are not a change of pace", () => {
    const history = historyOf(
      commitsBetween(0, 1_000, 5).filter((_, i) => i % 7 !== 0),
    );

    expect(startsOf(history).map((start) => start.reason)).toEqual([
      "first_commit",
      "even_split",
      "even_split",
    ]);
  });
});

test("never claims a beginning when older history is missing", () => {
  const [first] = detectEras(
    historyOf(commitsBetween(0, 600, 3), { isTruncated: true }),
  );

  expect(first?.kind).not.toBe("beginning");
  expect(first?.facts).toMatchObject({
    start: { reason: "older_history_missing" },
    newContributors: null,
  });
});

test("facts describe the commits of their own era", () => {
  const history = historyOf(
    [
      commit(0, { additions: 1_000, deletions: 0, changedFiles: 9 }),
      commit(1, { authorKey: "bob" }),
      commit(2, { deletions: 600, changedFiles: 9 }),
      commit(50, { authorKey: "cy", subject: 'Revert "x"' }),
      commit(51, { isMerge: true }),
      commit(52, { isBot: true }),
    ],
    {
      releases: [
        release(1, "v1.0.0-rc.1"),
        release(2, "v1.0.0"),
        release(50, "v1.0.1"),
      ],
    },
  );

  expect(detectEras(history)[0]?.facts).toEqual({
    start: { reason: "first_commit" },
    days: 51,
    commits: 4,
    commitsPerMonth: 2.4,
    shareOfAllCommits: 100,
    contributors: 3,
    newContributors: 3,
    additions: 1_030,
    deletions: 604,
    reverts: 1,
    releases: { count: 2, prereleases: 1, first: "v1.0.0", last: "v1.0.1", majors: ["v1.0.0"] },
    longestGap: { days: 48, from: onDay(2).toISOString(), to: onDay(50).toISOString() },
    largestDeletion: { sha: history.commits[3]?.sha, deletions: 600, percent: 60 },
  });
});

const shapes = {
  steady: commitsBetween(0, 900, 2),
  bursty: [0, 200, 420, 700, 1_500].flatMap((day) =>
    commitsBetween(day, day + 20, 0.5),
  ),
  fading: Array.from({ length: 120 }, (_, i) => commit(i ** 1.6)),
  oneBigDay: [
    ...Array.from({ length: 200 }, () => commit(3)),
    ...commitsBetween(4, 300, 9),
  ],
};

describe.each(Object.entries(shapes))("a %s history", (_name, commits) => {
  const releases = Array.from({ length: 20 }, (_, i) =>
    release(i * 40, `v${i + 1}.0.0`),
  );
  const history = historyOf(commits, { releases });
  const eras = detectEras(history);

  test("has 3 to 8 eras", () => {
    expect(eras.length).toBeGreaterThanOrEqual(3);
    expect(eras.length).toBeLessThanOrEqual(8);
  });

  test("has every commit in exactly one era", () => {
    const owners = commits.map(
      ({ committedAt }) =>
        eras.filter((era) => era.startsAt <= committedAt && committedAt <= era.endsAt)
          .length,
    );

    expect(new Set(owners)).toEqual(new Set([1]));
    expect(eras.reduce((total, era) => total + era.facts.commits, 0)).toBe(
      commits.length,
    );
  });

  test("always gives the same result", () => {
    expect(detectEras(structuredClone(history))).toEqual(eras);
  });
});

// If these change on purpose, raise PIPELINE_VERSION so that films are remade.
test.each([
  [
    "chalk",
    [
      ["2013-08-03", "beginning", "first_commit"],
      ["2015-02-23", "busy", "release"],
      ["2016-02-21", "steady", "slower"],
      ["2017-05-21", "busy", "faster"],
      ["2019-11-09", "steady", "release"],
      ["2021-11-26", "quiet", "release"],
    ],
  ],
  [
    "left-pad",
    [
      ["2014-03-14", "beginning", "first_commit"],
      ["2015-05-20", "busy", "return"],
      ["2017-06-19", "steady", "return"],
      ["2018-11-14", "steady", "return"],
    ],
  ],
] as const)("the real history of %s keeps its eras", (name, expected) => {
  const eras = detectEras(loadHistory(name));

  expect(
    eras.map(({ startsAt, kind, facts }) => [
      startsAt.toISOString().slice(0, 10),
      kind,
      facts.start.reason,
    ]),
  ).toEqual(expected);
});
