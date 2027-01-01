import { afterEach, expect, test, vi } from "vitest";
import { db } from "@/db/client";
import { isDatabaseReachable } from "@/db/health";

afterEach(() => {
  vi.restoreAllMocks();
});

test("a broken connection is logged, not thrown", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(db, "execute").mockRejectedValue(new Error("connection refused"));

  expect(await isDatabaseReachable()).toBe(false);
  expect(log).toHaveBeenCalledOnce();
});

test("losing an idle connection does not crash the server", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  db.$client.emit("error", new Error("closed by server"));

  expect(log).toHaveBeenCalledOnce();
});
