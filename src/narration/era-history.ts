import type { Era } from "@/history/eras";
import { selectActivity } from "@/history/signals";
import type { History } from "@/history/types";

/** The commits of one era, oldest first, and the releases made during it. */
export function selectEraHistory(
  history: Pick<History, "commits" | "releases">,
  eras: Pick<Era, "startsAt">[],
  index: number,
) {
  const startsAt = eras[index]?.startsAt;
  // A release can follow the last commit, so an era lasts until the next one.
  const until = eras[index + 1]?.startsAt;
  const isInEra = ({ committedAt }: { committedAt: Date }) =>
    startsAt !== undefined &&
    committedAt >= startsAt &&
    (until === undefined || committedAt < until);

  return {
    commits: selectActivity(history.commits).filter(isInEra),
    releases: history.releases.filter(isInEra),
  };
}
