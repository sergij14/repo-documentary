import { defineConfig } from "vitest/config";

// Fixed on purpose: tests wipe tables, so they must never read a real database URL.
const TEST_DATABASE_URL = "postgres://test:test@127.0.0.1:54329/test";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.{ts,tsx}"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          env: { DATABASE_URL: TEST_DATABASE_URL },
          provide: { databaseUrl: TEST_DATABASE_URL },
          globalSetup: ["tests/integration/global-setup.ts"],
          setupFiles: ["tests/integration/setup.ts"],
          // Test files share one database.
          fileParallelism: false,
        },
      },
    ],
  },
});
