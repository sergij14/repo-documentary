import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/db/client";
import { findFilmByName } from "@/films/find-film";

type Props = PageProps<"/film/[owner]/[repo]">;

export default function FilmPage({ params }: Props) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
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

  return (
    <>
      <h1 className="text-3xl font-semibold">
        {film.owner}/{film.name}
      </h1>
      <p>{film.error ?? `Status: ${film.status}`}</p>
    </>
  );
}
