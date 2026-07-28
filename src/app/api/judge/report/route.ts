import { generateObject } from "ai";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, ConflictError, LlmError, NotFoundError } from "@/server/errors";
import { jsonOk, parseJsonBody, parseSearchParams, route } from "@/server/http";
import { requireEmployer } from "@/server/auth";
import { llmAbortSignal, resolveModel } from "@/server/llm/gateway";
import { JUDGE_CORE_PROMPT, HINT_MARKER } from "@/server/llm/prompts";

export const runtime = "nodejs";
export const maxDuration = 120;

const reportSchema = z.object({
  /** The "score de logique mathématique sur 100" the spec mandates. */
  logicScore: z.number().int().min(0).max(100),
  complexityScore: z.number().int().min(0).max(100),
  rigorScore: z.number().int().min(0).max(100),
  communicationScore: z.number().int().min(0).max(100),
  claimedComplexity: z.string().max(120).nullable(),
  verdict: z.string().min(1).max(2_000),
  strengths: z.array(z.string().max(300)).max(6),
  weaknesses: z.array(z.string().max(300)).max(6),
});

const bodySchema = z.object({ sessionId: z.string().min(1) });

/**
 * Generates (once) the hidden employer report for an AI Judge session. Hint
 * penalties are counted from the persisted transcript, not from the model's
 * self-report, so they cannot be flattered away.
 */
export const POST = route(async (request) => {
  requireEmployer(request);
  const { sessionId } = await parseJsonBody(request, bodySchema);

  const session = await prisma.assessmentSession.findUnique({
    where: { id: sessionId },
    include: {
      problem: true,
      assessment: {
        include: { problem: true, organization: { include: { config: true } } },
      },
      judgeTurns: { orderBy: { createdAt: "asc" } },
      judgeReport: true,
    },
  });
  if (!session) throw new NotFoundError("AssessmentSession", sessionId);
  if (session.judgeReport) {
    throw new ConflictError(`Session ${sessionId} already has a judge report`);
  }
  // Must match what the candidate was actually asked: the drawn problem takes
  // precedence, or the report grades the transcript against someone else's statement.
  const problem = session.problem ?? session.assessment.problem;
  const config = session.assessment.organization.config;
  if (!problem || !config) {
    throw new AppError(
      "session_incomplete",
      "Missing problem or employer configuration for this session",
      409,
    );
  }
  if (session.judgeTurns.length === 0) {
    throw new ConflictError("No transcript to grade yet");
  }

  const hintsUsed = session.judgeTurns.filter(
    (turn) => turn.role === "JUDGE" && turn.content.trimStart().startsWith(HINT_MARKER),
  ).length;

  const transcript = session.judgeTurns
    .map((turn) => {
      const who = turn.role === "JUDGE" ? "EXAMINATEUR" : "CANDIDAT";
      const code = turn.codeSnapshot ? `\n[code]\n${turn.codeSnapshot}` : "";
      return `${who}: ${turn.content}${code}`;
    })
    .join("\n\n");

  let generated: z.infer<typeof reportSchema>;
  try {
    const result = await generateObject({
      model: resolveModel(config.judgeModel),
      schema: reportSchema,
      abortSignal: llmAbortSignal(),
      system: [
        JUDGE_CORE_PROMPT,
        `Sévérité configurée par l'employeur : ${config.judgeSeverity}/100.`,
        `Complexité optimale attendue : ${problem.optimalComplexity}.`,
        `Solution de référence (confidentielle) :\n${problem.referenceSolution}`,
        `Indices accordés durant la session : ${hintsUsed} sur un budget de ${config.hintBudget} — chaque indice doit peser sur les scores.`,
        "Ce rapport est destiné à l'employeur uniquement. Sois factuel et cite le raisonnement du candidat.",
      ].join("\n\n"),
      prompt: `Transcription complète de l'entretien :\n\n${transcript}`,
    });
    generated = result.object;
  } catch (cause) {
    throw new LlmError("The judge could not produce a valid report", 502, { cause });
  }

  const report = await prisma.judgeReport.create({
    data: {
      sessionId,
      logicScore: generated.logicScore,
      complexityScore: generated.complexityScore,
      rigorScore: generated.rigorScore,
      communicationScore: generated.communicationScore,
      hintsUsed,
      claimedComplexity: generated.claimedComplexity,
      verdict: generated.verdict,
      strengths: generated.strengths,
      weaknesses: generated.weaknesses,
      raw: generated,
      model: config.judgeModel,
    },
  });

  await prisma.assessmentSession.update({
    where: { id: sessionId },
    data: { status: "SCORED", submittedAt: session.submittedAt ?? new Date() },
  });

  return jsonOk(report, 201);
});

/** Employer-only read. The candidate UI must never call this route. */
export const GET = route(async (request) => {
  requireEmployer(request);
  const { sessionId } = parseSearchParams(
    request,
    z.object({ sessionId: z.string().min(1) }),
  );
  const report = await prisma.judgeReport.findUnique({ where: { sessionId } });
  if (!report) throw new NotFoundError("JudgeReport", sessionId);
  return jsonOk(report);
});
