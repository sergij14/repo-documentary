import { eq } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { db } from "@/db/client";
import { films, repos } from "@/db/schema";
import { findOrCreateFilm } from "@/films/create-film";
import { shaOf } from "../fakes/history";
import { rolledBack } from "./rolled-back";

const repository = {
  githubId: -200,
  owner: "octo",
  name: "demo",
  defaultBranch: "main",
  headSha: shaOf(1),
};

afterAll(async () => {
  await db.$client.end();
});

/** Only for tests that need several connections, which cannot share a rollback. */
async function removeTestRepository(githubId: number) {
  if (githubId >= 0) throw new Error("Only made-up repositories may be removed.");
  await db.delete(repos).where(eq(repos.githubId, githubId));
}

test("simultaneous requests create one film", async () => {
  const shared = { ...repository, githubId: -201 };
  await removeTestRepository(shared.githubId);

  try {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => findOrCreateFilm(db, shared)),
    );

    expect(new Set(results.map((film) => film.id)).size).toBe(1);
    expect(results.filter((film) => film.isNew)).toHaveLength(1);
  } finally {
    await removeTestRepository(shared.githubId);
  }
});

test("a known commit opens the existing film, a new commit starts another", () =>
  rolledBack(async (tx) => {
    const first = await findOrCreateFilm(tx, repository);
    await tx.update(films).set({ status: "ready" }).where(eq(films.id, first.id));

    expect(first).toMatchObject({ isNew: true, status: "queued" });
    expect(await findOrCreateFilm(tx, repository)).toEqual({
      id: first.id,
      isNew: false,
      status: "ready",
    });
    expect(
      await findOrCreateFilm(tx, { ...repository, headSha: shaOf(2) }),
    ).toMatchObject({ isNew: true });
  }));

test("a renamed repository keeps its films and gets its new name", () =>
  rolledBack(async (tx) => {
    const before = await findOrCreateFilm(tx, repository);
    const after = await findOrCreateFilm(tx, {
      ...repository,
      owner: "new-owner",
      name: "new-name",
      defaultBranch: "trunk",
    });

    expect(after.id).toBe(before.id);
    expect(
      await tx.select().from(repos).where(eq(repos.githubId, repository.githubId)),
    ).toMatchObject([
      { owner: "new-owner", name: "new-name", defaultBranch: "trunk" },
    ]);
  }));
