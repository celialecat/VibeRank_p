import { z } from "zod";
import { jsonOk, parseSearchParams, route } from "@/server/http";
import { isEmployer } from "@/server/auth";
import { ForbiddenError } from "@/server/errors";
import { currentPracticeAccountId } from "@/server/practice/auth";
import { browseMissions, missionBreakdown } from "@/server/corpus/select";

export const runtime = "nodejs";

const querySchema = z.object({
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).optional(),
  origin: z.enum(["MANUAL", "GITHUB_PR", "MUTATION_SABOTAGE"]).optional(),
  skip: z.coerce.number().int().min(0).default(0),
  take: z.coerce.number().int().min(1).max(100).default(20),
  includeUnreviewed: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});

/**
 * Browses the repo-repair half of the bank: tickets and metadata only. The file tree, the
 * mutation diff and the hidden tests are provisioned into a sandbox, never served here.
 */
export const GET = route(async (request) => {
  const query = parseSearchParams(request, querySchema);
  const employer = isEmployer(request);
  if (!employer && !currentPracticeAccountId(request)) {
    throw new ForbiddenError("Sign in to a practice account to browse the problem bank");
  }
  if (query.includeUnreviewed && !employer) {
    throw new ForbiddenError("Unreviewed missions are employer-only");
  }
  const { total, missions } = await browseMissions(query);
  return jsonOk({
    total,
    missions,
    breakdown: await missionBreakdown({ includeUnreviewed: query.includeUnreviewed }),
  });
});
