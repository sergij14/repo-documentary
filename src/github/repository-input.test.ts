import { describe, expect, test } from "vitest";
import { parseRepositoryInput } from "@/github/repository-input";

describe("accepts", () => {
  test.each([
    "vercel/next.js",
    "  vercel/next.js  ",
    "https://github.com/vercel/next.js",
    "http://github.com/vercel/next.js",
    "https://www.github.com/vercel/next.js",
    "https://GitHub.com/vercel/next.js/",
    "github.com/vercel/next.js",
    "https://github.com/vercel/next.js.git",
    "https://github.com/vercel/next.js?tab=readme-ov-file#readme",
  ])("%s", (input) => {
    expect(parseRepositoryInput(input)).toEqual({
      owner: "vercel",
      name: "next.js",
    });
  });

  test("names with dots, dashes and underscores", () => {
    expect(parseRepositoryInput("my-org_corp/.git_hub-x")).toEqual({
      owner: "my-org_corp",
      name: ".git_hub-x",
    });
  });
});

describe("rejects", () => {
  test.each([
    "",
    "   ",
    "vercel",
    "vercel/",
    "/next.js",
    "vercel/next.js/tree/canary",
    "https://github.com",
    "https://github.com/vercel",
    "https://github.com/vercel/next.js/issues",
    "https://gitlab.com/vercel/next.js",
    "https://gist.github.com/vercel/next.js",
    "https://github.com.evil.com/vercel/next.js",
    "https://evil.com/github.com/vercel/next.js",
    "https://github.com@evil.com/vercel/next.js",
    "https://user:pass@github.com/vercel/next.js",
    "https://github.com:8443/vercel/next.js",
    "ftp://github.com/vercel/next.js",
    "javascript:alert(1)//vercel/next.js",
    "git@github.com:vercel/next.js.git",
    "vercel/..",
    "vercel/.",
    "vercel/.git",
    "../next.js",
    "-vercel/next.js",
    "vercel/next js",
    "vercel/next%2Fjs",
    'vercel/next"){id}',
    "vércel/next.js",
    `${"a".repeat(40)}/next.js`,
    `vercel/${"a".repeat(101)}`,
  ])("%j", (input) => {
    expect(parseRepositoryInput(input)).toBeNull();
  });
});
