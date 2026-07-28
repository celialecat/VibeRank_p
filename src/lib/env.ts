import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  OPENAI_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  DEEPSEEK_API_KEY: z.string().min(1).optional(),
  /** Google AI Studio, which serves the open-weights Gemma checkpoints as well as Gemini. */
  GOOGLE_API_KEY: z.string().min(1).optional(),
  /** Alias used by some Google AI SDK examples and local .env files. */
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().min(1).optional(),
  /** OpenAI-compatible endpoint for an employer-hosted open-weights model (vLLM, Ollama). */
  OPENAI_COMPAT_BASE_URL: z.string().url().optional(),
  OPENAI_COMPAT_MODEL: z.string().min(1).optional(),
  OPENAI_COMPAT_API_KEY: z.string().min(1).optional(),
  E2B_API_KEY: z.string().min(1).optional(),
  /** Which isolation backend the session orchestrator spawns. */
  SANDBOX_PROVIDER: z.enum(["E2B", "DOCKER"]).default("DOCKER"),
  SANDBOX_IMAGE: z.string().default("viberank/sandbox:node20"),
  SANDBOX_E2B_TEMPLATE: z.string().default("base"),
  SANDBOX_MEMORY_MB: z.coerce.number().int().positive().default(2048),
  SANDBOX_CPUS: z.coerce.number().positive().default(2),
  SANDBOX_TTL_MS: z.coerce.number().int().positive().default(90 * 60_000),
  EXEC_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(90_000),
  /**
   * Installation token used to clone private employer repositories. Read only
   * on the server, injected into the sandbox as a short-lived env var and never
   * returned by any API route.
   */
  GIT_INSTALLATION_TOKEN: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | null = null;

/** Validated server-side configuration. Throws once, at first use, if invalid. */
export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse({
    ...process.env,
    GOOGLE_API_KEY:
      process.env.GOOGLE_API_KEY ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY,
  });
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment — ${issues}`);
  }
  cached = parsed.data;
  return cached;
}
