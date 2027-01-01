import type { Era } from "@/history/eras";
import {
  type EraPlace,
  formatDate,
  formatDuration,
  formatNumber,
  formatTag,
} from "@/narration/facts";
import { cleanSubject, type FilmStory } from "@/narration/prompt";
import type { FilmText, SceneDraft } from "@/narration/schema";
import type { ShortlistedCommit } from "@/narration/shortlist";

const MAX_SUBJECT_LENGTH = 80;
const MAX_NAME_LENGTH = 40;

const TITLES: Record<Era["facts"]["start"]["reason"], string> = {
  first_commit: "The First Commit",
  older_history_missing: "Where This Film Begins",
  even_split: "The Work Continues",
  return: "After the Silence",
  release: "A Major Release",
  rewrite: "The Rewrite",
  large_replacement: "A Large Replacement",
  clear_out: "The Clear-out",
  faster: "The Pace Rises",
  slower: "The Pace Drops",
};

/** Plain narration from the facts alone, for when the model cannot help. */
export function writeFallbackScene(
  era: Era,
  shortlist: ShortlistedCommit[],
  place: EraPlace,
): SceneDraft {
  const { facts } = era;
  const first = shortlist[0];
  const last = shortlist.at(-1);
  if (!first || !last) throw new Error("An era has at least one commit.");

  const find = (isMatch: (each: ShortlistedCommit) => boolean) =>
    shortlist.find(isMatch);
  const beats: SceneDraft["beats"] = [
    {
      text: `${place === "first" || place === "only" ? "The film opens" : "This era opens"} on ${formatDate(era.startsAt)} with the commit ${quote(first)}.`,
      commits: [first.label],
    },
    {
      text: `Over ${formatDuration(facts.days)}, the repository receives ${count(facts.commits, "commit")} from ${count(facts.contributors, "contributor")}. They add ${count(facts.additions, "line")} and remove ${formatNumber(facts.deletions)}.`,
      commits: [...new Set([first.label, last.label])],
    },
  ];

  const removal = find(({ commit }) => commit.sha === facts.largestDeletion?.sha);
  if (removal && facts.largestDeletion) {
    beats.push({
      text: `The largest removal takes out ${count(facts.largestDeletion.deletions, "line")} in one commit: ${quote(removal)}.`,
      commits: [removal.label],
    });
  }

  const release = find(({ tags }) => tags.includes(facts.releases.last ?? ""));
  if (release && facts.releases.last) {
    beats.push({
      text: `The latest release of this era is ${formatTag(facts.releases.last)}, on ${formatDate(release.commit.committedAt)}.`,
      commits: [release.label],
    });
  }

  if (last !== first) {
    beats.push({
      text: `The era ends on ${formatDate(era.endsAt)} with the commit ${quote(last)}.`,
      commits: [last.label],
    });
  }
  return { title: TITLES[facts.start.reason], beats };
}

export function writeFallbackFilmText({ repositoryName, scenes }: FilmStory): FilmText {
  const end = scenes.at(-1)?.era.endsAt;
  return {
    title: `The History of ${repositoryName.slice(0, MAX_NAME_LENGTH)}`,
    closingLine: end
      ? `The latest commit in this film is from ${formatDate(end)}.`
      : "The film ends here.",
  };
}

function quote({ commit }: ShortlistedCommit) {
  const subject = cleanSubject(commit.subject).replace(/\s+/g, " ").trim();
  const isLong = subject.length > MAX_SUBJECT_LENGTH;
  return `“${isLong ? `${subject.slice(0, MAX_SUBJECT_LENGTH).trimEnd()}…` : subject || "no message"}”`;
}

function count(number: number, noun: string) {
  return `${formatNumber(number)} ${noun}${number === 1 ? "" : "s"}`;
}
