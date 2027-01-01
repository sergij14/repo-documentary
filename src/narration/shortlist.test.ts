import { expect, test } from "vitest";
import { chooseShortlist } from "@/narration/shortlist";
import { madeUpFacts } from "../../tests/fakes/made-up-era";
import { commit, commitsBetween, onDay, release } from "../../tests/fakes/made-up-history";

test("a small era is shown in full, labelled from oldest to newest", () => {
  const commits = commitsBetween(0, 5);

  const shortlist = chooseShortlist(madeUpFacts(), commits, []);

  expect(shortlist.map(({ label }) => label)).toEqual(["c1", "c2", "c3", "c4", "c5"]);
  expect(shortlist.map((each) => each.commit)).toEqual(commits);
});

test("a large era is limited to 40 commits from its whole length", () => {
  const commits = commitsBetween(0, 1_000);

  const shortlist = chooseShortlist(madeUpFacts(), commits, []);

  expect(shortlist).toHaveLength(40);
  const days = shortlist.map(({ commit }) => commits.indexOf(commit));
  const widestStep = Math.max(...days.slice(1).map((day, i) => day - (days[i] ?? 0)));
  expect(widestStep).toBeLessThan(60);
});

test("the commits behind the facts are always included", () => {
  const commits = commitsBetween(0, 1_000);
  const shaAt = (index: number) => commits[index]?.sha ?? "";
  const facts = madeUpFacts({
    start: { reason: "return", quietDays: 90, sha: shaAt(0) },
    largestDeletion: { sha: shaAt(333), deletions: 900, percent: 40 },
    longestGap: {
      days: 1,
      from: onDay(776).toISOString(),
      to: onDay(777).toISOString(),
    },
  });

  const shas = chooseShortlist(facts, commits, []).map(({ commit }) => commit.sha);

  for (const index of [0, 333, 776, 777, 999]) expect(shas).toContain(shaAt(index));
});

test("the largest changes are included", () => {
  const large = commit(500.5, { additions: 90_000 });
  const commits = [...commitsBetween(0, 501), large, ...commitsBetween(501, 1_000)];

  const shortlist = chooseShortlist(madeUpFacts(), commits, []);

  expect(shortlist.map(({ commit }) => commit)).toContain(large);
});

test("major releases win over minor ones when there are too many", () => {
  const releases = Array.from({ length: 100 }, (_, n) => release(n * 10, `v0.${n}.0`));
  const major = release(805, "v1.0.0");
  const facts = madeUpFacts({
    releases: {
      count: 101,
      prereleases: 0,
      first: "v0.0.0",
      last: "v0.99.0",
      majors: ["v1.0.0"],
    },
  });

  const shortlist = chooseShortlist(facts, commitsBetween(0, 1_000), [...releases, major]);

  expect(shortlist).toHaveLength(40);
  const tags = shortlist.flatMap((each) => each.tags);
  expect(tags).toEqual(expect.arrayContaining(["v0.0.0", "v1.0.0", "v0.99.0"]));
});

test("a tag on a commit that is not listed belongs to the commit before it", () => {
  const shortlist = chooseShortlist(
    madeUpFacts(),
    commitsBetween(0, 10),
    [release(4.5, "v1.0.0"), release(-3, "v0.1.0")],
  );

  expect(shortlist.filter(({ tags }) => tags.length > 0)).toMatchObject([
    { label: "c5", tags: ["v1.0.0"] },
  ]);
});

test("the same era always gives the same shortlist", () => {
  const commits = commitsBetween(0, 300);
  const choose = () => chooseShortlist(madeUpFacts(), commits, [release(9, "v1.0.0")]);

  expect(choose()).toEqual(choose());
});
