import {
  computeSignals,
  type LargeDeletion,
  lifespanDays,
  type Release,
  type Signals,
} from "@/history/signals";
import type { History, HistoryCommit } from "@/history/types";

const DAY_MS = 86_400_000;
const DAYS_PER_MONTH = 365.25 / 12;

const MIN_ERAS = 3;
const MAX_ERAS = 8;
// A small repository has too little to tell for three eras.
const COMMITS_PER_ERA = 10;
const MIN_ERA_COMMITS = 5;
const MIN_BUSY_COMMITS = 10;
const MIN_ERA_COMMIT_SHARE = 0.02;
const MIN_ERA_TIME_SHARE = 0.05;

// Weaker turning points are only used to reach the minimum number of eras, or
// to divide an era that would otherwise hold most of the story.
const STRONG_SCORE = 1;
const LONG_ERA_SHARE = 0.4;
// Some projects publish a major version every few months. Then each means less.
const MAJORS_WITH_FULL_WEIGHT = 6;
// How much a large deletion has to add back to count as replacing code.
const REPLACED_SHARE = 0.5;
// "Rewrite" is a strong word. Most large replacements are new tooling or formatting.
const REWRITE_SHARE = 0.5;

export type EraKind = "beginning" | "rewrite" | "busy" | "steady" | "quiet";

/** Why an era starts where it does. */
export type EraStart =
  | { reason: "first_commit" | "older_history_missing" | "even_split" }
  | { reason: "return"; quietDays: number; sha: string }
  | { reason: "release"; tag: string }
  | { reason: "rewrite" | "large_replacement" | "clear_out"; sha: string }
  | {
      reason: "faster" | "slower";
      commitsPerMonthBefore: number;
      commitsPerMonthAfter: number;
    };

export type EraFacts = {
  start: EraStart;
  days: number;
  commits: number;
  commitsPerMonth: number;
  /** In percent. */
  shareOfAllCommits: number;
  contributors: number;
  newContributors: number | null;
  additions: number;
  deletions: number;
  reverts: number;
  releases: {
    count: number;
    prereleases: number;
    first: string | null;
    last: string | null;
    majors: string[];
  };
  longestGap: { days: number; from: string; to: string } | null;
  largestDeletion: {
    sha: string;
    deletions: number;
    percent: number | null;
  } | null;
};

export type Era = {
  /** Dates of the first and last commit. Eras never share a moment. */
  startsAt: Date;
  endsAt: Date;
  kind: EraKind;
  facts: EraFacts;
};

type TurningPoint = {
  /** Position of the commit that opens the new era. */
  index: number;
  score: number;
  start: EraStart;
};

export function detectEras(history: History): Era[] {
  const signals = computeSignals(history);
  if (signals.commits.length === 0) return [];

  const opening: TurningPoint = {
    index: 0,
    score: 0,
    start: {
      reason: history.isTruncated ? "older_history_missing" : "first_commit",
    },
  };
  const points = [opening, ...chooseTurningPoints(signals)];
  return describeEras(signals, points, history.isTruncated);
}

function chooseTurningPoints(signals: Signals) {
  const { commits } = signals;
  const maxEras = clamp(Math.floor(commits.length / COMMITS_PER_ERA), 1, MAX_ERAS);
  const minEras = Math.min(MIN_ERAS, maxEras);
  const chosen: TurningPoint[] = [];

  const candidates = findTurningPoints(signals).sort(
    (a, b) => b.score - a.score || a.index - b.index,
  );
  for (const point of candidates) {
    const isNeeded = chosen.length + 1 < minEras;
    const isWelcome = point.score >= STRONG_SCORE && chosen.length + 1 < maxEras;
    if ((isNeeded || isWelcome) && leavesRoom(commits, chosen, point.index)) {
      chosen.push(point);
    }
  }

  while (chosen.length + 1 < minEras) {
    const split = findEvenSplit(commits, chosen);
    if (!split) break;
    chosen.push(split);
  }
  while (chosen.length + 1 < maxEras) {
    const divider = findLongEraDivider(commits, chosen, candidates);
    if (!divider) break;
    chosen.push(divider);
  }
  return chosen.sort((a, b) => a.index - b.index);
}

function findTurningPoints(signals: Signals): TurningPoint[] {
  const { commits, releases, gaps, largeDeletions } = signals;
  const lifespan = lifespanDays(commits);
  const majors = releases.filter((release) => release.isMajor);
  const majorWeight = Math.min(1, MAJORS_WITH_FULL_WEIGHT / majors.length);
  const indexOfSha = new Map(commits.map(({ sha }, index) => [sha, index]));

  return [
    ...gaps.map(({ days, endedBy }) => ({
      index: indexOfSha.get(endedBy) ?? 0,
      score: 1 + (4 * days) / lifespan,
      start: { reason: "return", quietDays: days, sha: endedBy } as const,
    })),
    ...majors.map(({ at, tag }) => ({
      index: commits.findIndex((commit) => commit.committedAt >= at),
      score: 1.4 * majorWeight,
      start: { reason: "release", tag } as const,
    })),
    ...largeDeletions.map((deletion) => ({
      index: indexOfSha.get(deletion.sha) ?? 0,
      score: 1 + (deletion.share ?? 0.5),
      start: {
        reason: describeDeletion(deletion),
        sha: deletion.sha,
      } as const,
    })),
    ...findPaceChanges(signals),
  ].filter(({ index }) => startsNewMoment(commits, index));
}

/** Compares the periods before and after each month or week. */
function findPaceChanges({ commits, periods, gaps }: Signals): TurningPoint[] {
  const width = clamp(Math.round(periods.length * 0.08), 2, 12);

  return periods.flatMap(({ startsAt }, position): TurningPoint[] => {
    const before = periods.slice(Math.max(0, position - width), position);
    const after = periods.slice(position, position + width);
    if (before.length < 2 || after.length < 2) return [];
    // A long silence nearby would look like a change of pace, but it is a
    // turning point of its own.
    const from = before[0]?.startsAt ?? startsAt;
    const until = periods[position + width]?.startsAt;
    const isNearGap = gaps.some(
      (gap) => gap.to > from && (until === undefined || gap.from < until),
    );
    if (isNearGap || periods[position]?.commits === 0) return [];

    const beforePace = average(before.map((period) => period.commits));
    const afterPace = average(after.map((period) => period.commits));
    if (!isClearChange(beforePace, afterPace, before.length, after.length)) {
      return [];
    }

    const perMonth = periodsPerMonth(periods);
    return [
      {
        index: commits.findIndex((commit) => commit.committedAt >= startsAt),
        score: Math.min(
          2.5,
          0.7 * Math.abs(Math.log2((afterPace + 0.5) / (beforePace + 0.5))),
        ),
        start: {
          reason: afterPace > beforePace ? "faster" : "slower",
          commitsPerMonthBefore: round(beforePace * perMonth),
          commitsPerMonthAfter: round(afterPace * perMonth),
        },
      },
    ];
  });
}

// Commit counts vary by chance. This asks for a difference chance rarely makes.
function isClearChange(
  before: number,
  after: number,
  periodsBefore: number,
  periodsAfter: number,
) {
  const spread = Math.sqrt(before / periodsBefore + after / periodsAfter);
  return Math.abs(after - before) >= 3 * spread && before !== after;
}

/** Finds the best turning point inside an era that is too long, close to its middle. */
function findLongEraDivider(
  commits: HistoryCommit[],
  chosen: TurningPoint[],
  candidates: TurningPoint[],
) {
  const edges = [0, ...chosen.map((point) => point.index), commits.length].sort(
    (a, b) => a - b,
  );
  const options = edges.flatMap((from, position) => {
    const to = edges[position + 1];
    if (to === undefined || to - from <= LONG_ERA_SHARE * commits.length) return [];

    return candidates
      .filter(({ index }) => index > from && index < to)
      .filter(({ index }) => leavesRoom(commits, chosen, index))
      .map((point) => {
        const shorterPart = Math.min(point.index - from, to - point.index);
        return { point, value: point.score * (shorterPart / (to - from)) };
      });
  });

  options.sort((a, b) => b.value - a.value || a.point.index - b.point.index);
  return options[0]?.point;
}

/** Aims for eras with equally many commits. */
function findEvenSplit(
  commits: HistoryCommit[],
  chosen: TurningPoint[],
): TurningPoint | null {
  const edges = [0, ...chosen.map((point) => point.index), commits.length].sort(
    (a, b) => a - b,
  );
  const wanted = commits.length / (chosen.length + 2);
  const options = commits
    .map((_, index) => index)
    .filter(
      (index) =>
        startsNewMoment(commits, index) && leavesRoom(commits, chosen, index),
    )
    .map((index) => {
      const previous = Math.max(...edges.filter((edge) => edge < index));
      return { index, distance: Math.abs(index - previous - wanted) };
    })
    .sort((a, b) => a.distance - b.distance || a.index - b.index);

  const best = options[0];
  return best
    ? { index: best.index, score: 0, start: { reason: "even_split" } }
    : null;
}

function leavesRoom(
  commits: HistoryCommit[],
  chosen: TurningPoint[],
  index: number,
) {
  const minCommits = Math.max(
    MIN_ERA_COMMITS,
    MIN_ERA_COMMIT_SHARE * commits.length,
  );
  const minDays = MIN_ERA_TIME_SHARE * lifespanDays(commits);
  const edges = [0, ...chosen.map((point) => point.index), commits.length];

  return edges.every(
    (edge) =>
      Math.abs(edge - index) >= minCommits &&
      Math.abs(dayOf(commits, edge) - dayOf(commits, index)) >= minDays,
  );
}

/** Eras are found again by date later, so they cannot start between two commits of the same moment. */
function startsNewMoment(commits: HistoryCommit[], index: number) {
  const commit = commits[index];
  const previous = commits[index - 1];
  return (
    commit !== undefined &&
    previous !== undefined &&
    commit.committedAt > previous.committedAt
  );
}

function describeEras(
  signals: Signals,
  points: TurningPoint[],
  isTruncated: boolean,
) {
  const overallPace = commitsPerMonth(signals.commits);
  const seen = new Set<string>();

  return points.flatMap(({ index, start }, position): Era[] => {
    const end = points[position + 1]?.index ?? signals.commits.length;
    const commits = signals.commits.slice(index, end);
    const [first] = commits;
    const last = commits.at(-1);
    if (!first || !last) return [];

    const contributors = new Set(commits.map((commit) => commit.authorKey));
    const newcomers = contributors.difference(seen);
    for (const key of newcomers) seen.add(key);

    const facts: EraFacts = {
      start,
      ...measure(commits),
      shareOfAllCommits: percent(commits.length / signals.commits.length),
      contributors: contributors.size,
      newContributors: isTruncated ? null : newcomers.size,
      releases: summariseReleases(
        signals.releases,
        first.committedAt,
        signals.commits[end]?.committedAt,
      ),
      largestDeletion: findLargestDeletion(signals.largeDeletions, commits),
    };
    return [
      {
        startsAt: first.committedAt,
        endsAt: last.committedAt,
        kind: classify(facts, overallPace),
        facts,
      },
    ];
  });
}

function measure(commits: HistoryCommit[]) {
  return {
    days: Math.floor(lifespanDays(commits)) + 1,
    commits: commits.length,
    commitsPerMonth: round(commitsPerMonth(commits)),
    additions: sum(commits.map((commit) => commit.additions)),
    deletions: sum(commits.map((commit) => commit.deletions)),
    reverts: commits.filter((commit) => /^revert(ed|s)?\b/i.test(commit.subject))
      .length,
    longestGap: findLongestGap(commits),
  };
}

function findLongestGap(commits: HistoryCommit[]) {
  let longest: { days: number; from: string; to: string } | null = null;

  for (const [index, { committedAt: to }] of commits.entries()) {
    const from = commits[index - 1]?.committedAt;
    if (!from) continue;
    const days = Math.floor((to.getTime() - from.getTime()) / DAY_MS);
    if (days > (longest?.days ?? 0)) {
      longest = { days, from: from.toISOString(), to: to.toISOString() };
    }
  }
  return longest;
}

function summariseReleases(
  releases: Release[],
  from: Date,
  until: Date | undefined,
) {
  const inEra = releases.filter(
    ({ at }) => at >= from && (until === undefined || at < until),
  );
  const stable = inEra.filter((release) => !release.isPrerelease);

  return {
    count: stable.length,
    prereleases: inEra.length - stable.length,
    first: stable[0]?.tag ?? null,
    last: stable.at(-1)?.tag ?? null,
    majors: stable.filter((release) => release.isMajor).map(({ tag }) => tag),
  };
}

function findLargestDeletion(
  largeDeletions: LargeDeletion[],
  commits: HistoryCommit[],
) {
  const shas = new Set(commits.map((commit) => commit.sha));
  const [largest] = largeDeletions
    .filter((deletion) => shas.has(deletion.sha))
    .sort((a, b) => b.deletions - a.deletions);
  if (!largest) return null;

  const { sha, deletions, share } = largest;
  return { sha, deletions, percent: share === null ? null : percent(share) };
}

function classify(
  { start: { reason }, commits, commitsPerMonth: pace }: EraFacts,
  overall: number,
) {
  if (reason === "first_commit") return "beginning";
  if (reason === "rewrite") return "rewrite";

  const isBusy = pace >= 1.5 * overall && commits >= MIN_BUSY_COMMITS;
  if (isBusy && reason !== "slower") return "busy";
  if (pace <= 0.5 * overall && reason !== "faster") return "quiet";
  return "steady";
}

function describeDeletion({ additions, deletions, share }: LargeDeletion) {
  if (additions < REPLACED_SHARE * deletions) return "clear_out";
  return (share ?? 0) >= REWRITE_SHARE ? "rewrite" : "large_replacement";
}

/** Counts at least one month, so a single busy day does not look like a torrent. */
function commitsPerMonth(commits: HistoryCommit[]) {
  return commits.length / Math.max(1, lifespanDays(commits) / DAYS_PER_MONTH);
}

function periodsPerMonth(periods: Signals["periods"]) {
  const [first, second] = periods;
  if (!first || !second) return 1;
  const days = (second.startsAt.getTime() - first.startsAt.getTime()) / DAY_MS;
  return days > 7 ? 1 : DAYS_PER_MONTH / 7;
}

function dayOf(commits: HistoryCommit[], index: number) {
  const commit = commits[Math.min(index, commits.length - 1)];
  return commit ? commit.committedAt.getTime() / DAY_MS : 0;
}

function sum(numbers: number[]) {
  return numbers.reduce((total, number) => total + number, 0);
}

function average(numbers: number[]) {
  return sum(numbers) / numbers.length;
}

function clamp(number: number, min: number, max: number) {
  return Math.min(max, Math.max(min, number));
}

function percent(share: number) {
  return Math.round(share * 100);
}

function round(number: number) {
  return Math.round(number * 10) / 10;
}
