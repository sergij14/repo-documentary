import type { Database } from "@/db/client";
import { findOrCreateFilm } from "@/films/create-film";
import { GitHubError, GitHubRateLimitError } from "@/github/client";
import { lookUpRepository } from "@/github/repository";
import { parseRepositoryInput } from "@/github/repository-input";

export type FilmRequest =
  | {
      status: "accepted";
      owner: string;
      name: string;
      film: Awaited<ReturnType<typeof findOrCreateFilm>>;
    }
  | { status: "invalid_input" | "not_found" | "private" | "empty" }
  | { status: "github_unavailable"; retryAt: Date | null };

export async function requestFilm(
  database: Database,
  input: string,
): Promise<FilmRequest> {
  const repositoryName = parseRepositoryInput(input);
  if (!repositoryName) return { status: "invalid_input" };

  try {
    const lookup = await lookUpRepository(repositoryName);
    if (lookup.status !== "found") return { status: lookup.status };

    const { owner, name } = lookup.repository;
    const film = await findOrCreateFilm(database, lookup.repository);
    return { status: "accepted", owner, name, film };
  } catch (error) {
    if (!(error instanceof GitHubError)) throw error;
    console.error("Repository lookup failed", error);
    const retryAt = error instanceof GitHubRateLimitError ? error.retryAt : null;
    return { status: "github_unavailable", retryAt };
  }
}
