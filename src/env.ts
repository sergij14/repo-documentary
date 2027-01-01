import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  GITHUB_TOKEN: z.string().min(1),
  // Films made without a key get narration from templates.
  ANTHROPIC_API_KEY: z
    .string()
    .optional()
    .transform((key) => key || null),
});

export function parseEnv(source: Record<string, string | undefined>) {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid environment variables. Compare .env.local with .env.example.\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
