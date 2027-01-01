import { readFileSync } from "node:fs";
import { z } from "zod";
import type { History } from "@/history/types";

const date = z.iso.datetime().transform((text) => new Date(text));

const fixtureSchema = z.object({
  commits: z.array(
    z.object({
      sha: z.string(),
      committedAt: date,
      subject: z.string(),
      additions: z.number(),
      deletions: z.number(),
      changedFiles: z.number().nullable(),
      isMerge: z.boolean(),
      isBot: z.boolean(),
      authorKey: z.string(),
    }),
  ),
  releases: z.array(
    z.object({
      tag: z.string(),
      committedAt: date,
      title: z.string().nullable(),
      isPrerelease: z.boolean().nullable(),
    }),
  ),
});

/** Real public histories, without commit subjects or author identities. */
export function loadHistory(name: "chalk" | "left-pad"): History {
  const text = readFileSync(`tests/fixtures/${name}.json`, "utf8");
  return { ...fixtureSchema.parse(JSON.parse(text)), isTruncated: false };
}
