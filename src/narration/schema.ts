import { z } from "zod";

// Lengths are checked afterwards, because the API does not enforce them.
export const sceneSchema = z.object({
  title: z.string(),
  beats: z.array(z.object({ text: z.string(), commits: z.array(z.string()) })),
});
export type SceneDraft = z.infer<typeof sceneSchema>;

export const filmTextSchema = z.object({
  title: z.string(),
  closingLine: z.string(),
});
export type FilmText = z.infer<typeof filmTextSchema>;
