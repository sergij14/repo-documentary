import { vi } from "vitest";

export type FakeResponse = {
  status?: number;
  headers?: Record<string, string>;
  body: unknown;
};

/** Replaces the network. Each request gets the next response, in order. Requests to the model fail. */
export function fakeGitHub(...responses: FakeResponse[]) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const { status = 200, headers, body } of responses) {
    const text = typeof body === "string" ? body : JSON.stringify(body);
    fetchMock.mockResolvedValueOnce(new Response(text, { status, headers }));
  }
  fetchMock.mockRejectedValue(new Error("Unexpected request to GitHub"));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
