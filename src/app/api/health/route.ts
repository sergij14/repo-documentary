import { connection } from "next/server";
import { isDatabaseReachable } from "@/db/health";

export async function GET() {
  // Without this, Next.js would run the check once at build time.
  await connection();

  return (await isDatabaseReachable())
    ? Response.json({ database: "ok" })
    : Response.json({ database: "unavailable" }, { status: 503 });
}
