import { describe, expect, test } from "vitest";
import { computeSignals } from "@/history/signals";
import {
  commit,
  commitsBetween,
  historyOf,
  onDay,
  release,
} from "../../tests/fakes/made-up-history";

test("an empty history has no signals", () => {
  expect(computeSignals(historyOf([]))).toEqual({
    commits: [],
    periods: [],
    gaps: [],
    releases: [],
    largeDeletions: [],
    revertBursts: [],
  });
});

describe("counted commits", () => {
  test("leave out merges and bots, oldest first", () => {
    const first = commit(0);
    const last = commit(3);
    const signals = computeSignals(
      historyOf([
        first,
        commit(1, { isMerge: true }),
        commit(2, { isBot: true }),
        last,
      ]),
    );

    expect(signals.commits).toEqual([first, last]);
  });

  test("are all commits when nobody else took part", () => {
    const onlyBots = [commit(0, { isBot: true }), commit(1, { isBot: true })];

    expect(computeSignals(historyOf(onlyBots)).commits).toEqual(onlyBots);
  });
});

describe("periods", () => {
  test("are weeks in a young repository, including the empty ones", () => {
    const { periods } = computeSignals(
      historyOf([
        commit(0, { additions: 5, deletions: 1 }),
        commit(1, { additions: 7, deletions: 2, authorKey: "bob" }),
        commit(15),
      ]),
    );

    expect(periods).toMatchObject([
      {
        startsAt: onDay(0),
        commits: 2,
        additions: 12,
        deletions: 3,
        contributors: 2,
        newContributors: 2,
      },
      { startsAt: onDay(7), commits: 0, contributors: 0, newContributors: 0 },
      { startsAt: onDay(14), commits: 1, contributors: 1, newContributors: 0 },
    ]);
  });

  test("are calendar months in an older repository", () => {
    const { periods } = computeSignals(historyOf([commit(20), commit(400)]));

    expect(periods).toHaveLength(14);
    expect(periods[0]?.startsAt).toEqual(new Date("2020-01-01T00:00:00Z"));
    expect(periods[13]?.startsAt).toEqual(new Date("2021-02-01T00:00:00Z"));
  });

  test("do not claim who is new when older history is missing", () => {
    const { periods } = computeSignals(
      historyOf([commit(0)], { isTruncated: true }),
    );

    expect(periods[0]?.newContributors).toBeNull();
  });
});

describe("gaps", () => {
  test("are long silences between commits", () => {
    const before = commit(30);
    const after = commit(130);
    const { gaps } = computeSignals(
      historyOf([...commitsBetween(0, 30), before, after]),
    );

    expect(gaps).toEqual([
      { from: onDay(30), to: onDay(130), days: 100, endedBy: after.sha },
    ]);
  });

  test("have to be longer in a longer history", () => {
    const history = historyOf([
      ...commitsBetween(0, 1_000, 5),
      ...commitsBetween(1_060, 3_000, 5),
    ]);

    expect(computeSignals(history).gaps).toEqual([]);
  });

  test("are not broken by bots", () => {
    const { gaps } = computeSignals(
      historyOf([commit(0), commit(50, { isBot: true }), commit(100)]),
    );

    expect(gaps).toMatchObject([{ days: 100 }]);
  });
});

test("releases are in order, with prereleases and major versions marked", () => {
  const { releases } = computeSignals(
    historyOf([commit(0), commit(9)], {
      releases: [
        release(8, "v2.0.0"),
        release(7, "v2.0.0-rc.1"),
        release(6, "pkg@1.1.0"),
        release(5, "v1.0.0"),
        release(4, "v1.0.0-final", false),
        release(3, "0.1.0"),
        release(2, "v3.0.0", true),
        release(1, "nightly"),
      ],
    }),
  );

  expect(
    releases.map(({ tag, isPrerelease, isMajor }) => [tag, isPrerelease, isMajor]),
  ).toEqual([
    ["nightly", false, false],
    ["v3.0.0", true, false],
    ["0.1.0", false, false],
    ["v1.0.0-final", false, false],
    ["v1.0.0", false, true],
    ["pkg@1.1.0", false, false],
    ["v2.0.0-rc.1", true, false],
    ["v2.0.0", false, true],
  ]);
});

describe("large deletions", () => {
  const base = commit(0, { additions: 2_000, deletions: 0, changedFiles: 20 });

  test("remove much of the code at the time", () => {
    const cut = commit(5, { additions: 0, deletions: 900, changedFiles: 12 });

    expect(computeSignals(historyOf([base, cut])).largeDeletions).toEqual([
      { sha: cut.sha, at: onDay(5), additions: 0, deletions: 900, share: 0.45 },
    ]);
  });

  test.each([
    ["a small part", { deletions: 300, changedFiles: 12 }],
    ["a single generated file", { deletions: 1_900, changedFiles: 1 }],
    ["an unknown number of files", { deletions: 1_900, changedFiles: null }],
  ])("do not include %s", (_name, overrides) => {
    const history = historyOf([base, commit(5, overrides)]);

    expect(computeSignals(history).largeDeletions).toEqual([]);
  });

  test("have no share when the earlier size is unknown", () => {
    const cut = commit(5, { deletions: 12_000, changedFiles: 90 });
    const history = historyOf([base, cut], { isTruncated: true });

    expect(computeSignals(history).largeDeletions).toMatchObject([
      { deletions: 12_000, share: null },
    ]);
  });
});

test("revert bursts are several reverts close together", () => {
  const revert = { subject: 'Revert "Change something"' };
  const { revertBursts } = computeSignals(
    historyOf([
      commit(0, revert),
      commit(40, revert),
      commit(42, revert),
      commit(45, { subject: "reverted: old parser" }),
      commit(50, { subject: "Reverting is hard" }),
      commit(90, revert),
      commit(91, revert),
    ]),
  );

  expect(revertBursts).toEqual([{ from: onDay(40), to: onDay(45), count: 3 }]);
});

test("the same history always gives the same signals", () => {
  const history = historyOf(commitsBetween(0, 50), {
    releases: [release(9, "v1.0.0")],
  });
  const copy = structuredClone(history);

  expect(computeSignals(history)).toEqual(computeSignals(copy));
  expect(history).toEqual(copy);
});
