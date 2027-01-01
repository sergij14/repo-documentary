import { expect, test } from "vitest";
import { checkFilmText, checkScene, findUnsupported } from "@/narration/check";
import type { SceneDraft } from "@/narration/schema";

const evidence = {
  facts: "Dates: 4 March 2017 to 19 September 2018\nCommits: 54\nLines: 4,302 added",
  commits: new Map([
    ["c1", 'c1 | 4 March 2017 | +12 -3 | "v2.0.0" | "Add Node.js 8 support"'],
    ["c2", 'c2 | 9 May 2017 | +990 -1 | - | "Rewrite the parser"'],
  ]),
};
const good = { text: "The parser is rewritten.", commits: ["c2"] };

function problemsWith(beat: SceneDraft["beats"][number], title = "The New Parser") {
  return checkScene({ title, beats: [good, beat] }, evidence).join("\n");
}

test("accepts a scene whose claims are all covered", () => {
  const beat = {
    text: "On 4 March 2017 version 2 arrives. It adds 12 lines, and 54 commits follow.",
    commits: ["c1"],
  };

  expect(problemsWith(beat)).toBe("");
});

test("rejects an invented commit label", () => {
  expect(problemsWith({ text: "It grows.", commits: ["c1", "c99"] })).toContain(
    "Beat 2 cites c99",
  );
});

test("rejects a beat without evidence", () => {
  expect(problemsWith({ text: "It grows.", commits: [] })).toContain(
    "Beat 2 cites no commit",
  );
});

test("rejects a number that only an uncited commit shows", () => {
  const text = "It adds 990 lines.";

  expect(problemsWith({ text, commits: ["c2"] })).toBe("");
  expect(problemsWith({ text, commits: ["c1"] })).toContain('"990"');
});

test.each([
  ["a label in the text", { text: "In c1, it grows.", commits: ["c1"] }, "label c1"],
  ["an empty beat", { text: "  ", commits: ["c1"] }, "Beat 2 is empty"],
  ["a beat that is too long", { text: "long ".repeat(100), commits: ["c1"] }, "too long"],
  ["a link", { text: "Visit https://example.com", commits: ["c1"] }, "a link"],
  ["several lines", { text: "It grows.\nIt rests.", commits: ["c1"] }, "one line"],
])("rejects %s", (_, beat, problem) => {
  expect(problemsWith(beat)).toContain(problem);
});

test("rejects too few and too many beats", () => {
  for (const count of [0, 1, 7]) {
    const scene = { title: "The New Parser", beats: Array(count).fill(good) };
    expect(checkScene(scene, evidence).join()).toContain(`${count} beats`);
  }
});

test.each([
  ["4,302 lines", []],
  ["4302 lines", []],
  ["4,303 lines", ["4303"]],
  ["30 commits", ["30"]],
  ["On 4 March it begins", []],
  ["On 5 March it begins", ["5 March"]],
  ["On 4 March 2018 it begins", ["4 March 2018"]],
  ["It rests until June", ["June"]],
  ["It rests until September 2018", []],
  ["May it rest", []],
  ["Three commits", ["Three"]],
  ["Dozens of commits", ["Dozens"]],
  ["No one commits", []],
])("compares %j with the facts", (text, unsupported) => {
  expect(findUnsupported(text, evidence.facts)).toEqual(unsupported);
});

test.each([
  ["version 2 arrives", []],
  ["v2.0 arrives", []],
  ["2 changes arrive", ["2"]],
  ["version 3 arrives", ["3"]],
])("knows versions from amounts in %j", (text, unsupported) => {
  expect(findUnsupported(text, "Releases: 1, v2.0.0")).toEqual(unsupported);
});

test("checks the title and the closing line of a film", () => {
  expect(
    checkFilmText({ title: "A Parser", closingLine: "54 commits later, it rests." }, evidence.facts),
  ).toEqual([]);
  expect(
    checkFilmText({ title: "", closingLine: "55 commits later, it rests." }, evidence.facts),
  ).toHaveLength(2);
});
