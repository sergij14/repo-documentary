import type { FakeResponse } from "./github";

export const shaOf = (n: number) => n.toString(16).padStart(40, "0");

type CommitOverrides = {
  message?: string;
  committedDate?: string;
  parents?: { totalCount: number };
  author?: unknown;
};

export function commitNode(n: number, overrides: CommitOverrides = {}) {
  return {
    oid: shaOf(n),
    committedDate: new Date(Date.UTC(2020, 0, 1) + n * 86_400_000).toISOString(),
    message: `Commit ${n}\n\nDetails`,
    additions: n,
    deletions: 1,
    changedFilesIfAvailable: 1,
    parents: { totalCount: 1 },
    author: { name: "Ada", email: "ada@example.com", user: null },
    ...overrides,
  };
}

export function commitPage(
  nodes: ReturnType<typeof commitNode>[],
  { next = null, total = nodes.length }: { next?: string | null; total?: number } = {},
): FakeResponse {
  const pageInfo = { hasNextPage: next !== null, endCursor: next };
  const history = { totalCount: total, pageInfo, nodes };
  return { body: { data: { repository: { object: { history } } } } };
}

export function tagPage(nodes: unknown[], next: string | null = null): FakeResponse {
  const pageInfo = { hasNextPage: next !== null, endCursor: next };
  return { body: { data: { repository: { refs: { pageInfo, nodes } } } } };
}

export function releasePage(
  nodes: unknown[],
  next: string | null = null,
): FakeResponse {
  const pageInfo = { hasNextPage: next !== null, endCursor: next };
  return { body: { data: { repository: { releases: { pageInfo, nodes } } } } };
}
