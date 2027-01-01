import { RepositoryForm } from "@/components/repository-form";

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <h1 className="text-4xl font-semibold">Repo Documentary</h1>
      <p className="max-w-md">
        The history of a public GitHub repository, told as a short film.
      </p>
      <RepositoryForm />
    </main>
  );
}
