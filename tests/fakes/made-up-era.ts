import type { Era, EraFacts } from "@/history/eras";
import { onDay } from "./made-up-history";

export function madeUpFacts(overrides: Partial<EraFacts> = {}): EraFacts {
  return {
    start: { reason: "first_commit" },
    days: 100,
    commits: 50,
    commitsPerMonth: 15.2,
    shareOfAllCommits: 40,
    contributors: 3,
    newContributors: 3,
    additions: 12_345,
    deletions: 678,
    reverts: 0,
    releases: { count: 0, prereleases: 0, first: null, last: null, majors: [] },
    longestGap: null,
    largestDeletion: null,
    ...overrides,
  };
}

export function madeUpEra(facts: Partial<EraFacts> = {}): Era {
  return {
    startsAt: onDay(0),
    endsAt: onDay(99),
    kind: "beginning",
    facts: madeUpFacts(facts),
  };
}
