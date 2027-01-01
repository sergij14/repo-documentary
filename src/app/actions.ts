"use server";

import { redirect } from "next/navigation";
import { db } from "@/db/client";
import { type FilmRequest, requestFilm } from "@/films/request-film";
import { startFilm } from "@/workflows/start-film";

export type RequestFormState = { message: string; input: string };

export async function requestFilmAction(
  _previous: RequestFormState,
  formData: FormData,
): Promise<RequestFormState> {
  const input = String(formData.get("repository") ?? "");
  const request = await requestFilm(db, input);
  if (request.status !== "accepted") {
    return { message: explain(request), input };
  }

  if (request.film.status !== "ready") await startFilm(request.film.id);
  redirect(`/film/${request.owner}/${request.name}`);
}

function explain(request: Exclude<FilmRequest, { status: "accepted" }>) {
  switch (request.status) {
    case "invalid_input":
      return "That is not a GitHub repository. Use a link like github.com/owner/repo, or owner/repo.";
    case "not_found":
      return "GitHub has no public repository with that name. Check the spelling, or whether it is private.";
    case "private":
      return "That repository is private. Films can only be made from public repositories.";
    case "empty":
      return "That repository has no commits yet, so there is no story to tell. Try another one.";
    case "github_unavailable":
      return request.retryAt
        ? `GitHub is asking us to slow down. Try again after ${request.retryAt.toISOString().slice(11, 16)} UTC.`
        : "GitHub is not answering right now. Try again in a minute.";
  }
}
