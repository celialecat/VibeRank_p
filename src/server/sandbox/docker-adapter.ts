import { PassThrough } from "node:stream";
import Docker from "dockerode";
import { serverEnv } from "@/lib/env";
import { SandboxError, TimeoutError } from "@/server/errors";
import { quoteCommand } from "@/server/sandbox/command";
import type {
  CreateSandboxOptions,
  ExecOptions,
  ExecResult,
  SandboxAdapter,
  SandboxHandle,
} from "@/server/sandbox/types";

const SHELL = ["/bin/sh", "-lc"] as const;

/**
 * Container isolation through the local Docker daemon: no capabilities, no new
 * privileges, capped memory/CPU/pids and no network unless the employer opted in.
 * Used for self-hosted deployments and local development; E2B covers managed
 * microVM isolation.
 */
export class DockerSandboxAdapter implements SandboxAdapter {
  readonly provider = "DOCKER" as const;
  private readonly docker: Docker;

  constructor(docker: Docker = new Docker()) {
    this.docker = docker;
  }

  async create({
    sessionId,
    policy,
    workdir,
  }: CreateSandboxOptions): Promise<SandboxHandle> {
    const env = serverEnv();
    try {
      const container = await this.docker.createContainer({
        Image: env.SANDBOX_IMAGE,
        name: `viberank-${sessionId}`,
        Cmd: ["sleep", String(Math.ceil((policy.timeLimitMin * 60_000) / 1000))],
        WorkingDir: workdir,
        Env: ["HOME=/home/candidate", `WORKDIR=${workdir}`],
        User: "candidate",
        Labels: { "viberank.session": sessionId },
        HostConfig: {
          AutoRemove: true,
          NetworkMode: policy.allowInternet ? "bridge" : "none",
          Memory: policy.memoryMb * 1024 * 1024,
          MemorySwap: policy.memoryMb * 1024 * 1024,
          NanoCpus: Math.round(policy.cpus * 1e9),
          PidsLimit: 512,
          CapDrop: ["ALL"],
          SecurityOpt: ["no-new-privileges"],
          ReadonlyRootfs: true,
          Tmpfs: { "/tmp": "rw,noexec,nosuid,size=256m" },
          Binds: [`viberank-${sessionId}-work:${workdir}`],
        },
      });
      await container.start();
      return { provider: this.provider, id: container.id, workdir };
    } catch (cause) {
      throw new SandboxError("Could not start the sandbox container", { cause });
    }
  }

  async exec(
    handle: SandboxHandle,
    command: readonly string[],
    options: ExecOptions = {},
  ): Promise<ExecResult> {
    const env = serverEnv();
    const timeoutMs = options.timeoutMs ?? env.EXEC_TIMEOUT_MS;
    const startedAt = Date.now();
    const container = this.docker.getContainer(handle.id);

    let exec: Docker.Exec;
    try {
      exec = await container.exec({
        Cmd: [...SHELL, quoteCommand(command)],
        WorkingDir: options.cwd ?? handle.workdir,
        Env: Object.entries(options.env ?? {}).map(
          ([key, value]) => `${key}=${value}`,
        ),
        AttachStdout: true,
        AttachStderr: true,
      });
    } catch (cause) {
      throw new SandboxError(`Sandbox ${handle.id} is not running`, { cause });
    }

    const stream = await exec.start({ hijack: true, Detach: false });
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    stdout.on("data", (chunk: Buffer) => out.push(chunk));
    stderr.on("data", (chunk: Buffer) => err.push(chunk));
    this.docker.modem.demuxStream(stream, stdout, stderr);

    const finished = new Promise<void>((resolve, reject) => {
      stream.on("end", resolve);
      stream.on("error", reject);
    });

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      stream.destroy();
    }, timeoutMs);

    try {
      await finished;
    } catch (cause) {
      if (!timedOut) {
        throw new SandboxError("Sandbox exec stream failed", { cause });
      }
    } finally {
      clearTimeout(timer);
      stdout.end();
      stderr.end();
    }

    if (timedOut) {
      throw new TimeoutError(`Command in sandbox ${handle.id}`, timeoutMs);
    }

    const inspected = await exec.inspect();
    return {
      exitCode: inspected.ExitCode ?? 0,
      stdout: Buffer.concat(out).toString("utf8"),
      stderr: Buffer.concat(err).toString("utf8"),
      durationMs: Date.now() - startedAt,
    };
  }

  async writeFile(
    handle: SandboxHandle,
    path: string,
    content: string,
  ): Promise<void> {
    const encoded = Buffer.from(content, "utf8").toString("base64");
    const written = await this.exec(handle, [
      "sh",
      "-c",
      `mkdir -p "$(dirname "$1")" && printf %s "$2" | base64 -d > "$1"`,
      "sh",
      path,
      encoded,
    ]);
    if (written.exitCode !== 0) {
      throw new SandboxError(`Could not write ${path}: ${written.stderr}`);
    }
  }

  async lockdownNetwork(handle: SandboxHandle): Promise<void> {
    const container = this.docker.getContainer(handle.id);
    try {
      const inspected = await container.inspect();
      const networks = Object.keys(inspected.NetworkSettings.Networks ?? {});
      for (const name of networks) {
        if (name === "none") continue;
        await this.docker.getNetwork(name).disconnect({ Container: handle.id });
      }
    } catch (cause) {
      throw new SandboxError(
        `Could not cut egress for sandbox ${handle.id} — refusing to keep it online`,
        { cause },
      );
    }
  }

  async readFile(handle: SandboxHandle, path: string): Promise<string> {
    const result = await this.exec(handle, ["cat", path]);
    if (result.exitCode !== 0) {
      throw new SandboxError(`Could not read ${path}: ${result.stderr}`);
    }
    return result.stdout;
  }

  async destroy(handle: SandboxHandle): Promise<void> {
    try {
      await this.docker.getContainer(handle.id).remove({ force: true, v: true });
    } catch {
      // AutoRemove may have already reaped it.
    }
  }
}
