import type { SandboxProvider } from "@/generated/prisma/enums";

/** Tool matrix the employer unlocked for a session, enforced at the boundary. */
export type SandboxPolicy = {
  allowTerminal: boolean;
  allowBrowser: boolean;
  allowLinter: boolean;
  /** When false the sandbox runs with no network after the repo is fetched. */
  allowInternet: boolean;
  timeLimitMin: number;
  memoryMb: number;
  cpus: number;
};

export type CreateSandboxOptions = {
  sessionId: string;
  policy: SandboxPolicy;
  /** Absolute path the exercise is checked out into. */
  workdir: string;
};

export type SandboxHandle = {
  provider: SandboxProvider;
  /** Provider-side identifier (E2B sandbox id or Docker container id). */
  id: string;
  workdir: string;
};

export type ExecOptions = {
  cwd?: string;
  timeoutMs?: number;
  /** Injected for a single command only — never persisted or logged. */
  env?: Record<string, string>;
};

export type ExecResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
};

export interface SandboxAdapter {
  readonly provider: SandboxProvider;
  create(options: CreateSandboxOptions): Promise<SandboxHandle>;
  exec(
    handle: SandboxHandle,
    command: readonly string[],
    options?: ExecOptions,
  ): Promise<ExecResult>;
  writeFile(handle: SandboxHandle, path: string, content: string): Promise<void>;
  /**
   * Cuts egress after ingestion, for exercises that needed the network only to
   * fetch the repository.
   */
  lockdownNetwork(handle: SandboxHandle): Promise<void>;
  readFile(handle: SandboxHandle, path: string): Promise<string>;
  /** Idempotent: destroying an already-dead sandbox must not throw. */
  destroy(handle: SandboxHandle): Promise<void>;
}
