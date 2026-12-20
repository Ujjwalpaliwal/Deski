import { z, type ZodSchema } from "zod";
import { DEFAULT_GROQ_MODEL } from "@/lib/env";

export class GroqUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GroqUnavailableError";
  }
}

export type GroqUsage = { prompt: number; completion: number; total: number };

function retryDelayMs(response: Response, message: string, attempt: number): number {
  const header = Number(response.headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return Math.min(header * 1000 + 250, 30000);
  const reset = response.headers.get("x-ratelimit-reset-tokens") || "";
  const resetMatch = reset.match(/([\d.]+)\s*(ms|s|m)/i);
  if (resetMatch) {
    const amount = Number(resetMatch[1]);
    const unit = resetMatch[2].toLowerCase();
    const multiplier = unit === "m" ? 60000 : unit === "s" ? 1000 : 1;
    return Math.min(amount * multiplier + 250, 30000);
  }
  const bodyMatch = message.match(/try again in\s+([\d.]+)\s*s/i);
  if (bodyMatch) return Math.min(Number(bodyMatch[1]) * 1000 + 250, 30000);
  return Math.min(1000 * 2 ** (attempt + 2), 15000);
}

function extractJson(text: string): unknown {
  const fenced = text.match(/```json([\s\S]*?)```/i);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) throw new Error("Model did not return JSON.");
  return JSON.parse(raw.slice(start, end + 1));
}

function rawSnippet(raw: string): string {
  if (!raw) return "";
  return ` Raw response: ${raw.slice(0, 800)}`;
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function groqJson<T>(
  schema: ZodSchema<T>,
  input: {
    system: string;
    user: string;
    model?: string;
    maxCompletionTokens?: number;
    schemaHint?: string;
  },
): Promise<{ data: T; raw: string; usage?: GroqUsage; latencyMs: number; model: string }> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new GroqUnavailableError("GROQ_API_KEY is not configured. Agent processing cannot run.");
  }
  const model = input.model || process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL;
  let lastError: Error | null = null;
  let validationHint = "";

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const started = Date.now();
    let raw = "";
    try {
      const system = [
        input.system,
        input.schemaHint ? `\n\nRequired JSON fields:\n${input.schemaHint}` : "",
        validationHint,
      ].join("");

      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_completion_tokens: input.maxCompletionTokens ?? 2000,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: input.user },
          ],
        }),
      });
      const body = await response.json() as {
        error?: { message?: string };
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };
      if (!response.ok) {
        const message = body.error?.message || `Groq request failed (${response.status})`;
        if (response.status === 429 || response.status >= 500) {
          lastError = new Error(message);
          await sleep(retryDelayMs(response, message, attempt));
          continue;
        }
        throw new Error(message);
      }
      raw = body.choices?.[0]?.message?.content || "";
      const parsed = extractJson(raw);
      const data = schema.parse(parsed);
      const usage = body.usage
        ? {
            prompt: body.usage.prompt_tokens ?? 0,
            completion: body.usage.completion_tokens ?? 0,
            total: body.usage.total_tokens ?? 0,
          }
        : undefined;
      return { data, raw, usage, latencyMs: Date.now() - started, model };
    } catch (error) {
      if (error instanceof z.ZodError) {
        const fields = error.issues.map((issue) => issue.path.join(".")).join(", ");
        lastError = new Error(`Structured output invalid: ${fields}.${rawSnippet(raw)}`);
        validationHint = " Previous JSON did not match the required fields. Return one complete JSON object with every requested property, correct value types, and no markdown.";
        continue;
      }
      const message = error instanceof Error ? error.message : "Groq request failed";
      lastError = new Error(`${message}${rawSnippet(raw)}`);
      if (error instanceof GroqUnavailableError) throw error;
      if (/json/i.test(message)) {
        validationHint = " Previous response was not valid JSON. Return one complete JSON object only, with every requested property and no markdown.";
      }
      if (attempt < 2) await sleep(400 * 2 ** attempt);
    }
  }
  if (lastError?.message.includes("Rate limit reached") || lastError?.message.includes("429")) {
    throw new GroqUnavailableError(`Groq rate limit persisted after retries: ${lastError.message}`);
  }
  throw lastError || new Error("Groq request failed");
}
