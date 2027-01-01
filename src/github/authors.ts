import { createHash } from "node:crypto";

export type CommitAuthor = {
  name: string | null;
  email: string | null;
  userId: number | null;
  login: string | null;
};

const BOT_SUFFIX = /\[bot\]|[-_\s](ro)?bot$/i;
const BOT_NAMES = new Set([
  "dependabot",
  "github actions",
  "github-actions",
  "greenkeeper",
  "imgbot",
  "mergify",
  "renovate",
  "travis ci",
]);

export function isKnownBot({ name, email, login }: CommitAuthor) {
  return [name, login, email].some(
    (value) =>
      value !== null &&
      (BOT_SUFFIX.test(value) || BOT_NAMES.has(value.toLowerCase())),
  );
}

/**
 * Tells authors apart without storing who they are. The repository is part of
 * the key, so one person cannot be followed across repositories.
 */
export function createAuthorKey(
  githubId: number,
  { name, email, userId }: CommitAuthor,
) {
  const identity =
    userId !== null
      ? `user:${userId}`
      : `git:${(email || name || "unknown").toLowerCase()}`;

  return createHash("sha256")
    .update(`${githubId}:${identity}`)
    .digest("hex")
    .slice(0, 32);
}
