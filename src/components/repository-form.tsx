"use client";

import { useActionState } from "react";
import { type RequestFormState, requestFilmAction } from "@/app/actions";

const EMPTY: RequestFormState = { message: "", input: "" };

export function RepositoryForm() {
  const [state, action, isPending] = useActionState(requestFilmAction, EMPTY);

  return (
    <form action={action} className="flex w-full max-w-md flex-col gap-3">
      <label htmlFor="repository">GitHub repository</label>
      <input
        id="repository"
        name="repository"
        required
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="github.com/owner/repo"
        defaultValue={state.input}
        aria-describedby="repository-message"
        className="rounded border px-3 py-2"
      />
      <p id="repository-message" aria-live="polite">
        {state.message}
      </p>
      <button
        type="submit"
        disabled={isPending}
        className="rounded border px-3 py-2"
      >
        {isPending ? "Looking it up…" : "Make the film"}
      </button>
    </form>
  );
}
