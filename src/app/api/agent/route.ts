import { streamText, type ModelMessage } from "ai";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, ConflictError, NotFoundError } from "@/server/errors";
import { parseJsonBodyForSession, toErrorResponse } from "@/server/http";
import { requireSessionAccess } from "@/server/auth";
import { assertSessionActive } from "@/server/assessment/lifecycle";
import { llmAbortSignal, resolveModel } from "@/server/llm/gateway";
import { buildVibeAgentSystemPrompt } from "@/server/llm/prompts";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_CONTEXT_FILES = 30;
const MAX_CONTEXT_BYTES = 400_000;

const bodySchema = z.object({
  sessionId: z.string().min(1),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(40_000),
      }),
    )
    .min(1)
    .max(80),
  /** Files the candidate deliberately attached — the Context Efficiency numerator. */
  context: z
    .array(z.object({ path: z.string().min(1), content: z.string() }))
    .max(MAX_CONTEXT_FILES)
    .default([]),
});

/**
 * "Vibe Agent" endpoint: the coding assistant the candidate pilots. Every call is
 * one Turnaround, and the attached context is measured here rather than trusted
 * from the client.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const body = await parseJsonBodyForSession(request, bodySchema, requireSessionAccess);

    const session = await prisma.assessmentSession.findUnique({
      where: { id: body.sessionId },
      include: {
        assessment: {
          include: {
            repositoryConfig: true,
            organization: { include: { config: true } },
          },
        },
      },
    });
    if (!session) throw new NotFoundError("AssessmentSession", body.sessionId);
    if (session.assessment.kind !== "VIBE_CODING") {
      throw new ConflictError("The vibe agent is only available on coding sessions");
    }
    await assertSessionActive(session);
    if (session.expiresAt && session.expiresAt.getTime() < Date.now()) {
      await prisma.assessmentSession.update({
        where: { id: session.id },
        data: { status: "EXPIRED" },
      });
      throw new ConflictError("Session time limit reached");
    }
    const config = session.assessment.organization.config;
    if (!config) {
      throw new AppError("employer_config_missing", "No employer configuration", 409);
    }

    const contextBytes = body.context.reduce(
      (total, file) => total + Buffer.byteLength(file.content, "utf8"),
      0,
    );
    if (contextBytes > MAX_CONTEXT_BYTES) {
      throw new AppError(
        "context_too_large",
        `Attached context exceeds ${MAX_CONTEXT_BYTES} bytes`,
        413,
      );
    }

    const spent = await prisma.telemetryLog.findUnique({
      where: { sessionId: session.id },
      select: { promptTokens: true, completionTokens: true },
    });
    if (
      spent &&
      spent.promptTokens + spent.completionTokens >= config.tokenBudget
    ) {
      throw new ConflictError("Token budget for this session is exhausted");
    }

    await prisma.telemetryEvent.create({
      data: {
        sessionId: session.id,
        type: "AGENT_PROMPT",
        payload: {
          contextBytes,
          files: body.context.map((file) => file.path),
          messageCount: body.messages.length,
        },
        occurredAt: new Date(),
      },
    });

    const contextBlock =
      body.context.length > 0
        ? body.context
            .map((file) => `--- ${file.path} ---\n${file.content}`)
            .join("\n\n")
        : "(the candidate attached no file to this turn)";

    const messages: ModelMessage[] = [
      {
        role: "user",
        content: `Context attached by the candidate:\n\n${contextBlock}`,
      },
      ...body.messages,
    ];

    const result = streamText({
      model: resolveModel(config.agentModel),
      system: buildVibeAgentSystemPrompt({
        config,
        repoLabel: session.assessment.repositoryConfig?.label ?? "no repository",
        brief: session.assessment.brief,
      }),
      messages,
      abortSignal: llmAbortSignal(),
      onFinish: async ({ usage }) => {
        await prisma.telemetryEvent.create({
          data: {
            sessionId: session.id,
            type: "AGENT_COMPLETION",
            payload: {
              promptTokens: usage.inputTokens ?? 0,
              completionTokens: usage.outputTokens ?? 0,
              model: config.agentModel,
            },
            occurredAt: new Date(),
          },
        });
      },
      onError: ({ error }) => {
        console.error("[agent_stream_error]", error);
      },
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    return toErrorResponse(error);
  }
}
