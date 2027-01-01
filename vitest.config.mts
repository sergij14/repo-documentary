import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const GITHUB_TOKEN = "test-github-token";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.{ts,tsx}"],
          // An address that cannot exist, so unit tests never reach the database.
          env: { DATABASE_URL: "postgres://unit-tests.invalid/none", GITHUB_TOKEN },
        },
      },
      {
        // Uses the production database. Every test must go through `rolledBack`.
        extends: true,
        test: {
          name: "database",
          include: ["tests/database/**/*.test.ts"],
          // Every query travels to the database and back, and a film needs many.
          testTimeout: 30_000,
          env: { ...loadEnv("", process.cwd(), "DATABASE_"), GITHUB_TOKEN },
        },
      },
    ],
  },
});
