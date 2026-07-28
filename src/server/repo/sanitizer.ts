import { generateText } from "ai";
import { prisma } from "@/lib/prisma";
import { serverEnv } from "@/lib/env";
import { AppError, LlmError, NotFoundError } from "@/server/errors";
import { llmAbortSignal, resolveModel } from "@/server/llm/gateway";
import { SANITIZER_PROMPT } from "@/server/llm/prompts";
import {
  listRepositoryFiles,
  readRepositoryFile,
  resolveCommitSha,
} from "@/server/repo/github";

const MAX_FILE_BYTES = 60_000;
const MAX_FILES = 200;
const SANITIZABLE = /\.(ts|tsx|js|jsx|py|go|rb|java|kt|cs|php|rs|sql|ya?ml|json|env|tf|ipynb)$/i;

const SECRET_PATTERNS: RegExp[] = [
  /gh[pousr]_[A-Za-z0-9]{16,}/,
  /glpat-[A-Za-z0-9_-]{16,}/,
  /sk-[A-Za-z0-9]{20,}/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*['"][^'"]{8,}['"]/i,
];

/** Values the sanitizer itself (or a template) writes, which must not re-trip the scan. */
const PLACEHOLDER = /^(?:[Xx*]+|(?:REDACTED|PLACEHOLDER|CHANGEME|DUMMY|EXAMPLE|FAKE|TODO|YOUR)[A-Z0-9_-]*)$/;

export type SanitizationReport = {
  filesConsidered: number;
  filesRewritten: number;
  filesSkipped: number;
  secretsFoundBefore: number;
  secretsRemainingAfter: number;
  promptTokens: number;
  completionTokens: number;
};

/**
 * Cheap pre/post scan around the LLM pass. Placeholder literals are ignored so a
 * correctly sanitized file is not rejected for containing `"REDACTED_TOKEN"`.
 */
export function countSecretHits(content: string): number {
  const withoutPlaceholders = content.replace(
    /['"]([^'"]{1,64})['"]/g,
    (match, literal: string) => (PLACEHOLDER.test(literal) ? '""' : match),
  );
  return SECRET_PATTERNS.reduce(
    (total, pattern) => total + (pattern.test(withoutPlaceholders) ? 1 : 0),
    0,
  );
}

/**
 * Mode 4 pipeline: fetch the employer tree at a pinned commit, run every
 * sanitizable file through the obfuscation prompt, then re-scan the output. A
 * file whose sanitized version still trips a secret pattern is dropped rather
 * than shipped, and the snapshot is only marked READY when nothing leaks.
 *
 * The rewritten bundle is stored as an immutable snapshot: candidates always get
 * the same tree, and the original employer code never reaches a sandbox.
 */
export async function sanitizeRepository({
  repositoryConfigId,
  model,
}: {
  repositoryConfigId: string;
  model: string;
}): Promise<{ snapshotId: string; files: Record<string, string>; report: SanitizationReport }> {
  const config = await prisma.repositoryConfig.findUnique({
    where: { id: repositoryConfigId },
  });
  if (!config) throw new NotFoundError("RepositoryConfig", repositoryConfigId);
  if (config.mode !== "ENTERPRISE_ADHOC_SANITIZED") {
    throw new AppError(
      "wrong_mode",
      `Repository ${repositoryConfigId} is not in ENTERPRISE_ADHOC_SANITIZED mode`,
    );
  }
  if (!config.gitUrl) {
    throw new AppError("missing_git_url", "Sanitization needs a source repository");
  }

  const token = serverEnv().GIT_INSTALLATION_TOKEN;
  const commitSha =
    config.commitSha ?? (await resolveCommitSha(config.gitUrl, config.gitRef, token));

  const snapshot = await prisma.sanitizedSnapshot.create({
    data: { repositoryConfigId, model, status: "RUNNING" },
  });

  try {
    const tree = await listRepositoryFiles(config.gitUrl, commitSha, token);
    const candidates = tree
      .filter((entry) => SANITIZABLE.test(entry.path) && entry.size <= MAX_FILE_BYTES)
      .slice(0, MAX_FILES);

    const languageModel = resolveModel(model);
    const files: Record<string, string> = {};
    const report: SanitizationReport = {
      filesConsidered: candidates.length,
      filesRewritten: 0,
      filesSkipped: 0,
      secretsFoundBefore: 0,
      secretsRemainingAfter: 0,
      promptTokens: 0,
      completionTokens: 0,
    };

    for (const entry of candidates) {
      const original = await readRepositoryFile(
        config.gitUrl,
        commitSha,
        entry.path,
        token,
      );
      report.secretsFoundBefore += countSecretHits(original);

      let sanitized: string;
      try {
        const result = await generateText({
          model: languageModel,
          system: SANITIZER_PROMPT,
          prompt: `Fichier : ${entry.path}\n\n${original}`,
          abortSignal: llmAbortSignal(),
        });
        sanitized = result.text.trim();
        report.promptTokens += result.usage.inputTokens ?? 0;
        report.completionTokens += result.usage.outputTokens ?? 0;
      } catch (cause) {
        throw new LlmError(`Sanitization failed on ${entry.path}`, 502, { cause });
      }

      const remaining = countSecretHits(sanitized);
      if (sanitized.length === 0 || remaining > 0) {
        report.filesSkipped += 1;
        report.secretsRemainingAfter += remaining;
        continue;
      }
      files[entry.path] = sanitized;
      report.filesRewritten += 1;
    }

    if (report.filesRewritten === 0) {
      throw new AppError(
        "sanitization_empty",
        "No file survived sanitization — refusing to build an empty exercise",
        502,
      );
    }

    await prisma.$transaction([
      prisma.sanitizedSnapshot.update({
        where: { id: snapshot.id },
        data: { status: "READY", report, completedAt: new Date() },
      }),
      prisma.repositoryConfig.update({
        where: { id: repositoryConfigId },
        data: { commitSha },
      }),
    ]);

    return { snapshotId: snapshot.id, files, report };
  } catch (error) {
    await prisma.sanitizedSnapshot.update({
      where: { id: snapshot.id },
      data: {
        status: "FAILED",
        error: error instanceof Error ? error.message : "unknown error",
        completedAt: new Date(),
      },
    });
    throw error;
  }
}
