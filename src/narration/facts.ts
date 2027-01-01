import type { Era, EraFacts } from "@/history/eras";
import type { ShortlistedCommit } from "@/narration/shortlist";

const MAX_TAG_LENGTH = 60;
const MAX_MAJORS = 8;
const DAYS_PER_YEAR = 365.25;

export type EraPlace = "only" | "first" | "middle" | "last";

const PLACES: Record<EraPlace, string> = {
  only: "the whole film",
  first: "the opening era",
  middle: "an era in the middle of the film",
  last: "the most recent era",
};

const KINDS: Record<Era["kind"], string> = {
  beginning: "the beginning",
  rewrite: "a rewrite",
  busy: "busy compared with the rest of the history",
  steady: "about as busy as the rest of the history",
  quiet: "quiet compared with the rest of the history",
};

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "long",
  timeZone: "UTC",
});
const numberFormat = new Intl.NumberFormat("en-US");

/** Everything the narration may claim about an era, one fact per line. */
export function describeEra(
  { startsAt, endsAt, kind, facts }: Era,
  shortlist: ShortlistedCommit[],
  place: EraPlace,
) {
  const { releases, longestGap, largestDeletion } = facts;
  const cite = (sha: string) => {
    const label = shortlist.find(({ commit }) => commit.sha === sha)?.label;
    return label ? ` (${label})` : "";
  };
  const citeTag = (tag: string) => {
    const label = shortlist.find(({ tags }) => tags.includes(tag))?.label;
    return `${formatTag(tag)}${label ? ` (${label})` : ""}`;
  };

  return [
    `Place in the film: ${PLACES[place]}`,
    `Dates: ${formatDate(startsAt)} to ${formatDate(endsAt)}, ${formatDuration(facts.days)}`,
    `Character: ${KINDS[kind]}`,
    `Starts here because: ${describeStart(facts, cite, citeTag)}`,
    `Commits: ${formatNumber(facts.commits)}, which is ${facts.shareOfAllCommits}% of all commits in the film, ${formatNumber(facts.commitsPerMonth)} a month`,
    `Contributors: ${formatNumber(facts.contributors)}${describeNewcomers(facts, place)}`,
    `Lines: ${formatNumber(facts.additions)} added, ${formatNumber(facts.deletions)} removed`,
    describeReleases(releases, citeTag),
    releases.prereleases > 0 &&
      `Prereleases: ${formatNumber(releases.prereleases)}`,
    facts.reverts > 0 && `Changes that were reverted: ${formatNumber(facts.reverts)}`,
    longestGap &&
      longestGap.days >= 14 &&
      `Longest silence: ${formatDuration(longestGap.days)}, from ${formatDate(new Date(longestGap.from))} to ${formatDate(new Date(longestGap.to))}`,
    largestDeletion &&
      `Largest removal: ${formatNumber(largestDeletion.deletions)} lines in one commit${cite(largestDeletion.sha)}${largestDeletion.percent === null ? "" : `, ${largestDeletion.percent}% of the code at the time`}`,
  ].filter((line) => typeof line === "string");
}

function describeStart(
  { start }: EraFacts,
  cite: (sha: string) => string,
  citeTag: (tag: string) => string,
) {
  switch (start.reason) {
    case "first_commit":
      return "this is the first commit (c1)";
    case "older_history_missing":
      return "older history exists but is not part of this film";
    case "even_split":
      return "no particular event, the history is only divided here";
    case "return":
      return `work resumes after ${formatDuration(start.quietDays)} of silence${cite(start.sha)}`;
    case "release":
      return `${citeTag(start.tag)} is released`;
    case "rewrite":
      return `one commit replaces half of the code or more${cite(start.sha)}`;
    case "large_replacement":
      return `one commit replaces a large part of the code${cite(start.sha)}`;
    case "clear_out":
      return `one commit removes a large part of the code${cite(start.sha)}`;
    case "faster":
    case "slower":
      return `the pace ${start.reason === "faster" ? "rises" : "drops"} from ${formatNumber(start.commitsPerMonthBefore)} to ${formatNumber(start.commitsPerMonthAfter)} commits a month`;
  }
}

function describeNewcomers(
  { contributors, newContributors }: EraFacts,
  place: EraPlace,
) {
  // At the beginning everybody is new, which is not worth saying.
  const isObvious = place === "first" || place === "only";
  if (newContributors === null || isObvious) return "";
  return newContributors === contributors
    ? ", all of them new"
    : `, ${formatNumber(newContributors)} of them new`;
}

function describeReleases(
  { count, first, last, majors }: EraFacts["releases"],
  citeTag: (tag: string) => string,
) {
  if (!first || !last) return "Releases: none";
  const range =
    count === 1 ? citeTag(first) : `from ${citeTag(first)} to ${citeTag(last)}`;
  const line = `Releases: ${formatNumber(count)}, ${range}`;
  if (majors.length === 0) return line;
  return `${line}. Major versions among them: ${majors.slice(0, MAX_MAJORS).map(citeTag).join(", ")}${majors.length > MAX_MAJORS ? " and more" : ""}`;
}

/** Adds rounded years or months, so that the narration never has to calculate. */
export function formatDuration(days: number) {
  const exact = `${formatNumber(days)} ${days === 1 ? "day" : "days"}`;
  const months = Math.round(days / (DAYS_PER_YEAR / 12));
  const years = Math.round(days / DAYS_PER_YEAR);
  if (years >= 2) return `${exact} (about ${years} years)`;
  if (months >= 2) return `${exact} (about ${months} months)`;
  return exact;
}

export function formatDate(date: Date) {
  return dateFormat.format(date);
}

export function formatNumber(number: number) {
  return numberFormat.format(number);
}

/** Tags are written by strangers. Shortens them and keeps them out of markup. */
export function formatTag(tag: string) {
  return tag.slice(0, MAX_TAG_LENGTH).replace(/[<>]/g, "");
}
