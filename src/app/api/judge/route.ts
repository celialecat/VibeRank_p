import { streamText, type ModelMessage } from "ai";
import { z } from "zod";
import type { JudgeMessageModel } from "@/generated/prisma/models";
import { prisma } from "@/lib/prisma";
import { AppError, ConflictError, NotFoundError } from "@/server/errors";
import { parseJsonBodyForSession, toErrorResponse } from "@/server/http";
import { requireSessionAccess } from "@/server/auth";
import { assertSessionActive } from "@/server/assessment/lifecycle";
import { llmAbortSignal, resolveModel } from "@/server/llm/gateway";
import { HINT_MARKER, buildJudgeSystemPrompt } from "@/server/llm/prompts";

export const runtime = "nodejs";
export const maxDuration = 120;

const HISTORY_LIMIT = 60;

const bodySchema = z.object({
  sessionId: z.string().min(1),
  message: z.string().min(1).max(8_000),
  /** Editor content at the moment the candidate hit send. */
  code: z.string().max(60_000).optional(),
});

function toModelMessages(turns: JudgeMessageModel[]): ModelMessage[] {
  return turns
    .filter((turn) => turn.role !== "SYSTEM")
    .map((turn) => ({
      role: turn.role === "JUDGE" ? ("assistant" as const) : ("user" as const),
      content: turn.codeSnapshot
        ? `${turn.content}\n\n--- code soumis ---\n${turn.codeSnapshot}`
        : turn.content,
    }));
}

/**
 * "AI Judge" endpoint: adaptive examiner. The transcript and every code snapshot
 * live in PostgreSQL so the model always sees the candidate's progression, and the
 * reference solution never leaves the server-side system prompt.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const body = await parseJsonBodyForSession(request, bodySchema, requireSessionAccess);

    const session = await prisma.assessmentSession.findUnique({
      where: { id: body.sessionId },
      include: {
        problem: true,
        assessment: {
          include: { problem: true, organization: { include: { config: true } } },
        },
      },
    });
    if (!session) throw new NotFoundError("AssessmentSession", body.sessionId);
    if (session.assessment.kind !== "AI_JUDGE") {
      throw new ConflictError("This session is not an AI Judge session");
    }
    await assertSessionActive(session);
    // The session-scoped draw wins over the assessment default, so two candidates on
    // the same assessment can face different problems from the bank.
    const problem = session.problem ?? session.assessment.problem;
    if (!problem) {
      throw new AppError(
        "problem_missing",
        "This AI Judge assessment has no problem attached",
        409,
      );
    }
    const config = session.assessment.organization.config;
    if (!config) {
      throw new AppError("employer_config_missing", "No employer configuration", 409);
    }

    const history = await prisma.judgeMessage.findMany({
      where: { sessionId: session.id },
      orderBy: { createdAt: "asc" },
      take: HISTORY_LIMIT,
    });
    const hintsUsed = history.filter(
      (turn) => turn.role === "JUDGE" && isHint(turn.meta),
    ).length;

    await prisma.judgeMessage.create({
      data: {
        sessionId: session.id,
        role: "CANDIDATE",
        content: body.message,
        codeSnapshot: body.code,
      },
    });

    const messages: ModelMessage[] = [
      ...toModelMessages(history),
      {
        role: "user",
        content: body.code
          ? `${body.message}\n\n--- code soumis ---\n${body.code}`
          : body.message,
      },
    ];

    const result = streamText({
      model: resolveModel(config.judgeModel),
      system: buildJudgeSystemPrompt({ problem, config, hintsUsed }),
      messages,
      abortSignal: llmAbortSignal(),
      onFinish: async ({ text, usage }) => {
        const gaveHint = text.trimStart().startsWith(HINT_MARKER);
        await prisma.judgeMessage.create({
          data: {
            sessionId: session.id,
            role: "JUDGE",
            content: text,
            meta: {
              hint: gaveHint,
              hintsUsedBefore: hintsUsed,
              model: config.judgeModel,
              promptTokens: usage.inputTokens ?? 0,
              completionTokens: usage.outputTokens ?? 0,
            },
          },
        });
      },
      onError: ({ error }) => {
        console.error("[judge_stream_error]", error);
      },
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    return toErrorResponse(error);
  }
}

const hintMetaSchema = z.object({ hint: z.boolean() });

function isHint(meta: unknown): boolean {
  const parsed = hintMetaSchema.safeParse(meta);
  return parsed.success && parsed.data.hint;
}
