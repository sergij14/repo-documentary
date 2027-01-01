import { z } from "zod";
import { parseEnv } from "@/env";

const ENDPOINT = "https://api.github.com/graphql";
// GitHub gives up on a query after 10 seconds, so this only catches a stuck connection.
const TIMEOUT_MS = 20_000;
// GitHub asks for at least a minute when it gives no other hint.
const DEFAULT_WAIT_SECONDS = 60;

export class GitHubError extends Error {
  override name = "GitHubError";
}

export class GitHubNotFoundError extends GitHubError {
  override name = "GitHubNotFoundError";
}

/** A timeout or outage. The same request, or a smaller one, can work later. */
export class GitHubUnavailableError extends GitHubError {
  override name = "GitHubUnavailableError";
}

export class GitHubRateLimitError extends GitHubError {
  override name = "GitHubRateLimitError";

  constructor(readonly retryAt: Date) {
    super(`GitHub rate limit reached. Try again at ${retryAt.toISOString()}.`);
  }
}

const responseSchema = z.object({
  data: z.unknown().optional(),
  message: z.string().optional(),
  errors: z
    .array(z.object({ type: z.string().optional(), message: z.string() }))
    .default([]),
});

type GitHubResponse = z.infer<typeof responseSchema>;

export async function queryGitHub<T>(
  query: string,
  variables: Record<string, unknown>,
  dataSchema: z.ZodType<T>,
): Promise<T> {
  const response = await send(query, variables);
  const body = await readBody(response);

  if (isRateLimited(response, body)) {
    throw new GitHubRateLimitError(retryTime(response.headers));
  }
  if (response.status >= 500 || body?.errors.some(isTimeout)) {
    throw new GitHubUnavailableError(
      `GitHub could not answer in time (status ${response.status}).`,
    );
  }
  if (!response.ok || body === null) {
    throw new GitHubError(`GitHub answered with status ${response.status}.`);
  }
  if (body.errors.some((error) => error.type === "NOT_FOUND")) {
    throw new GitHubNotFoundError("GitHub could not find this.");
  }
  if (body.errors.length > 0) {
    const reasons = body.errors.map((error) => error.message).join(" ");
    throw new GitHubError(`GitHub could not answer: ${reasons}`);
  }

  const data = dataSchema.safeParse(body.data);
  if (!data.success) {
    throw new GitHubError(
      `GitHub sent unexpected data.\n${z.prettifyError(data.error)}`,
    );
  }
  return data.data;
}

async function send(query: string, variables: Record<string, unknown>) {
  try {
    return await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${parseEnv(process.env).GITHUB_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (cause) {
    throw new GitHubUnavailableError("GitHub could not be reached.", { cause });
  }
}

/** Returns null when GitHub sends something else, such as an HTML error page. */
async function readBody(response: Response): Promise<GitHubResponse | null> {
  const json: unknown = await response.json().catch(() => null);
  return responseSchema.safeParse(json).data ?? null;
}

function isTimeout({ message }: { message: string }) {
  return /timeout|timed out|something went wrong/i.test(message);
}

function isRateLimited({ status, headers }: Response, body: GitHubResponse | null) {
  const failed = !(status >= 200 && status < 300) || (body?.errors.length ?? 0) > 0;
  const messages = [body?.message, ...(body?.errors ?? []).map((e) => e.message)];

  return (
    failed &&
    (status === 429 ||
      headers.has("retry-after") ||
      headers.get("x-ratelimit-remaining") === "0" ||
      messages.some((message) => /rate limit/i.test(message ?? "")))
  );
}

function retryTime(headers: Headers) {
  const retryAfter = Number(headers.get("retry-after"));
  if (retryAfter > 0) return secondsFromNow(retryAfter);

  const reset = Number(headers.get("x-ratelimit-reset")) * 1000;
  if (headers.get("x-ratelimit-remaining") === "0" && reset > Date.now()) {
    return new Date(reset);
  }
  return secondsFromNow(DEFAULT_WAIT_SECONDS);
}

function secondsFromNow(seconds: number) {
  return new Date(Date.now() + seconds * 1000);
}
