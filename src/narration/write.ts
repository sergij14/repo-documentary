import type { z } from "zod";
import { checkFilmText, checkScene } from "@/narration/check";
import { describeEra } from "@/narration/facts";
import { writeFallbackFilmText, writeFallbackScene } from "@/narration/fallback";
import {
  addFeedback,
  buildFilmPrompt,
  buildScenePrompt,
  describeCommit,
  describeFilm,
  type EraStory,
  FILM_INSTRUCTIONS,
  type FilmStory,
  SCENE_INSTRUCTIONS,
} from "@/narration/prompt";
import { filmTextSchema, sceneSchema } from "@/narration/schema";

const MAX_ATTEMPTS = 2;

export type Question<T> = {
  instructions: string;
  prompt: string;
  schema: z.ZodType<T>;
};

/** Asks the model. Null means there is no usable answer. */
export type Ask = <T>(question: Question<T>) => Promise<T | null>;

/** Used where there is no model to ask. */
export const askNobody: Ask = async () => null;

export async function writeScene(story: EraStory, ask: Ask) {
  const evidence = {
    facts: describeEra(story.era, story.shortlist, story.place).join("\n"),
    commits: new Map(
      story.shortlist.map((each) => [each.label, describeCommit(each)]),
    ),
  };
  const scene = await askUntilValid(
    ask,
    {
      instructions: SCENE_INSTRUCTIONS,
      prompt: buildScenePrompt(story),
      schema: sceneSchema,
    },
    (draft) => checkScene(draft, evidence),
  );

  return scene
    ? { ...scene, source: "model" as const }
    : {
        ...writeFallbackScene(story.era, story.shortlist, story.place),
        source: "fallback" as const,
      };
}

export async function writeFilmText(story: FilmStory, ask: Ask) {
  const facts = describeFilm(story).join("\n");
  const text = await askUntilValid(
    ask,
    {
      instructions: FILM_INSTRUCTIONS,
      prompt: buildFilmPrompt(story),
      schema: filmTextSchema,
    },
    (draft) => checkFilmText(draft, facts),
  );
  return text ?? writeFallbackFilmText(story);
}

async function askUntilValid<T>(
  ask: Ask,
  question: Question<T>,
  check: (draft: T) => string[],
) {
  let prompt = question.prompt;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const draft = await ask({ ...question, prompt });
    const problems = draft ? check(draft) : ["The answer was not in the requested format."];
    if (draft && problems.length === 0) return draft;
    prompt = addFeedback(question.prompt, draft, problems);
  }
  return null;
}
