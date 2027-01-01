import type { EraFacts } from "@/history/eras";
import type { HistoryCommit, HistoryRelease } from "@/history/types";

const MAX_COMMITS = 40;
const MAX_RELEASES = 12;
const MAX_LARGEST = 10;

export type ShortlistedCommit = {
  /** What the model calls this commit, such as `c1`. */
  label: string;
  commit: HistoryCommit;
  /** Releases that this is the last commit of. */
  tags: string[];
};

/**
 * Picks the commits that can serve as evidence for an era: those behind its
 * facts, its largest changes, and an even sample of everything else.
 * Takes the commits of the era, oldest first, and the releases made during it.
 */
export function chooseShortlist(
  facts: EraFacts,
  commits: HistoryCommit[],
  releases: HistoryRelease[],
): ShortlistedCommit[] {
  const tags = findReleaseCommits(commits, releases);
  const bySize = commits.toSorted((a, b) => sizeOf(b) - sizeOf(a));
  const chosen = new Set<string>([
    ...findCommitsBehindFacts(facts, commits),
    ...chooseReleaseCommits(facts, tags),
    ...bySize.slice(0, MAX_LARGEST).map((commit) => commit.sha),
  ]);

  const rest = commits.filter((commit) => !chosen.has(commit.sha));
  for (const commit of spread(rest, MAX_COMMITS - chosen.size)) {
    chosen.add(commit.sha);
  }

  return commits
    .filter((commit) => chosen.has(commit.sha))
    .map((commit, index) => ({
      label: `c${index + 1}`,
      commit,
      tags: tags.get(commit.sha) ?? [],
    }));
}

/** A tag can sit on a merge commit, so this takes the last commit it includes. */
function findReleaseCommits(
  commits: HistoryCommit[],
  releases: HistoryRelease[],
) {
  const tags = new Map<string, string[]>();

  for (const { tag, committedAt } of releases) {
    const commit = commits.findLast((each) => each.committedAt <= committedAt);
    if (!commit) continue;
    tags.set(commit.sha, [...(tags.get(commit.sha) ?? []), tag]);
  }
  return tags;
}

function findCommitsBehindFacts(facts: EraFacts, commits: HistoryCommit[]) {
  const shas = [commits[0]?.sha, commits.at(-1)?.sha, facts.largestDeletion?.sha];
  if ("sha" in facts.start) shas.push(facts.start.sha);

  const gapEnd = commits.findIndex(
    (commit) => commit.committedAt.toISOString() === facts.longestGap?.to,
  );
  if (gapEnd > 0) shas.push(commits[gapEnd - 1]?.sha, commits[gapEnd]?.sha);

  const inEra = new Set(commits.map((commit) => commit.sha));
  return shas.filter((sha) => sha !== undefined).filter((sha) => inEra.has(sha));
}

function chooseReleaseCommits(
  { releases: { majors, first, last } }: EraFacts,
  tags: Map<string, string[]>,
) {
  const important = new Set([...majors, first, last]);
  const all = [...tags].map(([sha, names]) => ({
    sha,
    isImportant: names.some((name) => important.has(name)),
  }));

  return [
    ...all.filter((release) => release.isImportant),
    ...all.filter((release) => !release.isImportant),
  ]
    .slice(0, MAX_RELEASES)
    .map((release) => release.sha);
}

/** Takes up to `count` items at equal distances. */
function spread<T>(items: T[], count: number) {
  if (items.length <= count) return items;
  const step = items.length / Math.max(1, count);
  return items.filter(
    (_, index) => Math.floor(index / step) !== Math.floor((index - 1) / step),
  );
}

function sizeOf({ additions, deletions }: HistoryCommit) {
  return additions + deletions;
}
