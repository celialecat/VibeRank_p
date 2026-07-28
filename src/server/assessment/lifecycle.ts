import type { AssessmentSessionModel } from "@/generated/prisma/models";
import { prisma } from "@/lib/prisma";
import { ConflictError } from "@/server/errors";

/**
 * Gate every candidate-facing action goes through.
 *
 * The time limit was previously only stored (`expiresAt`) and shown in the UI, so a
 * candidate could keep prompting the agent or the judge for hours after it passed. Here
 * the deadline is enforced server-side and the session is flipped to EXPIRED on the way
 * out, which also stops the sandbox from being kept alive by further requests.
 */
export async function assertSessionActive(
  session: Pick<AssessmentSessionModel, "id" | "status" | "expiresAt">,
): Promise<void> {
  if (session.status !== "RUNNING") {
    throw new ConflictError(
      `Session ${session.id} is ${session.status.toLowerCase()}, not running`,
    );
  }
  if (session.expiresAt !== null && session.expiresAt.getTime() <= Date.now()) {
    await expireSession(session.id);
    throw new ConflictError(`Session ${session.id} expired at ${session.expiresAt.toISOString()}`);
  }
}

export async function expireSession(sessionId: string): Promise<void> {
  await prisma.assessmentSession.updateMany({
    // updateMany + status filter: two concurrent requests both past the deadline must
    // not fight over the transition.
    where: { id: sessionId, status: "RUNNING" },
    data: { status: "EXPIRED" },
  });
}
