import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { films } from "@/db/schema";

type Stage = "queued" | "fetching" | "analysing" | "narrating" | "ready";

/** Enters a stage. Clears what an earlier, failed attempt left behind. */
export async function enterStage(
  database: Database,
  filmId: string,
  status: Stage,
  progressTotal: number | null = null,
) {
  await database
    .update(films)
    .set({ status, error: null, progressDone: 0, progressTotal })
    .where(eq(films.id, filmId));
}

/** The reason is shown to visitors. */
export async function failFilm(
  database: Database,
  filmId: string,
  reason: string,
) {
  await database
    .update(films)
    .set({ status: "failed", error: reason })
    .where(eq(films.id, filmId));
}
