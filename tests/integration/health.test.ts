import { Client } from "pg";
import { afterEach, expect, inject, test, vi } from "vitest";
import { db } from "@/db/client";
import { isDatabaseReachable } from "@/db/health";

afterEach(() => {
  vi.restoreAllMocks();
});

test("a working database is reachable", async () => {
  expect(await isDatabaseReachable()).toBe(true);
});

test("a broken connection is logged, not thrown", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(db, "execute").mockRejectedValue(new Error("connection refused"));

  expect(await isDatabaseReachable()).toBe(false);
  expect(log).toHaveBeenCalledOnce();
});

test("the app reconnects after the server closes idle connections", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await isDatabaseReachable();

  const other = new Client({ connectionString: inject("databaseUrl") });
  await other.connect();
  await other.query(
    "select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()",
  );
  await other.end();
  await vi.waitFor(() => expect(log).toHaveBeenCalled());

  expect(await isDatabaseReachable()).toBe(true);
});
