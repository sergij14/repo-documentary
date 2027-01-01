import { z } from "zod";
import { createAuthorKey, isKnownBot } from "@/github/authors";
import {
  GitHubNotFoundError,
  GitHubUnavailableError,
  queryGitHub,
} from "@/github/client";

export const MAX_PAGE_SIZE = 100;
const MIN_PAGE_SIZE = 5;
const MAX_SUBJECT_LENGTH = 500;
// The domain cannot start with a digit, so `package@1.2.x` stays as it is.
const EMAIL = /[^\s@<>]+@[a-z][^\s@<>]*\.[a-z]{2,}/gi;

type Repository = { githubId: number; owner: string; name: string };
export type GitHubCommit = ReturnType<typeof toCommit>;

const date = z.iso.datetime({ offset: true }).transform((text) => new Date(text));
const pageInfo = z
  .object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() })
  .transform((page) => (page.hasNextPage ? page.endCursor : null));

const COMMITS_QUERY = `
  query Commits(
    $owner: String!
    $name: String!
    $headSha: GitObjectID!
    $pageSize: Int!
    $cursor: String
  ) {
    repository(owner: $owner, name: $name) {
      object(oid: $headSha) {
        ... on Commit {
          history(first: $pageSize, after: $cursor) {
            totalCount
            pageInfo { hasNextPage endCursor }
            nodes {
              oid
              committedDate
              message
              additions
              deletions
              changedFilesIfAvailable
              parents { totalCount }
              author { name email user { databaseId login } }
            }
          }
        }
      }
    }
  }
`;

const commitNodeSchema = z.object({
  oid: z.string(),
  committedDate: date,
  message: z.string(),
  additions: z.number().int(),
  deletions: z.number().int(),
  changedFilesIfAvailable: z.number().int().nullable(),
  parents: z.object({ totalCount: z.number().int() }),
  author: z
    .object({
      name: z.string().nullable(),
      email: z.string().nullable(),
      user: z
        .object({ databaseId: z.number().nullable(), login: z.string() })
        .nullable(),
    })
    .nullable(),
});

const commitsSchema = z.object({
  repository: z.object({
    object: z
      .object({
        history: z.object({
          totalCount: z.number().int(),
          pageInfo,
          nodes: z.array(commitNodeSchema),
        }),
      })
      .nullable(),
  }),
});

type CommitPageRequest = {
  repository: Repository;
  headSha: string;
  cursor: string | null;
  pageSize: number;
};

/**
 * GitHub counts changed lines while answering, so big commits can time out.
 * The page then shrinks. The result says which size worked, for the next call.
 */
export async function fetchCommitPage(request: CommitPageRequest) {
  let { pageSize } = request;

  for (;;) {
    try {
      return await requestCommitPage({ ...request, pageSize });
    } catch (error) {
      const canShrink = pageSize > MIN_PAGE_SIZE;
      if (!(error instanceof GitHubUnavailableError) || !canShrink) throw error;
      pageSize = Math.max(MIN_PAGE_SIZE, Math.floor(pageSize / 2));
    }
  }
}

async function requestCommitPage({
  repository: { githubId, owner, name },
  headSha,
  cursor,
  pageSize,
}: CommitPageRequest) {
  const { repository } = await queryGitHub(
    COMMITS_QUERY,
    { owner, name, headSha, cursor, pageSize },
    commitsSchema,
  );
  if (repository.object === null) {
    throw new GitHubNotFoundError("This commit is no longer on GitHub.");
  }

  const { totalCount, pageInfo: nextCursor, nodes } = repository.object.history;
  return {
    commits: nodes.map((node) => toCommit(githubId, node)),
    nextCursor,
    totalCommits: totalCount,
    pageSize,
  };
}

function toCommit(githubId: number, node: z.infer<typeof commitNodeSchema>) {
  const author = {
    name: node.author?.name ?? null,
    email: node.author?.email ?? null,
    userId: node.author?.user?.databaseId ?? null,
    login: node.author?.user?.login ?? null,
  };

  return {
    sha: node.oid,
    committedAt: node.committedDate,
    subject: firstLine(node.message),
    additions: node.additions,
    deletions: node.deletions,
    changedFiles: node.changedFilesIfAvailable,
    isMerge: node.parents.totalCount > 1,
    isBot: isKnownBot(author),
    authorKey: createAuthorKey(githubId, author),
  };
}

// Not GitHub's `messageHeadline`, which cuts lines off at 72 characters.
function firstLine(message: string) {
  const [line = ""] = message.trimStart().split(/\r?\n/, 1);
  return line
    .replace(/\p{Cc}/gu, "")
    .replace(EMAIL, "[email]")
    .trim()
    .slice(0, MAX_SUBJECT_LENGTH);
}

const TAGS_QUERY = `
  query Tags($owner: String!, $name: String!, $pageSize: Int!, $cursor: String) {
    repository(owner: $owner, name: $name) {
      refs(
        refPrefix: "refs/tags/"
        first: $pageSize
        after: $cursor
        orderBy: { field: TAG_COMMIT_DATE, direction: DESC }
      ) {
        pageInfo { hasNextPage endCursor }
        nodes {
          name
          target {
            ... on Commit { committedDate }
            ... on Tag { target { ... on Commit { committedDate } } }
          }
        }
      }
    }
  }
`;

const commitTarget = z.object({ committedDate: date.optional() });
const tagsSchema = z.object({
  repository: z.object({
    refs: z.object({
      pageInfo,
      nodes: z.array(
        z.object({
          name: z.string(),
          target: commitTarget.extend({ target: commitTarget.optional() }),
        }),
      ),
    }),
  }),
});

type PageRequest = { repository: Repository; cursor: string | null };

/** Newest first, but only roughly. Tags that do not point to a commit are skipped. */
export async function fetchTagPage({
  repository: { owner, name },
  cursor,
}: PageRequest) {
  const { repository } = await queryGitHub(
    TAGS_QUERY,
    { owner, name, cursor, pageSize: MAX_PAGE_SIZE },
    tagsSchema,
  );

  const tags = repository.refs.nodes.flatMap(({ name: tag, target }) => {
    const committedAt = target.committedDate ?? target.target?.committedDate;
    return committedAt ? [{ tag, committedAt }] : [];
  });
  return { tags, nextCursor: repository.refs.pageInfo };
}

const RELEASES_QUERY = `
  query Releases($owner: String!, $name: String!, $pageSize: Int!, $cursor: String) {
    repository(owner: $owner, name: $name) {
      releases(
        first: $pageSize
        after: $cursor
        orderBy: { field: CREATED_AT, direction: DESC }
      ) {
        pageInfo { hasNextPage endCursor }
        nodes { tagName name createdAt isDraft isPrerelease }
      }
    }
  }
`;

const releasesSchema = z.object({
  repository: z.object({
    releases: z.object({
      pageInfo,
      nodes: z.array(
        z.object({
          tagName: z.string(),
          name: z.string().nullable(),
          createdAt: date,
          isDraft: z.boolean(),
          isPrerelease: z.boolean(),
        }),
      ),
    }),
  }),
});

export async function fetchReleasePage({
  repository: { owner, name },
  cursor,
}: PageRequest) {
  const { repository } = await queryGitHub(
    RELEASES_QUERY,
    { owner, name, cursor, pageSize: MAX_PAGE_SIZE },
    releasesSchema,
  );

  const releases = repository.releases.nodes
    .filter((release) => !release.isDraft)
    .map(({ tagName, name: title, createdAt, isPrerelease }) => ({
      tag: tagName,
      title: firstLine(title ?? "") || null,
      createdAt,
      isPrerelease,
    }));
  return { releases, nextCursor: repository.releases.pageInfo };
}
