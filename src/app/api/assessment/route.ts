import { z } from "zod";
import { jsonOk, parseJsonBody, parseSearchParams, route } from "@/server/http";
import { mintSessionToken, requireEmployer, requireSessionAccess } from "@/server/auth";
import { createSession, getSessionView } from "@/server/assessment/service";

export const runtime = "nodejs";
/** Sandbox provisioning and a repo clone can legitimately take a while. */
export const maxDuration = 300;

const createSchema = z.object({
  assessmentId: z.string().min(1),
  candidateEmail: z.email(),
  candidateName: z.string().min(1).max(120).optional(),
  /** Draw an AI Judge problem from the bank instead of the assessment's fixed one. */
  draw: z
    .object({
      track: z.enum(["ALGORITHMS", "MATHEMATICS", "BRAIN_TEASER"]).optional(),
      difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).optional(),
      origin: z
        .enum(["MANUAL", "OPEN_DATASET", "SYNTHETIC_EVOL", "RESEARCH_PAPER"])
        .optional(),
      /** Recommended for real hiring: skips statements likely seen during training. */
      excludeContaminated: z.boolean().optional(),
    })
    .optional(),
});

export const POST = route(async (request) => {
  requireEmployer(request);
  const body = await parseJsonBody(request, createSchema);
  const { session, policy, problem } = await createSession(body);
  return jsonOk(
    {
      sessionId: session.id,
      status: session.status,
      expiresAt: session.expiresAt,
      policy,
      // Slug only: the statement is served through the session view, which the candidate
      // token can reach; the employer response stays a provisioning receipt.
      problemSlug: problem?.slug ?? null,
      /** Hand this to that one candidate: it authorises this session and nothing else. */
      candidateToken: mintSessionToken(session.id),
    },
    201,
  );
});

export const GET = route(async (request) => {
  const { sessionId } = parseSearchParams(
    request,
    z.object({ sessionId: z.string().min(1) }),
  );
  requireSessionAccess(request, sessionId);
  return jsonOk(await getSessionView(sessionId));
});
