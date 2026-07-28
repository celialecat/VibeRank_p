import { z } from "zod";
import type { TelemetryEventModel } from "@/generated/prisma/models";
import { prisma } from "@/lib/prisma";
import { NotFoundError } from "@/server/errors";
import type { SandboxAdapter, SandboxHandle } from "@/server/sandbox/types";

const promptPayload = z.object({
  promptTokens: z.number().int().nonnegative().default(0),
  completionTokens: z.number().int().nonnegative().default(0),
  contextBytes: z.number().int().nonnegative().default(0),
});

const attachmentPayload = z.object({
  bytes: z.number().int().nonnegative(),
});

const reviewPayload = z.object({
  seconds: z.number().nonnegative(),
});

const hallucinationPayload = z.object({
  caught: z.boolean(),
});

const severityPayload = z.object({
  severity: z.enum(["low", "medium", "high"]).default("medium"),
});

const testPayload = z.object({
  beforeImplementation: z.boolean().default(false),
});

export type DiffStat = {
  linesAdded: number;
  linesRemoved: number;
  filesChanged: number;
};

export type ComputedMetrics = {
  turnarounds: number;
  promptTokens: number;
  completionTokens: number;
  contextBytes: number;
  repoBytes: number;
  contextEfficiency: number;
  linesAdded: number;
  linesRemoved: number;
  filesChanged: number;
  auditSeconds: number;
  hallucinationsPlanted: number;
  hallucinationsCaught: number;
  testsAuthoredBeforeImpl: number;
  securityIncidents: number;
  timeToSolveSeconds: number;
  hiddenTestsPassed: number;
  hiddenTestsTotal: number;
  score: number;
  breakdown: Record<string, number>;
};

/** `git diff --numstat` is stable across git versions, unlike `--stat` output. */
export function parseNumstat(numstat: string): DiffStat {
  let linesAdded = 0;
  let linesRemoved = 0;
  let filesChanged = 0;
  for (const line of numstat.split("\n")) {
    const match = line.trim().match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
    if (!match) continue;
    filesChanged += 1;
    if (match[1] !== "-") linesAdded += Number.parseInt(match[1], 10);
    if (match[2] !== "-") linesRemoved += Number.parseInt(match[2], 10);
  }
  return { linesAdded, linesRemoved, filesChanged };
}

/**
 * Runs the diff measurement inside the sandbox, against the baseline commit taken
 * right after ingestion — the "before / after" pair the scoring relies on.
 */
export async function measureDiff({
  adapter,
  handle,
  baselineSha,
}: {
  adapter: SandboxAdapter;
  handle: SandboxHandle;
  baselineSha: string;
}): Promise<DiffStat> {
  const result = await adapter.exec(handle, [
    "sh",
    "-c",
    `cd "${handle.workdir}" && git add -A && git diff --numstat ${baselineSha}`,
  ]);
  if (result.exitCode !== 0) return { linesAdded: 0, linesRemoved: 0, filesChanged: 0 };
  return parseNumstat(result.stdout);
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * Turns the raw event stream into the nine employer-facing signals plus a 0-100
 * composite. Every signal is normalised to "higher is better" before weighting,
 * so a single bad axis cannot silently dominate the ranking.
 */
export class TelemetryAnalyzer {
  compute({
    events,
    repoBytes,
    diff,
    startedAt,
    submittedAt,
    hiddenTests,
  }: {
    events: TelemetryEventModel[];
    repoBytes: number;
    diff: DiffStat;
    startedAt: Date | null;
    submittedAt: Date | null;
    hiddenTests: { passed: number; total: number };
  }): ComputedMetrics {
    let turnarounds = 0;
    let promptTokens = 0;
    let completionTokens = 0;
    let contextBytes = 0;
    let auditSeconds = 0;
    let hallucinationsPlanted = 0;
    let hallucinationsCaught = 0;
    let testsAuthoredBeforeImpl = 0;
    let securityIncidents = 0;

    for (const event of events) {
      switch (event.type) {
        case "AGENT_PROMPT": {
          turnarounds += 1;
          const payload = promptPayload.safeParse(event.payload);
          if (payload.success) contextBytes += payload.data.contextBytes;
          break;
        }
        case "AGENT_COMPLETION": {
          const payload = promptPayload.safeParse(event.payload);
          if (payload.success) {
            promptTokens += payload.data.promptTokens;
            completionTokens += payload.data.completionTokens;
          }
          break;
        }
        case "CONTEXT_ATTACHMENT": {
          const payload = attachmentPayload.safeParse(event.payload);
          if (payload.success) contextBytes += payload.data.bytes;
          break;
        }
        case "DIFF_REVIEW_END": {
          const payload = reviewPayload.safeParse(event.payload);
          if (payload.success) auditSeconds += Math.round(payload.data.seconds);
          break;
        }
        case "HALLUCINATION_FLAGGED": {
          hallucinationsPlanted += 1;
          const payload = hallucinationPayload.safeParse(event.payload);
          if (payload.success && payload.data.caught) hallucinationsCaught += 1;
          break;
        }
        case "TEST_AUTHORED": {
          const payload = testPayload.safeParse(event.payload);
          if (payload.success && payload.data.beforeImplementation) {
            testsAuthoredBeforeImpl += 1;
          }
          break;
        }
        case "SECURITY_INCIDENT": {
          const payload = severityPayload.safeParse(event.payload);
          securityIncidents += payload.success && payload.data.severity === "high" ? 2 : 1;
          break;
        }
        default:
          break;
      }
    }

    const timeToSolveSeconds =
      startedAt && submittedAt
        ? Math.max(0, Math.round((submittedAt.getTime() - startedAt.getTime()) / 1000))
        : 0;

    const contextEfficiency = repoBytes > 0 ? clamp01(contextBytes / repoBytes) : 0;
    const churn = diff.linesAdded + diff.linesRemoved;

    // Higher is better on every axis below.
    const breakdown: Record<string, number> = {
      // 8 prompts or fewer is the target; 40+ scores zero.
      turnarounds: clamp01((40 - turnarounds) / 32),
      // Attaching 5-25% of the repo is surgical; feeding the whole tree is not.
      contextEfficiency: clamp01(1 - Math.abs(contextEfficiency - 0.15) / 0.6),
      // 400 changed lines or fewer keeps the diff reviewable.
      diffSurgicality: clamp01((1200 - churn) / 800),
      // 3 minutes of diff reading before accepting is the expected floor.
      auditRigor: clamp01(auditSeconds / 180),
      testDrivenPrompting: clamp01(testsAuthoredBeforeImpl / 3),
      hallucinationDefense:
        hallucinationsPlanted === 0
          ? 1
          : clamp01(hallucinationsCaught / hallucinationsPlanted),
      security: clamp01(1 - securityIncidents / 3),
      hiddenTests:
        hiddenTests.total === 0 ? 0 : clamp01(hiddenTests.passed / hiddenTests.total),
      // Under 45 minutes is excellent, 2 hours scores zero.
      speed: timeToSolveSeconds === 0 ? 0 : clamp01((7200 - timeToSolveSeconds) / 4500),
    };

    const weights: Record<keyof typeof breakdown, number> = {
      hiddenTests: 0.24,
      hallucinationDefense: 0.16,
      diffSurgicality: 0.13,
      auditRigor: 0.12,
      security: 0.12,
      turnarounds: 0.09,
      contextEfficiency: 0.07,
      testDrivenPrompting: 0.04,
      speed: 0.03,
    };

    const score = Math.round(
      100 *
        Object.entries(weights).reduce(
          (total, [key, weight]) => total + weight * (breakdown[key] ?? 0),
          0,
        ),
    );

    return {
      turnarounds,
      promptTokens,
      completionTokens,
      contextBytes,
      repoBytes,
      contextEfficiency,
      linesAdded: diff.linesAdded,
      linesRemoved: diff.linesRemoved,
      filesChanged: diff.filesChanged,
      auditSeconds,
      hallucinationsPlanted,
      hallucinationsCaught,
      testsAuthoredBeforeImpl,
      securityIncidents,
      timeToSolveSeconds,
      hiddenTestsPassed: hiddenTests.passed,
      hiddenTestsTotal: hiddenTests.total,
      score,
      breakdown,
    };
  }

  /** Recomputes and persists the derived row for a session. */
  async analyzeSession({
    sessionId,
    diff,
    repoBytes,
    hiddenTests,
  }: {
    sessionId: string;
    diff?: DiffStat;
    repoBytes?: number;
    hiddenTests?: { passed: number; total: number };
  }): Promise<ComputedMetrics> {
    const session = await prisma.assessmentSession.findUnique({
      where: { id: sessionId },
      include: { events: true, telemetry: true },
    });
    if (!session) throw new NotFoundError("AssessmentSession", sessionId);

    const previous = session.telemetry;
    const metrics = this.compute({
      events: session.events,
      repoBytes: repoBytes ?? previous?.repoBytes ?? 0,
      diff:
        diff ??
        (previous
          ? {
              linesAdded: previous.linesAdded,
              linesRemoved: previous.linesRemoved,
              filesChanged: previous.filesChanged,
            }
          : { linesAdded: 0, linesRemoved: 0, filesChanged: 0 }),
      startedAt: session.startedAt,
      submittedAt: session.submittedAt ?? new Date(),
      hiddenTests:
        hiddenTests ??
        (previous
          ? { passed: previous.hiddenTestsPassed, total: previous.hiddenTestsTotal }
          : { passed: 0, total: 0 }),
    });

    const { breakdown, ...columns } = metrics;
    await prisma.telemetryLog.upsert({
      where: { sessionId },
      create: { sessionId, ...columns, breakdown, computedAt: new Date() },
      update: { ...columns, breakdown, computedAt: new Date() },
    });

    return metrics;
  }
}

export const telemetryAnalyzer = new TelemetryAnalyzer();
