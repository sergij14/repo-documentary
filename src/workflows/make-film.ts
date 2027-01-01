import { FatalError, RetryableError } from "workflow";
import { db } from "@/db/client";
import { enterStage, failFilm } from "@/films/film-status";
import { storeEras } from "@/films/store-eras";
import {
  type CommitPagePosition,
  FIRST_COMMIT_PAGE,
  storeCommitPage,
  storeReleasePage,
  storeTagPage,
} from "@/films/store-history";
import {
  GitHubNotFoundError,
  GitHubRateLimitError,
  GitHubUnavailableError,
} from "@/github/client";

// Each step costs workflow events, so one step fetches as many pages as fit.
// Vercel stops a step after five minutes, which leaves plenty of room.
const STEP_BUDGET_MS = 60_000;
const GITHUB_RETRIES = 8;
const OUTAGE_WAIT_MS = 30_000;

const UNKNOWN_FAILURE =
  "Something went wrong while making this film. Request it again to retry.";

export async function makeFilm(filmId: string) {
  "use workflow";

  try {
    let position: CommitPagePosition | null = await beginFetching(filmId);
    while (position) position = await fetchCommits(filmId, position);
    await fetchReleases(filmId);
    await findEras(filmId);
    await finish(filmId);
  } catch (error) {
    await recordFailure(
      filmId,
      FatalError.is(error) ? error.message : UNKNOWN_FAILURE,
    );
    throw error;
  }
}

export async function beginFetching(filmId: string) {
  "use step";
  await enterStage(db, filmId, "fetching");
  return FIRST_COMMIT_PAGE;
}

export async function fetchCommits(
  filmId: string,
  position: CommitPagePosition,
) {
  "use step";
  const deadline = Date.now() + STEP_BUDGET_MS;

  return waitForGitHub(async () => {
    let next: CommitPagePosition | null = position;
    do {
      next = await storeCommitPage(db, filmId, next);
    } while (next && Date.now() < deadline);
    return next;
  });
}
fetchCommits.maxRetries = GITHUB_RETRIES;

export async function fetchReleases(filmId: string) {
  "use step";
  await waitForGitHub(async () => {
    let cursor: string | null = null;
    do cursor = await storeTagPage(db, filmId, cursor);
    while (cursor);
    do cursor = await storeReleasePage(db, filmId, cursor);
    while (cursor);
  });
}
fetchReleases.maxRetries = GITHUB_RETRIES;

export async function findEras(filmId: string) {
  "use step";
  await enterStage(db, filmId, "analysing");
  await storeEras(db, filmId);
}

export async function finish(filmId: string) {
  "use step";
  await enterStage(db, filmId, "ready");
}

export async function recordFailure(filmId: string, reason: string) {
  "use step";
  await failFilm(db, filmId, reason);
}

/** Turns GitHub problems into what the workflow should do about them. */
async function waitForGitHub<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof GitHubRateLimitError) {
      throw new RetryableError(error.message, { retryAfter: error.retryAt });
    }
    if (error instanceof GitHubUnavailableError) {
      throw new RetryableError(error.message, { retryAfter: OUTAGE_WAIT_MS });
    }
    if (error instanceof GitHubNotFoundError) {
      throw new FatalError(
        "GitHub no longer has this repository or its latest commit. Request the film again to start from the current version.",
      );
    }
    throw error;
  }
}
