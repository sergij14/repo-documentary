import { expect, test } from "vitest";
import { parseEnv } from "@/env";

test("accepts a Postgres connection string", () => {
  const env = { DATABASE_URL: "postgresql://user:pass@host/db?sslmode=require" };

  expect(parseEnv(env)).toEqual(env);
});

test("names every missing variable", () => {
  expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
});

test("rejects a malformed value without printing it", () => {
  const parse = () => parseEnv({ DATABASE_URL: "https://user:hunter2@host" });

  expect(parse).toThrow(/DATABASE_URL/);
  expect(parse).not.toThrow(/hunter2/);
});
