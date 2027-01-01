import { afterAll, beforeEach } from "vitest";
import { db } from "@/db/client";

beforeEach(async () => {
  await db.execute(
    "truncate repos, daily_usage, visitor_usage restart identity cascade",
  );
});

afterAll(async () => {
  await db.$client.end();
});
