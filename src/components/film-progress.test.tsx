import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { type FilmInProgress, FilmProgress } from "@/components/film-progress";

const film: FilmInProgress = {
  owner: "octo",
  name: "demo",
  status: "fetching",
  error: null,
  progressDone: 1_200,
  progressTotal: 5_000,
  isStalled: false,
};

function render(overrides: Partial<FilmInProgress> = {}) {
  return renderToStaticMarkup(<FilmProgress film={{ ...film, ...overrides }} />);
}

const currentStage = (html: string) =>
  /aria-current="step"[^>]*>(.*?)<\/li>/.exec(html)?.[1]?.replace(/<[^>]+>/g, "");

test.each([
  ["queued", "Waiting to start"],
  ["fetching", "Reading commits: 1,200 of 5,000"],
  ["analysing", "Finding the eras"],
] as const)("%s shows its stage as the current one", (status, expected) => {
  expect(currentStage(render({ status }))).toBe(expected);
});

test("narration is counted in eras", () => {
  const html = render({ status: "narrating", progressDone: 2, progressTotal: 5 });

  expect(currentStage(html)).toBe("Writing the narration: 2 of 5");
});

test("shows no numbers before they are known", () => {
  expect(currentStage(render({ progressTotal: null }))).toBe("Reading commits");
});

test("announces only the current stage to screen readers", () => {
  const html = render();

  expect(html.match(/role="status"/g)).toHaveLength(1);
  expect(/role="status"[^>]*>([^<]*)</.exec(html)?.[1]).toBe("Reading commits");
});

test("a failed film shows its reason and a way to try again", () => {
  const html = render({ status: "failed", error: "GitHub lost it." });

  expect(html).toContain("GitHub lost it.");
  expect(html).toContain('value="octo/demo"');
  expect(html).toContain("Try again");
  expect(html).not.toContain('aria-current="step"');
});

test("a stalled film explains the wait and can be started again", () => {
  expect(render({ isStalled: true })).toContain("longer than usual");
  expect(render({ isStalled: false })).not.toContain("longer than usual");
});
