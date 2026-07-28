import { z } from "zod";
import { jsonOk, parseJsonBody, route } from "@/server/http";
import { prisma } from "@/lib/prisma";
import { isEmployer, requireEmployer } from "@/server/auth";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { currentPracticeAccountId } from "@/server/practice/auth";
import { getPublicProblem } from "@/server/corpus/select";

export const runtime = "nodejs";

/** One problem statement from the bank, without its reference solution or tests. */
export const GET = route(async (request, context: { params: Promise<{ slug: string }> }) => {
  if (!isEmployer(request) && !currentPracticeAccountId(request)) {
    throw new ForbiddenError("Sign in to a practice account to read a problem");
  }
  const { slug } = await context.params;
  const problem = await getPublicProblem(slug);
  if (!problem) throw new NotFoundError("JudgeProblem", slug);
  return jsonOk(problem);
});

const reviewSchema = z.object({
  /** Clearing the flag is the human sign-off that lets the bank draw this problem. */
  needsReview: z.boolean(),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).optional(),
  difficultyScore: z.number().int().min(1).max(5).optional(),
});

/**
 * Employer/curator review gate. Machine-derived problems (arXiv, stuttering Evol
 * variants) land in the bank with `needsReview`, which excludes them from every draw
 * until someone actually reads them.
 */
export const PATCH = route(
  async (request, context: { params: Promise<{ slug: string }> }) => {
    requireEmployer(request);
    const { slug } = await context.params;
    const body = await parseJsonBody(request, reviewSchema);
    const updated = await prisma.judgeProblem
      .update({ where: { slug }, data: body, select: { slug: true, needsReview: true } })
      .catch(() => null);
    if (!updated) throw new NotFoundError("JudgeProblem", slug);
    return jsonOk(updated);
  },
);
