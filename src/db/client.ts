import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { parseEnv } from "@/env";

const pool = new Pool({ connectionString: parseEnv(process.env).DATABASE_URL });

export const db = drizzle(pool);
