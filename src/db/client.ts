import { attachDatabasePool } from "@vercel/functions";
import {
  drizzle,
  type NodePgQueryResultHKT,
} from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { parseEnv } from "@/env";

const pool = new Pool({
  connectionString: parseEnv(process.env).DATABASE_URL,
  // Neon pools connections too, so each server instance needs only a few.
  max: 5,
  idleTimeoutMillis: 5_000,
});

// Neon closes idle connections. Without a listener, that would crash the server.
pool.on("error", (error) => {
  console.error("Idle database connection closed", error.message);
});

// Lets Vercel close idle connections before it suspends this instance.
attachDatabasePool(pool);

export const db = drizzle(pool);

/** Either `db` or an open transaction. */
export type Database = PgDatabase<NodePgQueryResultHKT>;
