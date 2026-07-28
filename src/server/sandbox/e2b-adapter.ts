import { CommandExitError, Sandbox } from "e2b";
import { serverEnv } from "@/lib/env";
import { SandboxError } from "@/server/errors";
import type {
  CreateSandboxOptions,
  ExecOptions,
  ExecResult,
  SandboxAdapter,
  SandboxHandle,
} from "@/server/sandbox/types";
import { quoteCommand } from "@/server/sandbox/command";

/**
 * Firecracker microVM isolation through E2B. One sandbox per session, killed as
 * soon as the session is submitted or the TTL expires.
 */
export class E2bSandboxAdapter implements SandboxAdapter {
  readonly provider = "E2B" as const;

  private async connect(handle: SandboxHandle): Promise<Sandbox> {
    const env = serverEnv();
    try {
      return await Sandbox.connect(handle.id, { apiKey: env.E2B_API_KEY });
    } catch (cause) {
      throw new SandboxError(`E2B sandbox ${handle.id} is no longer reachable`, {
        cause,
      });
    }
  }

  async create({
    sessionId,
    policy,
    workdir,
  }: CreateSandboxOptions): Promise<SandboxHandle> {
    const env = serverEnv();
    if (!env.E2B_API_KEY) {
      throw new SandboxError("E2B_API_KEY is not configured");
    }
    try {
      const sandbox = await Sandbox.create(env.SANDBOX_E2B_TEMPLATE, {
        apiKey: env.E2B_API_KEY,
        metadata: { sessionId, product: "viberank" },
        timeoutMs: Math.min(policy.timeLimitMin * 60_000, env.SANDBOX_TTL_MS),
        allowInternetAccess: policy.allowInternet,
      });
      await sandbox.files.makeDir(workdir);
      return { provider: this.provider, id: sandbox.sandboxId, workdir };
    } catch (cause) {
      throw new SandboxError("Could not provision an E2B sandbox", { cause });
    }
  }

  async exec(
    handle: SandboxHandle,
    command: readonly string[],
    options: ExecOptions = {},
  ): Promise<ExecResult> {
    const env = serverEnv();
    const sandbox = await this.connect(handle);
    const startedAt = Date.now();
    try {
      const result = await sandbox.commands.run(quoteCommand(command), {
        cwd: options.cwd ?? handle.workdir,
        envs: options.env,
        timeoutMs: options.timeoutMs ?? env.EXEC_TIMEOUT_MS,
      });
      return {
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
        durationMs: Date.now() - startedAt,
      };
    } catch (cause) {
      if (cause instanceof CommandExitError) {
        return {
          exitCode: cause.exitCode,
          stdout: cause.stdout,
          stderr: cause.stderr,
          durationMs: Date.now() - startedAt,
        };
      }
      throw new SandboxError(`Command failed inside sandbox ${handle.id}`, {
        cause,
      });
    }
  }

  async writeFile(
    handle: SandboxHandle,
    path: string,
    content: string,
  ): Promise<void> {
    const sandbox = await this.connect(handle);
    await sandbox.files.write(path, content);
  }

  /**
   * E2B fixes the network policy at creation time, so egress for clone-based modes
   * is scoped through `allowInternetAccess` instead of being revoked afterwards.
   */
  async lockdownNetwork(): Promise<void> {
    return;
  }

  async readFile(handle: SandboxHandle, path: string): Promise<string> {
    const sandbox = await this.connect(handle);
    return sandbox.files.read(path);
  }

  async destroy(handle: SandboxHandle): Promise<void> {
    try {
      const sandbox = await this.connect(handle);
      await sandbox.kill();
    } catch {
      // Already gone (TTL reached or killed by a previous submit) — nothing to do.
    }
  }
}
