import { start } from "workflow/api";
import { HookConflictError } from "workflow/errors";
import { makeFilm } from "@/workflows/make-film";

/**
 * Safe to call at any time. While a run works on this film, it holds the token
 * and another start is refused. After a crash the token is free again.
 */
export async function startFilm(filmId: string) {
  try {
    await start(makeFilm, [filmId], { hook: { token: `film:${filmId}` } });
  } catch (error) {
    if (!HookConflictError.is(error)) throw error;
  }
}
