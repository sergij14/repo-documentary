import type { Database } from "@/db/client";
import { eras } from "@/db/schema";
import { loadHistory } from "@/films/load-history";
import { detectEras } from "@/history/eras";

/** The same history gives the same eras, so repeating this changes nothing. Returns their number. */
export async function storeEras(database: Database, filmId: string) {
  const detected = detectEras(await loadHistory(database, filmId));
  if (detected.length === 0) throw new Error(`Film ${filmId} has no commits.`);

  await database
    .insert(eras)
    .values(detected.map((era, position) => ({ ...era, filmId, position })))
    .onConflictDoNothing();
  return detected.length;
}
