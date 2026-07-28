import { z } from "zod";
import { jsonOk, parseSearchParams, route } from "@/server/http";
import { isEmployer } from "@/server/auth";
import { ForbiddenError } from "@/server/errors";
import { currentPracticeAccountId } from "@/server/practice/auth";
import { bankBreakdown, browseProblems } from "@/server/corpus/select";

export const runtime = "nodejs";

const querySchema = z.object({
  track: z.enum(["ALGORITHMS", "MATHEMATICS", "BRAIN_TEASER"]).optional(),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).optional(),
  origin: z
    .enum([
      "MANUAL",
      "GITHUB_PR",
      "MUTATION_SABOTAGE",
      "OPEN_DATASET",
      "SYNTHETIC_EVOL",
      "RESEARCH_PAPER",
    ])
    .optional(),
  skip: z.coerce.number().int().min(0).default(0),
  take: z.coerce.number().int().min(1).max(100).default(20),
  excludeContaminated: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /** Employers only: surfaces machine-derived problems awaiting human review. */
  includeUnreviewed: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});

/**
 * Browses the unified problem bank. Statements only — `referenceSolution`, `unitTests`
 * and hints never cross this boundary, whoever asks.
 */
export const GET = route(async (request) => {
  const query = parseSearchParams(request, querySchema);
  const employer = isEmployer(request);
  if (!employer && !currentPracticeAccountId(request)) {
    throw new ForbiddenError("Sign in to a practice account to browse the problem bank");
  }
  if (query.includeUnreviewed && !employer) {
    throw new ForbiddenError("Unreviewed problems are employer-only");
  }
  const { total, problems } = await browseProblems(query);
  return jsonOk({
    total,
    problems,
    // The breakdown is what the bank header renders: counts per origin and difficulty.
    breakdown: await bankBreakdown({
      includeUnreviewed: query.includeUnreviewed,
      excludeContaminated: query.excludeContaminated,
    }),
  });
});
