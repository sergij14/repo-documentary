import type { History, HistoryCommit, HistoryRelease } from "@/history/types";

const DAY_MS = 86_400_000;

/** Day 0 is 1 January 2020. */
export const onDay = (day: number) =>
  new Date(Date.UTC(2020, 0, 1) + day * DAY_MS);

let nextSha = 0;

export function commit(
  day: number,
  overrides: Partial<HistoryCommit> = {},
): HistoryCommit {
  nextSha += 1;
  return {
    sha: nextSha.toString(16).padStart(40, "0"),
    committedAt: onDay(day),
    subject: "Change something",
    additions: 10,
    deletions: 2,
    changedFiles: 1,
    isMerge: false,
    isBot: false,
    authorKey: "ada",
    ...overrides,
  };
}

/** One commit every `step` days, from `from` up to but not including `to`. */
export function commitsBetween(
  from: number,
  to: number,
  step = 1,
  overrides: Partial<HistoryCommit> = {},
) {
  const days: number[] = [];
  for (let day = from; day < to; day += step) days.push(day);
  return days.map((day) => commit(day, overrides));
}

export function release(
  day: number,
  tag: string,
  isPrerelease: boolean | null = null,
): HistoryRelease {
  return { tag, committedAt: onDay(day), title: null, isPrerelease };
}

/** Takes commits oldest first, because that is easier to write in a test. */
export function historyOf(
  commits: HistoryCommit[],
  { releases = [], isTruncated = false }: Partial<History> = {},
): History {
  return { commits: commits.toReversed(), releases, isTruncated };
}
