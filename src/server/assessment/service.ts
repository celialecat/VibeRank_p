import { z } from "zod";
import type { EmployerConfigModel, JudgeProblemModel } from "@/generated/prisma/models";
import type {
  ProblemDifficulty,
  ProblemOrigin,
  ProblemTrack,
} from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { serverEnv } from "@/lib/env";
import {
  AppError,
  ConflictError,
  NotFoundError,
  SandboxError,
} from "@/server/errors";
import { drawProblem } from "@/server/corpus/select";
import { MODEL_CATALOG, isKnownModel } from "@/server/llm/gateway";
import { ingestRepository } from "@/server/repo/ingest";
import {
  SANDBOX_WORKDIR,
  getSandboxAdapter,
  toSandboxPolicy,
} from "@/server/sandbox";
import type { SandboxHandle } from "@/server/sandbox/types";
import { redactSecrets } from "@/server/sandbox/command";
import { measureDiff, telemetryAnalyzer } from "@/server/telemetry/analyzer";

const hiddenTestsSchema = z.array(
  z.object({
    name: z.string(),
    command: z.string(),
    /** Weight is reserved for partial credit; the MVP counts tests equally. */
    weight: z.number().positive().default(1),
  }),
);

/** What the candidate UI is allowed to know about the employer configuration. */
export type EffectivePolicy = {
  agentModel: string;
  agentModelLabel: string;
  judgeSeverity: number;
  hintBudget: number;
  tokenBudget: number;
  timeLimitMin: number;
  tools: { terminal: boolean; browser: boolean; linter: boolean; internet: boolean };
};

export function toEffectivePolicy(config: EmployerConfigModel): EffectivePolicy {
  return {
    agentModel: config.agentModel,
    agentModelLabel: MODEL_CATALOG[config.agentModel]?.label ?? config.agentModel,
    judgeSeverity: config.judgeSeverity,
    hintBudget: config.hintBudget,
    tokenBudget: config.tokenBudget,
    timeLimitMin: config.timeLimitMin,
    tools: {
      terminal: config.allowTerminal,
      browser: config.allowBrowser,
      linter: config.allowLinter,
      internet: config.allowInternet,
    },
  };
}

async function requireEmployerConfig(organizationId: string): Promise<EmployerConfigModel> {
  const config = await prisma.employerConfig.findUnique({ where: { organizationId } });
  if (!config) {
    throw new AppError(
      "employer_config_missing",
      `Organization ${organizationId} has no employer configuration yet`,
      409,
    );
  }
  if (!isKnownModel(config.agentModel) || !isKnownModel(config.judgeModel)) {
    throw new AppError(
      "unsupported_model",
      "Employer configuration references a model that is no longer allowlisted",
      409,
    );
  }
  return config;
}

/**
 * Creates a session and, for vibe coding, provisions an isolated sandbox seeded
 * with the exercise. A failure at any step marks the session FAILED and tears the
 * sandbox down, so a crashed container never leaves a billable orphan.
 */
export async function createSession({
  assessmentId,
  candidateEmail,
  candidateName,
  draw,
}: {
  assessmentId: string;
  candidateEmail: string;
  candidateName?: string;
  /** Ask the bank for a problem instead of using the assessment's fixed one. */
  draw?: {
    track?: ProblemTrack;
    difficulty?: ProblemDifficulty;
    origin?: ProblemOrigin;
    excludeContaminated?: boolean;
  };
}) {
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    include: { repositoryConfig: true },
  });
  if (!assessment) throw new NotFoundError("Assessment", assessmentId);

  const config = await requireEmployerConfig(assessment.organizationId);
  const candidate = await prisma.user.upsert({
    where: { email: candidateEmail },
    create: { email: candidateEmail, name: candidateName, role: "CANDIDATE" },
    update: { name: candidateName ?? undefined },
  });

  // Drawn before the session row exists so an empty bank fails fast, without leaving a
  // CREATED session behind.
  const drawn =
    assessment.kind === "AI_JUDGE" && (draw || !assessment.problemId)
      ? await drawProblem({ track: "ALGORITHMS", ...draw })
      : null;

  const session = await prisma.assessmentSession.create({
    data: {
      assessmentId,
      candidateId: candidate.id,
      problemId: drawn?.id ?? null,
      status: assessment.kind === "AI_JUDGE" ? "RUNNING" : "PROVISIONING",
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + config.timeLimitMin * 60_000),
    },
  });

  if (assessment.kind === "AI_JUDGE") {
    return { session, policy: toEffectivePolicy(config), problem: drawn };
  }

  if (!assessment.repositoryConfig) {
    await failSession(session.id, "Assessment has no repository configuration");
    throw new AppError(
      "missing_repository_config",
      "A vibe coding assessment needs a repository configuration",
      409,
    );
  }

  const adapter = getSandboxAdapter();
  const mode = assessment.repositoryConfig.mode;
  // Only the clone-based modes need egress, and only until the tree is fetched.
  const needsEgressForIngest =
    mode === "OPEN_SOURCE" || mode === "ENTERPRISE_RAW";
  const policy = toSandboxPolicy(config);
  let handle: SandboxHandle | null = null;
  try {
    handle = await adapter.create({
      sessionId: session.id,
      policy: {
        ...policy,
        allowInternet: policy.allowInternet || needsEgressForIngest,
      },
      workdir: SANDBOX_WORKDIR,
    });
    const ingest = await ingestRepository({
      repositoryConfig: assessment.repositoryConfig,
      adapter,
      handle,
    });
    if (needsEgressForIngest && !policy.allowInternet) {
      await adapter.lockdownNetwork(handle);
    }
    const running = await prisma.assessmentSession.update({
      where: { id: session.id },
      data: {
        status: "RUNNING",
        sandboxProvider: adapter.provider,
        sandboxId: handle.id,
        workdir: handle.workdir,
        baselineSha: ingest.baselineSha,
      },
    });
    await prisma.telemetryLog.upsert({
      where: { sessionId: session.id },
      create: { sessionId: session.id, repoBytes: ingest.repoBytes },
      update: { repoBytes: ingest.repoBytes },
    });
    return { session: running, policy: toEffectivePolicy(config) };
  } catch (error) {
    if (handle) await adapter.destroy(handle);
    const message = error instanceof Error ? error.message : "sandbox provisioning failed";
    await failSession(session.id, redactSecrets(message));
    throw error;
  }
}

async function failSession(sessionId: string, reason: string): Promise<void> {
  await prisma.assessmentSession.update({
    where: { id: sessionId },
    data: { status: "FAILED", failureReason: reason.slice(0, 500) },
  });
}

export async function getSessionView(sessionId: string) {
  const session = await prisma.assessmentSession.findUnique({
    where: { id: sessionId },
    include: {
      problem: true,
      assessment: {
        include: {
          problem: true,
          repositoryConfig: true,
          organization: { include: { config: true } },
        },
      },
      telemetry: true,
      candidate: { select: { id: true, email: true, name: true } },
    },
  });
  if (!session) throw new NotFoundError("AssessmentSession", sessionId);
  const config = session.assessment.organization.config;
  if (!config) {
    throw new AppError(
      "employer_config_missing",
      "Employer configuration disappeared for this session",
      409,
    );
  }

  return {
    id: session.id,
    status: session.status,
    kind: session.assessment.kind,
    title: session.assessment.title,
    brief: session.assessment.brief,
    startedAt: session.startedAt,
    expiresAt: session.expiresAt,
    candidate: session.candidate,
    repository: session.assessment.repositoryConfig
      ? {
          mode: session.assessment.repositoryConfig.mode,
          label: session.assessment.repositoryConfig.label,
          // Deliberately no gitUrl / no tokenSecretRef for sanitized modes.
          commitSha:
            session.assessment.repositoryConfig.mode === "ENTERPRISE_ADHOC_SANITIZED"
              ? null
              : session.assessment.repositoryConfig.commitSha,
        }
      : null,
    problem: toCandidateProblem(session.problem ?? session.assessment.problem),
    policy: toEffectivePolicy(config),
    telemetry: session.telemetry,
    sandboxReady: session.status === "RUNNING" && session.sandboxId !== null,
  };
}

/** Statement only: `referenceSolution`, `unitTests` and hints stay server-side. */
function toCandidateProblem(problem: JudgeProblemModel | null) {
  if (!problem) return null;
  return {
    slug: problem.slug,
    title: problem.title,
    track: problem.track,
    origin: problem.origin,
    difficulty: problem.difficulty,
    statement: problem.statement,
    sourceRef: problem.sourceRef,
  };
}

export async function loadSandboxContext(sessionId: string) {
  const session = await prisma.assessmentSession.findUnique({
    where: { id: sessionId },
    include: { assessment: { include: { repositoryConfig: true } } },
  });
  if (!session) throw new NotFoundError("AssessmentSession", sessionId);
  if (!session.sandboxId || !session.sandboxProvider || !session.workdir) {
    throw new ConflictError(`Session ${sessionId} has no live sandbox`);
  }
  const adapter = getSandboxAdapter(session.sandboxProvider);
  const handle: SandboxHandle = {
    provider: session.sandboxProvider,
    id: session.sandboxId,
    workdir: session.workdir,
  };
  return { session, adapter, handle };
}

/**
 * Ends a vibe coding session: runs the hidden tests the candidate never saw,
 * measures the final diff against the ingestion baseline, scores the telemetry and
 * destroys the sandbox even when the tests blow up.
 */
export async function submitSession(sessionId: string) {
  const { session, adapter, handle } = await loadSandboxContext(sessionId);
  if (session.status !== "RUNNING") {
    // Submitting an expired session is allowed exactly once — the work is still worth
    // scoring — but a second submit, a failed or an already scored one is not.
    throw new ConflictError(
      `Session ${sessionId} is ${session.status.toLowerCase()} and cannot be submitted`,
    );
  }
  const env = serverEnv();
  const submittedAt = new Date();

  try {
    // A sandbox that died mid-session cannot be scored: fail loudly rather than
    // publish a zeroed report.
    const alive = await adapter.exec(handle, ["sh", "-c", "true"]);
    if (alive.exitCode !== 0) {
      throw new SandboxError(`Sandbox for session ${sessionId} is unhealthy`);
    }

    await prisma.assessmentSession.update({
      where: { id: sessionId },
      data: { status: "SUBMITTED", submittedAt },
    });
    await prisma.telemetryEvent.create({
      data: {
        sessionId,
        type: "SESSION_SUBMITTED",
        payload: {},
        occurredAt: submittedAt,
      },
    });

    const diff = await measureDiff({
      adapter,
      handle,
      baselineSha: session.baselineSha ?? "HEAD",
    });

    const parsedTests = hiddenTestsSchema.safeParse(
      session.assessment.repositoryConfig?.hiddenTests ?? [],
    );
    const tests = parsedTests.success ? parsedTests.data : [];
    let passed = 0;
    const results: { name: string; passed: boolean; output: string }[] = [];
    for (const test of tests) {
      const outcome = await adapter.exec(handle, ["sh", "-c", test.command], {
        timeoutMs: env.EXEC_TIMEOUT_MS,
      });
      const ok = outcome.exitCode === 0;
      if (ok) passed += 1;
      results.push({
        name: test.name,
        passed: ok,
        output: redactSecrets(`${outcome.stdout}\n${outcome.stderr}`).slice(-2000),
      });
    }

    const metrics = await telemetryAnalyzer.analyzeSession({
      sessionId,
      diff,
      hiddenTests: { passed, total: tests.length },
    });

    await prisma.assessmentSession.update({
      where: { id: sessionId },
      data: { status: "SCORED" },
    });
    return { metrics, hiddenTests: results };
  } catch (error) {
    await failSession(
      sessionId,
      error instanceof Error ? error.message : "submission failed",
    );
    throw error;
  } finally {
    await adapter.destroy(handle);
  }
}
