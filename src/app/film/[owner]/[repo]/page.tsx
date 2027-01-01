import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FilmProgress } from "@/components/film-progress";
import { KeepRefreshing } from "@/components/keep-refreshing";
import { db } from "@/db/client";
import { findFilmByName } from "@/films/find-film";

type Props = PageProps<"/film/[owner]/[repo]">;

export default function FilmPage({ params }: Props) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <Suspense fallback={<p>Opening the archive…</p>}>
        <Film params={params} />
      </Suspense>
    </main>
  );
}

async function Film({ params }: Pick<Props, "params">) {
  const { owner, repo } = await params;
  const film = await findFilmByName(db, { owner, name: repo });
  if (!film) notFound();

  const { status } = film;
  return (
    <>
      <h1 className="text-3xl font-semibold break-words">
        {film.owner}/{film.name}
      </h1>
      {status === "ready" ? (
        <p>This film is ready.</p>
      ) : (
        <FilmProgress film={{ ...film, status }} />
      )}
      {status !== "ready" && status !== "failed" && <KeepRefreshing />}
    </>
  );
}
