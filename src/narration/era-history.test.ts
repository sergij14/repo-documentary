import { expect, test } from "vitest";
import { selectEraHistory } from "@/narration/era-history";
import { commit, historyOf, onDay, release } from "../../tests/fakes/made-up-history";

const eras = [{ startsAt: onDay(0) }, { startsAt: onDay(10) }, { startsAt: onDay(20) }];
const history = historyOf(
  [commit(0), commit(5), commit(7, { isBot: true }), commit(10), commit(20)],
  { releases: [release(7, "v1.0.0"), release(10, "v2.0.0"), release(25, "v3.0.0")] },
);

test.each([
  [0, [0, 5], ["v1.0.0"]],
  [1, [10], ["v2.0.0"]],
  [2, [20], ["v3.0.0"]],
])("era %i has only its own commits and releases", (index, days, tags) => {
  const { commits, releases } = selectEraHistory(history, eras, index);

  expect(commits.map((each) => each.committedAt)).toEqual(days.map(onDay));
  expect(releases.map(({ tag }) => tag)).toEqual(tags);
});
