export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

export function optionalEnv(name: string, fallback = ""): string {
  return process.env[name] || fallback;
}

export const PROMPT_VERSION = "v2-single-bot";
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-20b";
export const MAX_EXECUTION_RETRIES = 3;
export const STALE_PROCESSING_MS = 8 * 60 * 1000;
