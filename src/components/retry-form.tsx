"use client";

import { useActionState } from "react";
import { type RequestFormState, requestFilmAction } from "@/app/actions";

const EMPTY: RequestFormState = { message: "", input: "" };

/** Safe to press at any time: a film that is still being made is left alone. */
export function RetryForm({ repository }: { repository: string }) {
  const [state, action, isPending] = useActionState(requestFilmAction, EMPTY);

  return (
    <form action={action} className="flex flex-col items-center gap-3">
      <input type="hidden" name="repository" value={repository} />
      <button
        type="submit"
        disabled={isPending}
        className="rounded border px-3 py-2"
      >
        {isPending ? "Starting…" : "Try again"}
      </button>
      <p aria-live="polite">{state.message}</p>
    </form>
  );
}
