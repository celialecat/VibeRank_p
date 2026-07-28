import { z } from "zod";
import { TelemetryEventType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { ConflictError, NotFoundError } from "@/server/errors";
import {
  jsonOk,
  parseJsonBodyForSession,
  parseSearchParams,
  route,
} from "@/server/http";
import { requireEmployer, requireSessionAccess } from "@/server/auth";
import { telemetryAnalyzer } from "@/server/telemetry/analyzer";

export const runtime = "nodejs";

const MAX_EVENTS_PER_BATCH = 200;

const eventSchema = z.object({
  type: z.enum(TelemetryEventType),
  /** Client clock; clamped server-side so a skewed browser cannot fake durations. */
  occurredAt: z.coerce.date().optional(),
  payload: z.record(z.string(), z.json()).default({}),
});

const ingestSchema = z.object({
  sessionId: z.string().min(1),
  events: z.array(eventSchema).min(1).max(MAX_EVENTS_PER_BATCH),
  /** Recompute the derived scores immediately instead of waiting for submission. */
  recompute: z.boolean().default(false),
});

/** Raw event sink the workspace posts to while the candidate works. */
export const POST = route(async (request) => {
  const { sessionId, events, recompute } = await parseJsonBodyForSession(
    request,
    ingestSchema,
    requireSessionAccess,
  );

  const session = await prisma.assessmentSession.findUnique({
    where: { id: sessionId },
    select: { id: true, status: true, startedAt: true, expiresAt: true },
  });
  if (!session) throw new NotFoundError("AssessmentSession", sessionId);
  if (session.status === "SCORED" || session.status === "EXPIRED") {
    throw new ConflictError(`Session ${sessionId} no longer accepts telemetry`);
  }

  const now = new Date();
  const floor = session.startedAt ?? now;
  await prisma.telemetryEvent.createMany({
    data: events.map((event) => ({
      sessionId,
      type: event.type,
      payload: event.payload,
      occurredAt: clampDate(event.occurredAt ?? now, floor, now),
    })),
  });

  const metrics = recompute
    ? await telemetryAnalyzer.analyzeSession({ sessionId })
    : null;
  return jsonOk({ accepted: events.length, metrics }, 202);
});

/** Derived metrics feeding the employer report: scoring data, so employer-only. */
export const GET = route(async (request) => {
  requireEmployer(request);
  const { sessionId } = parseSearchParams(
    request,
    z.object({ sessionId: z.string().min(1) }),
  );
  const log = await prisma.telemetryLog.findUnique({ where: { sessionId } });
  if (!log) throw new NotFoundError("TelemetryLog", sessionId);
  return jsonOk(log);
});

function clampDate(value: Date, min: Date, max: Date): Date {
  if (value.getTime() < min.getTime()) return min;
  if (value.getTime() > max.getTime()) return max;
  return value;
}
