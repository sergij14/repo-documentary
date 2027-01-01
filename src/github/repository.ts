import { z } from "zod";
import { GitHubNotFoundError, queryGitHub } from "@/github/client";
import type { RepositoryName } from "@/github/repository-input";

export type GitHubRepository = RepositoryName & {
  githubId: number;
  defaultBranch: string;
  headSha: string;
};

export type RepositoryLookup =
  | { status: "found"; repository: GitHubRepository }
  | { status: "not_found" | "private" | "empty" };

const QUERY = `
  query Repository($owner: String!, $name: String!) {
    repository(owner: $owner, name: $name) {
      fullDatabaseId
      name
      owner { login }
      isPrivate
      defaultBranchRef { name target { oid } }
    }
  }
`;

const dataSchema = z.object({
  repository: z.object({
    fullDatabaseId: z.coerce.number().int().positive(),
    name: z.string(),
    owner: z.object({ login: z.string() }),
    isPrivate: z.boolean(),
    defaultBranchRef: z
      .object({ name: z.string(), target: z.object({ oid: z.string() }) })
      .nullable(),
  }),
});

/** GitHub follows renames, so the returned owner and name can differ from the input. */
export async function lookUpRepository({
  owner,
  name,
}: RepositoryName): Promise<RepositoryLookup> {
  const repository = await findRepository({ owner, name });

  if (repository === null) return { status: "not_found" };
  if (repository.isPrivate) return { status: "private" };
  if (repository.defaultBranchRef === null) return { status: "empty" };

  return {
    status: "found",
    repository: {
      githubId: repository.fullDatabaseId,
      owner: repository.owner.login,
      name: repository.name,
      defaultBranch: repository.defaultBranchRef.name,
      headSha: repository.defaultBranchRef.target.oid,
    },
  };
}

async function findRepository(variables: RepositoryName) {
  try {
    return (await queryGitHub(QUERY, variables, dataSchema)).repository;
  } catch (error) {
    if (error instanceof GitHubNotFoundError) return null;
    throw error;
  }
}
