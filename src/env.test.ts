import { expect, test } from "vitest";
import { parseEnv } from "@/env";

test("accepts complete settings", () => {
  const env = {
    DATABASE_URL: "postgresql://user:pass@host/db?sslmode=require",
    GITHUB_TOKEN: "token",
  };

  expect(parseEnv(env)).toEqual(env);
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
