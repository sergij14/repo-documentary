import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import {
  beatCommits,
  beats,
  commits,
  eras,
  filmCommits,
  films,
  repos,
  scenes,
} from "@/db/schema";
import { loadHistory } from "@/films/load-history";
import { selectEraHistory } from "@/narration/era-history";
import { type EraStory, placeOf } from "@/narration/prompt";
import { chooseShortlist } from "@/narration/shortlist";
import { type Ask, writeFilmText, writeScene } from "@/narration/write";

type Scene = Awaited<ReturnType<typeof writeScene>>;

/** Writes and saves one scene. A scene that exists is never paid for again. */
export async function narrateEra(
  database: Database,
  filmId: string,
  position: number,
  ask: Ask,
) {
  const [existing] = await database
    .select({ id: scenes.id })
    .from(scenes)
    .innerJoin(eras, eq(eras.id, scenes.eraId))
    .where(and(eq(eras.filmId, filmId), eq(eras.position, position)));

  if (!existing) {
    const { eraId, story } = await loadEraStory(database, filmId, position);
    const scene = await writeScene(story, ask);
    await storeScene(database, filmId, eraId, scene, story.shortlist);
  }
  await countScenes(database, filmId);
}

export async function narrateFilm(database: Database, filmId: string, ask: Ask) {
  const film = await loadFilm(database, filmId);
  if (film.title !== null) return;

  const filmScenes = await database
    .select({
      title: scenes.title,
      era: {
        startsAt: eras.startsAt,
        endsAt: eras.endsAt,
        kind: eras.kind,
        facts: eras.facts,
      },
    })
    .from(scenes)
    .innerJoin(eras, eq(eras.id, scenes.eraId))
    .where(eq(eras.filmId, filmId))
    .orderBy(asc(eras.position));

  const { isTruncated } = await loadHistory(database, filmId);
  const text = await writeFilmText(
    { repositoryName: film.repositoryName, isTruncated, scenes: filmScenes },
    ask,
  );
  await database.update(films).set(text).where(eq(films.id, filmId));
}

async function loadEraStory(
  database: Database,
  filmId: string,
  position: number,
): Promise<{ eraId: number; story: EraStory }> {
  const { repositoryName } = await loadFilm(database, filmId);
  const filmEras = await database
    .select()
    .from(eras)
    .where(eq(eras.filmId, filmId))
    .orderBy(asc(eras.position));
  const era = filmEras[position];
  if (!era) throw new Error(`Film ${filmId} has no era ${position}.`);

  const history = selectEraHistory(
    await loadHistory(database, filmId),
    filmEras,
    position,
  );
  return {
    eraId: era.id,
    story: {
      repositoryName,
      era,
      place: placeOf(position, filmEras.length),
      shortlist: chooseShortlist(era.facts, history.commits, history.releases),
    },
  };
}

async function loadFilm(database: Database, filmId: string) {
  const [film] = await database
    .select({ title: films.title, repositoryName: repos.name })
    .from(films)
    .innerJoin(repos, eq(repos.id, films.repoId))
    .where(eq(films.id, filmId));
  if (!film) throw new Error(`Film ${filmId} does not exist.`);
  return film;
}

async function storeScene(
  database: Database,
  filmId: string,
  eraId: number,
  { title, source, beats: drafts }: Scene,
  shortlist: EraStory["shortlist"],
) {
  const shaOf = new Map(shortlist.map((each) => [each.label, each.commit.sha]));
  const stored = await database
    .select({ id: commits.id, sha: commits.sha })
    .from(filmCommits)
    .innerJoin(commits, eq(commits.id, filmCommits.commitId))
    .where(
      and(eq(filmCommits.filmId, filmId), inArray(commits.sha, [...shaOf.values()])),
    );
  const idOf = new Map(stored.map(({ id, sha }) => [sha, id]));

  await database.transaction(async (tx) => {
    const [scene] = await tx
      .insert(scenes)
      .values({ eraId, title, source })
      .onConflictDoNothing()
      .returning({ id: scenes.id });
    // Another attempt of this step was faster, and its scene counts.
    if (!scene) return;

    const saved = await tx
      .insert(beats)
      .values(
        drafts.map(({ text }, position) => ({ sceneId: scene.id, position, text })),
      )
      .returning({ id: beats.id, position: beats.position });
    await tx.insert(beatCommits).values(
      saved.flatMap(({ id, position }) =>
        [...new Set(drafts[position]?.commits)].map((label) => {
          const commitId = idOf.get(shaOf.get(label) ?? "");
          if (!commitId) throw new Error(`No commit behind label ${label}.`);
          return { beatId: id, commitId };
        }),
      ),
    );
  });
}

/** Counts instead of adding one, so a repeated step changes nothing. */
async function countScenes(database: Database, filmId: string) {
  const done = database
    .select({ count: sql`count(*)` })
    .from(scenes)
    .innerJoin(eras, eq(eras.id, scenes.eraId))
    .where(eq(eras.filmId, filmId));
  await database
    .update(films)
    .set({ progressDone: sql`(${done})` })
    .where(eq(films.id, filmId));
}
