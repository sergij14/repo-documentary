import { asc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { beatCommits, beats, commits, eras, films, scenes } from "@/db/schema";
import { findOrCreateFilm } from "@/films/create-film";
import {
  commitNode,
  commitPage,
  releasePage,
  shaOf,
  tagPage,
} from "../fakes/history";
import { withTemporaryRepository } from "./temporary-repository";

// Without the workflow compiler, steps run as plain functions, one after another.
/** What GitHub answers for a film with 12 commits. */
export const history = [
  commitPage(
    [30, 29, 28, 27, 26, 25].map((day) => commitNode(day)),
    { next: "p2", total: 12 },
  ),
  commitPage(
    [6, 5, 4, 3, 2, 1].map((day) => commitNode(day)),
    { total: 12 },
  ),
  tagPage([{ name: "v1.0.0", target: { committedDate: commitNode(4).committedDate } }]),
  releasePage([]),
];

export function withFilm(githubId: number, run: (filmId: string) => Promise<void>) {
  return withTemporaryRepository(githubId, async () => {
    const film = await findOrCreateFilm(db, {
      githubId,
      owner: "octo",
      name: "demo",
      defaultBranch: "main",
      headSha: shaOf(30),
    });
    await run(film.id);
  });
}

export async function readFilm(filmId: string) {
  const [film] = await db.select().from(films).where(eq(films.id, filmId));
  return film;
}

/** Every beat in order, with the commits it cites. */
export function readBeats(filmId: string) {
  return db
    .select({
      title: scenes.title,
      source: scenes.source,
      text: beats.text,
      sha: commits.sha,
    })
    .from(beats)
    .innerJoin(scenes, eq(scenes.id, beats.sceneId))
    .innerJoin(eras, eq(eras.id, scenes.eraId))
    .innerJoin(beatCommits, eq(beatCommits.beatId, beats.id))
    .innerJoin(commits, eq(commits.id, beatCommits.commitId))
    .where(eq(eras.filmId, filmId))
    .orderBy(asc(eras.position), asc(beats.position), asc(commits.committedAt));
}
