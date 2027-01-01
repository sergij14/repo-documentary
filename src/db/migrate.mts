// Used instead of `drizzle-kit migrate`, which hides the reason when it fails.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

// Migrations need a direct connection, not the pooled one.
const url = process.env.DATABASE_URL_UNPOOLED;
if (!url) {
  throw new Error("DATABASE_URL_UNPOOLED is not set. See .env.example.");
}

const db = drizzle(url);
try {
  await migrate(db, { migrationsFolder: "src/db/migrations" });
  console.log("Migrations are up to date.");
} finally {
  await db.$client.end();
}
