import { parseEnv } from "@/env";

// Runs once when the server starts, so a missing variable fails early.
export function register() {
  parseEnv(process.env);
}
