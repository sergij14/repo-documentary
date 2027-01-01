import { createAnthropic } from "@ai-sdk/anthropic";
import {
  generateText,
  type LanguageModel,
  type LanguageModelUsage,
  NoObjectGeneratedError,
  Output,
} from "ai";
import type { z } from "zod";

export const MODEL_ID = "claude-haiku-5-5";
// Leaves room for thinking, which counts as output. A scene needs about 400.
const MAX_OUTPUT_TOKENS = 6_000;
// At low effort the model often skips thinking, and then mixes up dates.
const EFFORT = "medium";
const TIMEOUT_MS = 90_000;

export type ModelAnswer<T> = {
  /** Null when the model refused, ran out of room or ignored the format. */
  output: T | null;
  usage: LanguageModelUsage;
};

export function connectToModel(apiKey: string): LanguageModel {
  return createAnthropic({ apiKey })(MODEL_ID);
}

export async function askModel<T>(
  model: LanguageModel,
  question: { instructions: string; prompt: string; schema: z.ZodType<T> },
): Promise<ModelAnswer<T>> {
  try {
    const result = await generateText({
      model,
      instructions: question.instructions,
      prompt: question.prompt,
      output: Output.object({ schema: question.schema }),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      timeout: TIMEOUT_MS,
      // Every attempt costs money, so the caller decides about repeating it.
      maxRetries: 0,
      providerOptions: { anthropic: { effort: EFFORT } },
    });
    const isComplete = result.finishReason === "stop";
    return { output: isComplete ? result.output : null, usage: result.usage };
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error) && error.usage) {
      return { output: null, usage: error.usage };
    }
    throw error;
  }
}
