import type { History, HistoryCommit, HistoryRelease } from "@/history/types";

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
// Up to half a year, months would be too coarse to show any change.
const WEEKLY_UP_TO_MS = 183 * DAY_MS;

const MIN_GAP_DAYS = 30;
const MIN_GAP_SHARE = 0.05;

const MIN_LARGE_DELETION = 500;
const MIN_LARGE_DELETION_SHARE = 0.2;
const MIN_LARGE_DELETION_WITHOUT_SHARE = 10_000;
// Fewer files usually means a lockfile or generated code, not a real clear-out.
const MIN_LARGE_DELETION_FILES = 5;

const MIN_REVERTS = 3;
const REVERT_WINDOW_MS = 14 * DAY_MS;

export type Period = {
  startsAt: Date;
  commits: number;
  additions: number;
  deletions: number;
  contributors: number;
  /** Null when older history is missing, because nobody can be called new. */
  newContributors: number | null;
};

export type Gap = { from: Date; to: Date; days: number; endedBy: string };

export type Release = {
  tag: string;
  title: string | null;
  at: Date;
  isPrerelease: boolean;
  isMajor: boolean;
};

export type LargeDeletion = {
  sha: string;
  at: Date;
  additions: number;
  deletions: number;
  /** Part of the code removed, or null when the size before is unknown. */
  share: number | null;
};

export type RevertBurst = { from: Date; to: Date; count: number };

export type Signals = {
  /** Commits that count as activity, oldest first. */
  commits: HistoryCommit[];
  periods: Period[];
  gaps: Gap[];
  releases: Release[];
  largeDeletions: LargeDeletion[];
  revertBursts: RevertBurst[];
};

export function computeSignals(history: History): Signals {
  const commits = selectActivity(history.commits);

  return {
    commits,
    periods: computePeriods(commits, history.isTruncated),
    gaps: findGaps(commits),
    releases: describeReleases(history.releases),
    largeDeletions: findLargeDeletions(commits, history.isTruncated),
    revertBursts: findRevertBursts(commits),
  };
}

/** What counts as activity, oldest first: no bots and no merge commits. */
export function selectActivity(newestFirst: HistoryCommit[]) {
  const oldestFirst = newestFirst
    .toReversed()
    .sort((a, b) => a.committedAt.getTime() - b.committedAt.getTime());
  const byPeople = oldestFirst.filter(({ isBot, isMerge }) => !isBot && !isMerge);

  return byPeople.length > 0 ? byPeople : oldestFirst;
}

function computePeriods(commits: HistoryCommit[], isTruncated: boolean) {
  const seen = new Set<string>();

  return periodStarts(commits).map((startsAt, index, starts): Period => {
    const endsAt = starts[index + 1];
    const inPeriod = commits.filter(
      ({ committedAt }) =>
        committedAt >= startsAt && (endsAt === undefined || committedAt < endsAt),
    );
    const contributors = new Set(inPeriod.map((commit) => commit.authorKey));
    const newcomers = contributors.difference(seen);
    for (const key of newcomers) seen.add(key);

    return {
      startsAt,
      commits: inPeriod.length,
      additions: sum(inPeriod.map((commit) => commit.additions)),
      deletions: sum(inPeriod.map((commit) => commit.deletions)),
      contributors: contributors.size,
      newContributors: isTruncated ? null : newcomers.size,
    };
  });
}

function periodStarts(commits: HistoryCommit[]) {
  const first = commits[0]?.committedAt;
  const last = commits.at(-1)?.committedAt;
  if (!first || !last) return [];

  const isWeekly = last.getTime() - first.getTime() <= WEEKLY_UP_TO_MS;
  const startOf = (index: number) =>
    isWeekly
      ? new Date(startOfDay(first) + index * WEEK_MS)
      : new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + index));

  const starts: Date[] = [];
  for (let i = 0; startOf(i) <= last; i += 1) starts.push(startOf(i));
  return starts;
}

function findGaps(commits: HistoryCommit[]) {
  const minDays = Math.max(MIN_GAP_DAYS, MIN_GAP_SHARE * lifespanDays(commits));

  return commits.flatMap((commit, index): Gap[] => {
    const from = commits[index - 1]?.committedAt;
    if (!from) return [];
    const to = commit.committedAt;
    const days = Math.floor((to.getTime() - from.getTime()) / DAY_MS);
    return days >= minDays ? [{ from, to, days, endedBy: commit.sha }] : [];
  });
}

function describeReleases(releases: HistoryRelease[]) {
  return releases
    .map(({ tag, title, committedAt, isPrerelease }): Release => {
      const version = parseVersion(tag);
      const isPre = isPrerelease ?? version?.isPrerelease ?? false;
      return {
        tag,
        title,
        at: committedAt,
        isPrerelease: isPre,
        isMajor: !isPre && version?.isMajor === true,
      };
    })
    .sort(
      (a, b) => a.at.getTime() - b.at.getTime() || compareText(a.tag, b.tag),
    );
}

/** Reads versions such as `v1.2.3`, `1.0` and `package@2.0.0-rc.1`. */
function parseVersion(tag: string) {
  const match = /(?:^|[^\d.])(\d+)\.(\d+)(?:\.(\d+))?(-.+)?$/.exec(tag);
  if (!match) return null;
  const [, major, minor, patch = "0", suffix] = match;

  return {
    isPrerelease: suffix !== undefined,
    isMajor:
      suffix === undefined &&
      Number(major) > 0 &&
      Number(minor) === 0 &&
      Number(patch) === 0,
  };
}

function findLargeDeletions(commits: HistoryCommit[], isTruncated: boolean) {
  let size = 0;

  return commits.flatMap((commit): LargeDeletion[] => {
    const { sha, committedAt: at, additions, deletions, changedFiles } = commit;
    const share = isTruncated || size === 0 ? null : Math.min(1, deletions / size);
    size = Math.max(0, size + additions - deletions);

    const isLarge = isTruncated
      ? deletions >= MIN_LARGE_DELETION_WITHOUT_SHARE
      : deletions >= MIN_LARGE_DELETION &&
        share !== null &&
        share >= MIN_LARGE_DELETION_SHARE;
    const isSpread = (changedFiles ?? 0) >= MIN_LARGE_DELETION_FILES;

    return isLarge && isSpread ? [{ sha, at, additions, deletions, share }] : [];
  });
}

function findRevertBursts(commits: HistoryCommit[]) {
  const reverts = commits
    .filter(({ subject }) => /^revert(ed|s)?\b/i.test(subject))
    .map((commit) => commit.committedAt);
  const bursts: RevertBurst[] = [];
  let group: Date[] = [];

  for (const at of [...reverts, null]) {
    const previous = group.at(-1);
    const isClose =
      at !== null &&
      previous !== undefined &&
      at.getTime() - previous.getTime() <= REVERT_WINDOW_MS;
    if (!isClose) {
      const from = group[0];
      if (from && previous && group.length >= MIN_REVERTS) {
        bursts.push({ from, to: previous, count: group.length });
      }
      group = [];
    }
    if (at !== null) group.push(at);
  }
  return bursts;
}

export function lifespanDays(commits: HistoryCommit[]) {
  const first = commits[0]?.committedAt;
  const last = commits.at(-1)?.committedAt;
  return first && last ? (last.getTime() - first.getTime()) / DAY_MS : 0;
}

function startOfDay(date: Date) {
  return Math.floor(date.getTime() / DAY_MS) * DAY_MS;
}

function sum(numbers: number[]) {
  return numbers.reduce((total, number) => total + number, 0);
}

// Not `localeCompare`, whose order depends on the machine.
function compareText(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}
