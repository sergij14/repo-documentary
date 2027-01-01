import { expect, test } from "vitest";
import { parseEnv } from "@/env";

test("accepts complete settings", () => {
  const env = {
    DATABASE_URL: "postgresql://user:pass@host/db?sslmode=require",
    GITHUB_TOKEN: "token",
    ANTHROPIC_API_KEY: "key",
  };

  expect(parseEnv(env)).toEqual(env);
});

test.each([undefined, ""])("works without a key for narration (%j)", (key) => {
  const env = {
    DATABASE_URL: "postgres://host/db",
    GITHUB_TOKEN: "token",
    ANTHROPIC_API_KEY: key,
  };

  expect(parseEnv(env).ANTHROPIC_API_KEY).toBeNull();
});

test("names every missing variable", () => {
  expect(() => parseEnv({})).toThrow(/DATABASE_URL[^]*GITHUB_TOKEN/);
});

test("treats an empty value as missing", () => {
  const env = { DATABASE_URL: "postgres://host/db", GITHUB_TOKEN: "" };

  expect(() => parseEnv(env)).toThrow(/GITHUB_TOKEN/);
});

test("rejects a malformed value without printing it", () => {
  const parse = () => parseEnv({ DATABASE_URL: "https://user:hunter2@host" });

  expect(parse).toThrow(/DATABASE_URL/);
  expect(parse).not.toThrow(/hunter2/);
});
