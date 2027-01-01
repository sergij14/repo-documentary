export type HistoryCommit = {
  sha: string;
  committedAt: Date;
  subject: string;
  additions: number;
  deletions: number;
  /** Unknown for some very large commits. */
  changedFiles: number | null;
  isMerge: boolean;
  isBot: boolean;
  authorKey: string;
};

export type HistoryRelease = {
  tag: string;
  committedAt: Date;
  title: string | null;
  /** Unknown for tags without a GitHub release. */
  isPrerelease: boolean | null;
};

export type History = {
  /** Newest first, as GitHub lists them. */
  commits: HistoryCommit[];
  releases: HistoryRelease[];
  /** True when older commits exist that are not included. */
  isTruncated: boolean;
};
