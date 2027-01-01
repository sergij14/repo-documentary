import type { FilmText, SceneDraft } from "@/narration/schema";

const MAX_TITLE_LENGTH = 60;
const MAX_TEXT_LENGTH = 320;
const MIN_BEATS = 2;
const MAX_BEATS = 6;

const MONTHS =
  "January|February|March|April|May|June|July|August|September|October|November|December";
const NUMBER_WORDS = new Map([
  ["two", "2"],
  ["three", "3"],
  ["four", "4"],
  ["five", "5"],
  ["six", "6"],
  ["seven", "7"],
  ["eight", "8"],
  ["nine", "9"],
  ["ten", "10"],
  ["eleven", "11"],
  ["twelve", "12"],
  ["dozen", "12"],
  ["twenty", "20"],
]);

const DATE = new RegExp(String.raw`\b(\d{1,2}) (${MONTHS})\b(?: (\d{4}))?`, "g");
// "May" and "March" can also open a sentence as ordinary words.
const MONTH = new RegExp(String.raw`(?<!^|[.!?]\s)\b(?:${MONTHS})\b(?: \d{4})?`, "g");
const NUMBER = /\d[\d,]*(?:\.\d+)*/g;
const VERSION = /(?<=\b(?:v|version |release ))\d+(?:\.\d+)*/gi;
const VAGUE_AMOUNT = /\b(?:dozens|hundreds?|thousands?|millions?)\b/gi;
const LINK = /https?:|www\./i;

/** What a scene may refer to: its facts, and each commit as the model saw it. */
export type Evidence = { facts: string; commits: Map<string, string> };

/** Returns what is wrong, in words the model can act on. Empty means valid. */
export function checkScene({ title, beats }: SceneDraft, evidence: Evidence) {
  const problems = checkText("The title", title, MAX_TITLE_LENGTH, evidence.facts);

  if (beats.length < MIN_BEATS || beats.length > MAX_BEATS) {
    problems.push(`The scene has ${beats.length} beats. Write 2 to 5.`);
  }
  for (const [index, beat] of beats.entries()) {
    const name = `Beat ${index + 1}`;
    const unknown = beat.commits.filter((label) => !evidence.commits.has(label));

    if (beat.commits.length === 0) {
      problems.push(`${name} cites no commit.`);
    }
    if (unknown.length > 0) {
      problems.push(`${name} cites ${unknown.join(", ")}, which is not in the list of commits.`);
    }
    const cited = beat.commits.map((label) => evidence.commits.get(label) ?? "");
    const source = [evidence.facts, ...cited].join("\n");
    problems.push(...checkText(name, beat.text, MAX_TEXT_LENGTH, source));

    const label = /\bc\d+\b/.exec(beat.text)?.[0];
    if (label && evidence.commits.has(label)) {
      problems.push(`${name} mentions the label ${label} in its text. Labels belong in "commits" only.`);
    }
  }
  return problems;
}

export function checkFilmText({ title, closingLine }: FilmText, facts: string) {
  return [
    ...checkText("The title", title, MAX_TITLE_LENGTH, facts),
    ...checkText("The closing line", closingLine, MAX_TEXT_LENGTH, facts),
  ];
}

function checkText(name: string, text: string, maxLength: number, source: string) {
  const problems: string[] = [];
  if (text.trim() === "") problems.push(`${name} is empty.`);
  if (text.length > maxLength) {
    problems.push(`${name} is too long. Use at most ${maxLength} characters.`);
  }
  if (/[\r\n]/.test(text)) problems.push(`${name} has more than one line.`);
  if (LINK.test(text)) problems.push(`${name} contains a link.`);

  const unsupported = findUnsupported(text, source);
  if (unsupported.length > 0) {
    problems.push(
      `${name} says ${unsupported.map((part) => `"${part}"`).join(", ")}, which is neither in the facts nor in the commits it cites.`,
    );
  }
  return problems;
}

/** Finds numbers, dates and amounts in a text that its source does not contain. */
export function findUnsupported(text: string, source: string) {
  const withoutDates = text.replace(DATE, " ");
  const dates = [...text.matchAll(DATE), ...withoutDates.matchAll(MONTH)]
    .map(([date]) => date)
    .filter((date) => !containsWord(source, date));

  const known = new Set(readNumbers(source));
  const versions = [...text.matchAll(VERSION)].map(([version]) => version);
  const isKnown = (number: string) =>
    known.has(number) ||
    // "Version 2" is a fair name for 2.0.0.
    ((versions.includes(number) || number.includes(".")) &&
      [...known].some((each) => each.startsWith(`${number}.`)));

  const numbers = readNumbers(withoutDates).filter(
    (number) => !isKnown(number),
  );
  const words = [...text.matchAll(/\b[a-z]+\b/gi)]
    .map(([word]) => word)
    .filter((word) => {
      const number = NUMBER_WORDS.get(word.toLowerCase());
      return number !== undefined && !known.has(number);
    });
  const vague = [...text.matchAll(VAGUE_AMOUNT)].map(([amount]) => amount);

  return [...new Set([...dates, ...numbers, ...words, ...vague])];
}

function readNumbers(text: string) {
  return [...text.matchAll(NUMBER)].map(([number]) => number.replaceAll(",", ""));
}

function containsWord(text: string, phrase: string) {
  return new RegExp(String.raw`(?<!\w)${phrase}(?!\w)`).test(text);
}
