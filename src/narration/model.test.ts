import { expect, test } from "vitest";
import { askModel } from "@/narration/model";
import { sceneSchema } from "@/narration/schema";
import { fakeModel, replyWith } from "../../tests/fakes/model";

const scene = { title: "First light", beats: [{ text: "It begins.", commits: ["c1"] }] };
const question = { instructions: "Be calm.", prompt: "<era></era>", schema: sceneSchema };

test("returns the scene and what it used", async () => {
  const answer = await askModel(fakeModel(replyWith(scene)), question);

  expect(answer.output).toEqual(scene);
  expect(answer.usage).toMatchObject({ inputTokens: 2_000, outputTokens: 500 });
});

test("gives the model no tools and a limit on its output", async () => {
  const model = fakeModel(replyWith(scene));
  await askModel(model, question);

  const [call] = model.doGenerateCalls;
  expect(call?.tools ?? []).toEqual([]);
  expect(call?.maxOutputTokens).toBe(6_000);
});

test.each([
  ["text instead of JSON", { text: "Sure! Here is a poem." }],
  ["JSON with another shape", { text: '{"poem":"…"}' }],
  ["an answer that was cut off", { text: '{"title":"Fir', finishReason: "length" as const }],
  ["a refusal", { text: "", finishReason: "content-filter" as const }],
])("%s gives no output but still reports its usage", async (_, reply) => {
  const answer = await askModel(fakeModel(reply), question);

  expect(answer.output).toBeNull();
  expect(answer.usage.outputTokens).toBe(500);
});

test("an outage is not hidden and not repeated", async () => {
  const model = fakeModel(new Error("Overloaded"));

  await expect(askModel(model, question)).rejects.toThrow("Overloaded");
  expect(model.doGenerateCalls).toHaveLength(1);
});
