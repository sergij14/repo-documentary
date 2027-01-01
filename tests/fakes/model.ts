import { MockLanguageModelV4 } from "ai/test";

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
