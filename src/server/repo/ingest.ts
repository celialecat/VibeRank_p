import { z } from "zod";
import type { RepositoryConfigModel } from "@/generated/prisma/models";
import { serverEnv } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { AppError, SandboxError } from "@/server/errors";
import { parseRepoUrl, resolveCommitSha } from "@/server/repo/github";
import { sanitizeRepository } from "@/server/repo/sanitizer";
import { redactSecrets } from "@/server/sandbox/command";
import type { SandboxAdapter, SandboxHandle } from "@/server/sandbox/types";

const curatedFilesSchema = z.record(z.string(), z.string());

export type IngestResult = {
  commitSha: string | null;
  /** Commit the diff is measured against once the candidate starts working. */
  baselineSha: string;
  filesSeeded: number;
  repoBytes: number;
};

/**
 * Puts the exercise codebase inside an already-running sandbox, according to the
 * employer-selected mode. Nothing here ever returns credentials to the caller:
 * tokens are read from the server env and injected into a single exec.
 */
export async function ingestRepository({
  repositoryConfig,
  adapter,
  handle,
}: {
  repositoryConfig: RepositoryConfigModel;
  adapter: SandboxAdapter;
  handle: SandboxHandle;
}): Promise<IngestResult> {
  switch (repositoryConfig.mode) {
    case "OPEN_SOURCE":
      return cloneWithGit({ repositoryConfig, adapter, handle, authenticated: false });
    case "ENTERPRISE_RAW":
      return cloneWithGit({ repositoryConfig, adapter, handle, authenticated: true });
    case "PLATFORM_CURATED":
      return seedCurated({ repositoryConfig, adapter, handle });
    case "ENTERPRISE_ADHOC_SANITIZED":
      return seedSanitized({ repositoryConfig, adapter, handle });
    default:
      throw new AppError(
        "unsupported_mode",
        `Ingestion mode ${repositoryConfig.mode} is not supported`,
      );
  }
}

async function cloneWithGit({
  repositoryConfig,
  adapter,
  handle,
  authenticated,
}: {
  repositoryConfig: RepositoryConfigModel;
  adapter: SandboxAdapter;
  handle: SandboxHandle;
  authenticated: boolean;
}): Promise<IngestResult> {
  if (!repositoryConfig.gitUrl) {
    throw new AppError("missing_git_url", "This mode requires a repository URL");
  }
  const token = authenticated ? serverEnv().GIT_INSTALLATION_TOKEN : undefined;
  if (authenticated && !token) {
    throw new AppError(
      "missing_installation_token",
      "ENTERPRISE_RAW needs GIT_INSTALLATION_TOKEN to be provisioned",
      500,
    );
  }

  // Pin the tree so two candidates never solve a different snapshot.
  const commitSha =
    repositoryConfig.commitSha ??
    (await resolveCommitSha(repositoryConfig.gitUrl, repositoryConfig.gitRef, token));
  const { owner, repo } = parseRepoUrl(repositoryConfig.gitUrl);
  const cloneUrl = authenticated
    ? `https://x-access-token:$GIT_TOKEN@github.com/${owner}/${repo}.git`
    : `https://github.com/${owner}/${repo}.git`;

  const clone = await adapter.exec(
    handle,
    [
      "sh",
      "-c",
      [
        `git init -q "${handle.workdir}"`,
        `cd "${handle.workdir}"`,
        `git remote add origin "${cloneUrl}"`,
        `git -c protocol.version=2 fetch -q --depth 1 origin ${commitSha}`,
        "git checkout -q FETCH_HEAD",
        // The token must not survive the clone.
        "git remote remove origin",
        "rm -rf .git/config.lock",
      ].join(" && "),
    ],
    {
      env: token ? { GIT_TOKEN: token } : undefined,
      timeoutMs: 180_000,
    },
  );
  if (clone.exitCode !== 0) {
    throw new SandboxError(
      `Clone of ${owner}/${repo}@${commitSha.slice(0, 7)} failed: ${redactSecrets(clone.stderr)}`,
    );
  }

  await prisma.repositoryConfig.update({
    where: { id: repositoryConfig.id },
    data: { commitSha },
  });

  const baselineSha = await commitBaseline(adapter, handle);
  return {
    commitSha,
    baselineSha,
    filesSeeded: await countFiles(adapter, handle),
    repoBytes: await measureRepoBytes(adapter, handle),
  };
}

async function seedCurated({
  repositoryConfig,
  adapter,
  handle,
}: {
  repositoryConfig: RepositoryConfigModel;
  adapter: SandboxAdapter;
  handle: SandboxHandle;
}): Promise<IngestResult> {
  if (!repositoryConfig.curatedSlug) {
    throw new AppError("missing_curated_slug", "PLATFORM_CURATED needs a curatedSlug");
  }
  const curated = await prisma.curatedRepository.findUnique({
    where: { slug: repositoryConfig.curatedSlug },
  });
  if (!curated) {
    throw new AppError(
      "curated_repo_missing",
      `No curated repository with slug ${repositoryConfig.curatedSlug}`,
      404,
    );
  }
  const files = curatedFilesSchema.parse(curated.files);
  return writeTree({ adapter, handle, files, commitSha: null });
}

async function seedSanitized({
  repositoryConfig,
  adapter,
  handle,
}: {
  repositoryConfig: RepositoryConfigModel;
  adapter: SandboxAdapter;
  handle: SandboxHandle;
}): Promise<IngestResult> {
  const { files } = await sanitizeRepository({
    repositoryConfigId: repositoryConfig.id,
    model: "gpt-4o",
  });
  return writeTree({
    adapter,
    handle,
    files,
    commitSha: repositoryConfig.commitSha ?? null,
  });
}

async function writeTree({
  adapter,
  handle,
  files,
  commitSha,
}: {
  adapter: SandboxAdapter;
  handle: SandboxHandle;
  files: Record<string, string>;
  commitSha: string | null;
}): Promise<IngestResult> {
  let repoBytes = 0;
  for (const [path, content] of Object.entries(files)) {
    assertSafeRelativePath(path);
    await adapter.writeFile(handle, `${handle.workdir}/${path}`, content);
    repoBytes += Buffer.byteLength(content, "utf8");
  }
  const baselineSha = await commitBaseline(adapter, handle);
  return {
    commitSha,
    baselineSha,
    filesSeeded: Object.keys(files).length,
    repoBytes,
  };
}

function assertSafeRelativePath(path: string): void {
  if (path.startsWith("/") || path.split("/").includes("..")) {
    throw new AppError("unsafe_path", `Refusing to seed path ${path}`);
  }
}

/**
 * Commits the pristine tree so `git diff` later measures exactly what the
 * candidate and the agent changed, whatever the ingestion mode.
 */
async function commitBaseline(
  adapter: SandboxAdapter,
  handle: SandboxHandle,
): Promise<string> {
  const result = await adapter.exec(handle, [
    "sh",
    "-c",
    [
      `cd "${handle.workdir}"`,
      "git init -q .",
      "git config user.email harness@viberank.local",
      "git config user.name viberank-harness",
      "git add -A",
      'git commit -q --allow-empty -m "viberank baseline"',
      "git rev-parse HEAD",
    ].join(" && "),
  ]);
  if (result.exitCode !== 0) {
    throw new SandboxError(`Could not snapshot the baseline: ${result.stderr}`);
  }
  return result.stdout.trim().split("\n").at(-1) ?? "";
}

async function countFiles(
  adapter: SandboxAdapter,
  handle: SandboxHandle,
): Promise<number> {
  const result = await adapter.exec(handle, [
    "sh",
    "-c",
    `cd "${handle.workdir}" && git ls-files | wc -l`,
  ]);
  return Number.parseInt(result.stdout.trim(), 10) || 0;
}

async function measureRepoBytes(
  adapter: SandboxAdapter,
  handle: SandboxHandle,
): Promise<number> {
  const result = await adapter.exec(handle, [
    "sh",
    "-c",
    `cd "${handle.workdir}" && git ls-files -z | xargs -0 wc -c | tail -1 | awk '{print $1}'`,
  ]);
  return Number.parseInt(result.stdout.trim(), 10) || 0;
}
