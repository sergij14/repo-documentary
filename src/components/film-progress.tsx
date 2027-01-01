import { RetryForm } from "@/components/retry-form";

export type FilmInProgress = {
  owner: string;
  name: string;
  status: "queued" | "fetching" | "analysing" | "narrating" | "failed";
  error: string | null;
  progressDone: number;
  progressTotal: number | null;
  isStalled: boolean;
};

const STAGES = [
  { status: "queued", label: "Waiting to start" },
  { status: "fetching", label: "Reading commits" },
  { status: "analysing", label: "Finding the eras" },
  { status: "narrating", label: "Writing the narration" },
] as const;

const count = new Intl.NumberFormat("en");

export function FilmProgress({ film }: { film: FilmInProgress }) {
  const repository = `${film.owner}/${film.name}`;
  if (film.status === "failed") {
    return (
      <>
        <p role="alert" className="max-w-md">
          {film.error}
        </p>
        <RetryForm repository={repository} />
      </>
    );
  }

  const current = STAGES.findIndex((stage) => stage.status === film.status);
  return (
    <>
      <p role="status" className="sr-only">
        {STAGES[current]?.label}
      </p>
      <ol className="flex flex-col gap-2 text-left">
        {STAGES.map(({ status, label }, index) => (
          <li
            key={status}
            aria-current={index === current ? "step" : undefined}
            className={index === current ? "font-semibold" : "opacity-70"}
          >
            {index < current && <span className="sr-only">Done: </span>}
            {label}
            {index === current && describeProgress(film)}
          </li>
        ))}
      </ol>
      {film.isStalled && (
        <>
          <p className="max-w-md">
            This is taking longer than usual. GitHub may be asking us to wait,
            so you can close this page and come back later.
          </p>
          <RetryForm repository={repository} />
        </>
      )}
    </>
  );
}

function describeProgress({
  status,
  progressDone,
  progressTotal,
}: FilmInProgress) {
  if (progressTotal === null || status === "queued" || status === "analysing") {
    return "";
  }
  return `: ${count.format(progressDone)} of ${count.format(progressTotal)}`;
}
