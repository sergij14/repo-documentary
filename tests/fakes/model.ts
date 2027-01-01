import { MockLanguageModelV4 } from "ai/test";
import { vi } from "vitest";

type Reply = { text: string; finishReason?: "stop" | "length" | "content-filter" };

/** Answers with the given replies in order, and repeats the last one. */
export function fakeModel(...replies: (Reply | Error)[]) {
  let call = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => {
      const reply = replies[Math.min(call, replies.length - 1)];
      call += 1;
      if (!reply) throw new Error("The fake model has no reply.");
      if (reply instanceof Error) throw reply;

      return {
        content: [{ type: "text", text: reply.text }],
        finishReason: { unified: reply.finishReason ?? "stop", raw: undefined },
        usage: {
          inputTokens: {
            total: 2_000,
            noCache: 2_000,
            cacheRead: undefined,
            cacheWrite: undefined,
          },
          outputTokens: { total: 500, text: 500, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
}

export const replyWith = (value: unknown): Reply => ({
  text: JSON.stringify(value),
});

/**
 * Answers requests to the Claude API, and leaves all others to the current
 * `fetch`. Returns the requests, to see what was asked and how often.
 */
export function fakeClaude(answer: (prompt: string) => unknown) {
  const elsewhere = globalThis.fetch;
  const requests: string[] = [];

  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubGlobal("fetch", async (...[input, init]: Parameters<typeof fetch>) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith("https://api.anthropic.com/")) return elsewhere(input, init);

    const prompt = String(init?.body);
    requests.push(prompt);
    const reply = answer(prompt);
    if (reply instanceof Response) return reply;
    return Response.json({
      type: "message",
      id: "msg_test",
      role: "assistant",
      model: "claude-haiku-5-5",
      content: [{ type: "text", text: JSON.stringify(reply) }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 2_000, output_tokens: 500 },
    });
  });
  return requests;
}
