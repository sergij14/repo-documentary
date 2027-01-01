import { RepositoryForm } from "@/components/repository-form";

export default function FilmNotFound() {
  return (
    <>
      <h1 className="text-3xl font-semibold">No film here yet</h1>
      <p className="max-w-md">
        Nobody has asked for this repository. You can be the first.
      </p>
      <RepositoryForm />
    </>
  );
}
