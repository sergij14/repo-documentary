export type RepositoryName = { owner: string; name: string };

const OWNER = /^[a-z0-9][a-z0-9_-]{0,38}$/i;
const NAME = /^[a-z0-9._-]{1,100}$/i;
const GITHUB_HOSTS = ["github.com", "www.github.com"];

/** Accepts `owner/repo` or a github.com repository URL. Anything else is null. */
export function parseRepositoryInput(input: string): RepositoryName | null {
  const text = input.trim();
  const path = isUrl(text) ? gitHubPath(text) : text;
  if (path === null) return null;

  const [owner = "", rawName = "", ...rest] = path.split("/");
  const name = rawName.replace(/\.git$/i, "");
  const isValid =
    rest.length === 0 &&
    OWNER.test(owner) &&
    NAME.test(name) &&
    name !== "." &&
    name !== "..";

  return isValid ? { owner, name } : null;
}

function isUrl(text: string) {
  return /^[a-z]+:/i.test(text) || /^(www\.)?github\.com\//i.test(text);
}

function gitHubPath(text: string) {
  const url = URL.parse(text.includes("://") ? text : `https://${text}`);
  const isGitHub =
    url !== null &&
    ["http:", "https:"].includes(url.protocol) &&
    GITHUB_HOSTS.includes(url.host) &&
    url.username === "" &&
    url.password === "";

  return isGitHub ? url.pathname.replace(/^\/|\/$/g, "") : null;
}
