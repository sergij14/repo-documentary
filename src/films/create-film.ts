import { and, eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { films, repos } from "@/db/schema";
import { PIPELINE_VERSION } from "@/films/pipeline-version";
import type { GitHubRepository } from "@/github/repository";

/** Unique constraints decide, so parallel requests always agree on one film. */
export function findOrCreateFilm(
  database: Database,
  { headSha, githubId, ...details }: GitHubRepository,
) {
  return database.transaction(async (tx) => {
    const [repo] = await tx
      .insert(repos)
      .values({ githubId, ...details })
      .onConflictDoUpdate({ target: repos.githubId, set: details })
      .returning({ id: repos.id });
    if (!repo) throw new Error("The repository was not saved.");

    const identity = {
      repoId: repo.id,
      headSha,
      pipelineVersion: PIPELINE_VERSION,
    };
    const columns = { id: films.id, status: films.status };

    const [created] = await tx
      .insert(films)
      .values(identity)
      .onConflictDoNothing()
      .returning(columns);
    if (created) return { ...created, isNew: true };

    const [existing] = await tx
      .select(columns)
      .from(films)
      .where(
        and(
          eq(films.repoId, identity.repoId),
          eq(films.headSha, identity.headSha),
          eq(films.pipelineVersion, identity.pipelineVersion),
        ),
      );
    if (!existing) throw new Error("The film was neither created nor found.");
    return { ...existing, isNew: false };
  });
}
