import type { EmployerConfigModel } from "@/generated/prisma/models";
import type { SandboxProvider } from "@/generated/prisma/enums";
import { serverEnv } from "@/lib/env";
import { DockerSandboxAdapter } from "@/server/sandbox/docker-adapter";
import { E2bSandboxAdapter } from "@/server/sandbox/e2b-adapter";
import type { SandboxAdapter, SandboxPolicy } from "@/server/sandbox/types";

const adapters = new Map<SandboxProvider, SandboxAdapter>();

export function getSandboxAdapter(provider?: SandboxProvider): SandboxAdapter {
  const kind = provider ?? serverEnv().SANDBOX_PROVIDER;
  const existing = adapters.get(kind);
  if (existing) return existing;
  const adapter: SandboxAdapter =
    kind === "E2B" ? new E2bSandboxAdapter() : new DockerSandboxAdapter();
  adapters.set(kind, adapter);
  return adapter;
}

/** Turns the employer policy row into the isolation limits the adapter enforces. */
export function toSandboxPolicy(config: EmployerConfigModel): SandboxPolicy {
  const env = serverEnv();
  return {
    allowTerminal: config.allowTerminal,
    allowBrowser: config.allowBrowser,
    allowLinter: config.allowLinter,
    allowInternet: config.allowInternet,
    timeLimitMin: config.timeLimitMin,
    memoryMb: env.SANDBOX_MEMORY_MB,
    cpus: env.SANDBOX_CPUS,
  };
}

export const SANDBOX_WORKDIR = "/workspace/exercise";
