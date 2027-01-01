import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function migrateFromScratch(project: TestProject) {
  const db = drizzle(project.getProvidedContext().databaseUrl);

  await db.execute("drop schema if exists drizzle cascade");
  await db.execute("drop schema if exists public cascade");
  await db.execute("create schema public");
  await migrate(db, { migrationsFolder: "src/db/migrations" });

  await db.$client.end();
}
