import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { serverEnv } from "@/lib/env";
import { LlmError } from "@/server/errors";

type ProviderId = "openai" | "anthropic" | "deepseek" | "google" | "openai-compatible";

type ModelDescriptor = {
  provider: ProviderId;
  /** Provider-side model id, which may differ from the employer-facing value. */
  target: string;
  label: string;
  /**
   * True for open-weights checkpoints (Gemma, DeepSeek, Qwen, Llama). Employers who
   * cannot send candidate code to a proprietary model can restrict themselves to these,
   * and it is the flag the audit uses to prove a run was made against an open model.
   */
  openWeights?: boolean;
};

/**
 * Allowlist of assistant/judge models an employer may select. Anything outside
 * this map is rejected so a stored config can never route traffic to an
 * unvetted endpoint.
 */
export const MODEL_CATALOG: Record<string, ModelDescriptor> = {
  "gpt-4o": { provider: "openai", target: "gpt-4o", label: "GPT-4o" },
  "gpt-4o-mini": {
    provider: "openai",
    target: "gpt-4o-mini",
    label: "GPT-4o mini",
  },
  "claude-3-5-sonnet": {
    provider: "anthropic",
    target: "claude-3-5-sonnet-latest",
    label: "Claude 3.5 Sonnet",
  },
  "claude-sonnet-4": {
    provider: "anthropic",
    target: "claude-sonnet-4-latest",
    label: "Claude Sonnet 4",
  },
  "deepseek-coder": {
    provider: "deepseek",
    target: "deepseek-coder",
    label: "DeepSeek Coder",
    openWeights: true,
  },
  "gemma-4-31b": {
    provider: "google",
    target: "gemma-4-31b-it",
    label: "Gemma 4 31B (open weights)",
    openWeights: true,
  },
  "gemma-4-26b": {
    provider: "google",
    target: "gemma-4-26b-a4b-it",
    label: "Gemma 4 26B A4B (open weights)",
    openWeights: true,
  },
  "gemini-2.5-flash": {
    provider: "google",
    target: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
  },
  // Escape hatch for an employer serving its own checkpoint (vLLM, Ollama, TGI):
  // the weights never leave their infrastructure. The endpoint is deployment-level
  // configuration, not something a stored config can point anywhere it likes.
  "self-hosted": {
    provider: "openai-compatible",
    target: "",
    label: "Self-hosted open-weights model",
    openWeights: true,
  },
};

export type ModelId = keyof typeof MODEL_CATALOG;

export function isKnownModel(modelId: string): boolean {
  return modelId in MODEL_CATALOG;
}

export function isOpenWeightsModel(modelId: string): boolean {
  return MODEL_CATALOG[modelId]?.openWeights === true;
}

/**
 * Resolves an employer-selected model id into a configured provider client.
 * Throws a 4xx (not a 5xx) when the deployment lacks the matching credential so
 * the settings UI can tell the employer what to fix.
 */
export function resolveModel(modelId: string): LanguageModel {
  const descriptor = MODEL_CATALOG[modelId];
  if (!descriptor) {
    throw new LlmError(`Model ${modelId} is not part of the allowlist`, 400, {
      code: "unknown_model",
    });
  }
  const env = serverEnv();
  switch (descriptor.provider) {
    case "openai": {
      if (!env.OPENAI_API_KEY) throw missingKey("OPENAI_API_KEY", descriptor.label);
      return createOpenAI({ apiKey: env.OPENAI_API_KEY })(descriptor.target);
    }
    case "anthropic": {
      if (!env.ANTHROPIC_API_KEY)
        throw missingKey("ANTHROPIC_API_KEY", descriptor.label);
      return createAnthropic({ apiKey: env.ANTHROPIC_API_KEY })(descriptor.target);
    }
    case "deepseek": {
      if (!env.DEEPSEEK_API_KEY)
        throw missingKey("DEEPSEEK_API_KEY", descriptor.label);
      return createOpenAI({
        apiKey: env.DEEPSEEK_API_KEY,
        baseURL: "https://api.deepseek.com/v1",
      })(descriptor.target);
    }
    case "google": {
      if (!env.GOOGLE_API_KEY) throw missingKey("GOOGLE_API_KEY", descriptor.label);
      return createGoogleGenerativeAI({ apiKey: env.GOOGLE_API_KEY })(descriptor.target);
    }
    case "openai-compatible": {
      if (!env.OPENAI_COMPAT_BASE_URL || !env.OPENAI_COMPAT_MODEL) {
        throw missingKey("OPENAI_COMPAT_BASE_URL / OPENAI_COMPAT_MODEL", descriptor.label);
      }
      return createOpenAI({
        // A local vLLM/Ollama server usually needs no key; send a placeholder so the
        // SDK does not refuse to build the client.
        apiKey: env.OPENAI_COMPAT_API_KEY ?? "not-required",
        baseURL: env.OPENAI_COMPAT_BASE_URL,
      })(env.OPENAI_COMPAT_MODEL);
    }
  }
}

function missingKey(variable: string, label: string): LlmError {
  return new LlmError(
    `${label} is selected but ${variable} is not configured on this deployment`,
    400,
    { code: "missing_provider_key" },
  );
}

/** Abort signal every model call is wired to, so a hung provider cannot pin a route. */
export function llmAbortSignal(timeoutMs = serverEnv().LLM_TIMEOUT_MS): AbortSignal {
  return AbortSignal.timeout(timeoutMs);
}

export function countedTokens(usage: {
  inputTokens: number | undefined;
  outputTokens: number | undefined;
}): { promptTokens: number; completionTokens: number } {
  return {
    promptTokens: usage.inputTokens ?? 0,
    completionTokens: usage.outputTokens ?? 0,
  };
}
