import { db } from "@/db/client";

export async function isDatabaseReachable() {
  try {
    await db.execute("select 1");
    return true;
  } catch (error) {
    console.error("Database health check failed", error);
    return false;
  }
}
