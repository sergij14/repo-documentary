import { eq, sql } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { db } from "@/db/client";
import { films } from "@/db/schema";
import { findOrCreateFilm } from "@/films/create-film";
import { findFilmByName } from "@/films/find-film";
import { shaOf } from "../fakes/history";
import { rolledBack } from "./rolled-back";

const repository = {
  githubId: -400,
  owner: "Octo-Test",
  name: "Demo.js",
  defaultBranch: "main",
  headSha: shaOf(1),
};

afterAll(async () => {
  await db.$client.end();
});

test("finds the newest film, whatever the spelling", () =>
  rolledBack(async (tx) => {
    const old = await findOrCreateFilm(tx, repository);
    await tx
      .update(films)
      .set({ createdAt: new Date("2020-01-01T00:00:00Z") })
      .where(eq(films.id, old.id));
    const latest = await findOrCreateFilm(tx, {
      ...repository,
      headSha: shaOf(2),
    });

    expect(
      await findFilmByName(tx, { owner: "octo-test", name: "DEMO.JS" }),
    ).toMatchObject({
      id: latest.id,
      owner: "Octo-Test",
      name: "Demo.js",
      status: "queued",
      isStalled: false,
    });
  }));

test("notices a film that stopped moving", () =>
  rolledBack(async (tx) => {
    const { id } = await findOrCreateFilm(tx, repository);
    await tx
      .update(films)
      .set({ updatedAt: sql`now() - interval '6 minutes'` })
      .where(eq(films.id, id));

    expect(await findFilmByName(tx, repository)).toMatchObject({
      isStalled: true,
    });
  }));

test("returns null for an unknown name", async () => {
  expect(await findFilmByName(db, { owner: "octo-test", name: "no" })).toBeNull();
});
