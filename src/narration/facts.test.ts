import { expect, test } from "vitest";
import type { EraStart } from "@/history/eras";
import { describeEra, formatDuration } from "@/narration/facts";
import { chooseShortlist } from "@/narration/shortlist";
import { madeUpEra } from "../../tests/fakes/made-up-era";
import { commitsBetween, onDay, release } from "../../tests/fakes/made-up-history";

const commits = commitsBetween(0, 10);
const releases = [release(3, "v1.0.0"), release(8, "v2.0.0")];
const thirdSha = commits[2]?.sha ?? "";

function describe(
  facts: Parameters<typeof madeUpEra>[0],
  place: Parameters<typeof describeEra>[2] = "middle",
) {
  const era = madeUpEra(facts);
  return describeEra(era, chooseShortlist(era.facts, commits, releases), place).join("\n");
}

test("states the dates, sizes and numbers of an era", () => {
  const text = describe({ newContributors: 1 });

  expect(text).toContain("Dates: 1 January 2020 to 9 April 2020, 100 days (about 3 months)");
  expect(text).toContain("Commits: 50, which is 40% of all commits in the film, 15.2 a month");
  expect(text).toContain("Contributors: 3, 1 of them new");
  expect(text).toContain("Lines: 12,345 added, 678 removed");
});

test("does not call everybody new at the beginning", () => {
  expect(describe({}, "first")).toContain("Contributors: 3\n");
});

test("says which commits show a fact", () => {
  const text = describe({
    releases: {
      count: 2,
      prereleases: 0,
      first: "v1.0.0",
      last: "v2.0.0",
      majors: ["v1.0.0", "v2.0.0"],
    },
    largestDeletion: { sha: thirdSha, deletions: 1_200, percent: 45 },
  });

  expect(text).toContain("Releases: 2, from v1.0.0 (c4) to v2.0.0 (c9)");
  expect(text).toContain("Major versions among them: v1.0.0 (c4), v2.0.0 (c9)");
  expect(text).toContain("1,200 lines in one commit (c3), 45% of the code at the time");
});

test.each<[EraStart, string]>([
  [{ reason: "return", quietDays: 800, sha: thirdSha }, "after 800 days (about 2 years) of silence (c3)"],
  [{ reason: "release", tag: "v2.0.0" }, "v2.0.0 (c9) is released"],
  [{ reason: "slower", commitsPerMonthBefore: 30.5, commitsPerMonthAfter: 2 }, "drops from 30.5 to 2 commits a month"],
  [{ reason: "even_split" }, "no particular event"],
])("explains why an era starts: %o", (start, expected) => {
  expect(describe({ start })).toContain(expected);
});

test("leaves out what did not happen", () => {
  const text = describe({
    longestGap: { days: 3, from: onDay(1).toISOString(), to: onDay(4).toISOString() },
  });

  expect(text).toContain("Releases: none");
  expect(text).not.toMatch(/reverted|silence|removal|Prereleases/);
});

test.each([
  [1, "1 day"],
  [40, "40 days"],
  [300, "300 days (about 10 months)"],
  [1_100, "1,100 days (about 3 years)"],
])("describes %i days", (days, expected) => {
  expect(formatDuration(days)).toBe(expected);
});
