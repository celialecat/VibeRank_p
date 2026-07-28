import type { JudgeProblemModel } from "@/generated/prisma/models";
import type {
  ProblemDifficulty,
  ProblemOrigin,
  ProblemTrack,
} from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/server/errors";

export type BankFilter = {
  track?: ProblemTrack;
  difficulty?: ProblemDifficulty;
  origin?: ProblemOrigin;
  /** Machine-derived problems no human validated; excluded unless explicitly asked for. */
  includeUnreviewed?: boolean;
  /**
   * Drops problems whose statements are public enough to be in a model's training set.
   * A serious hiring assessment wants this on; the practice area does not care.
   */
  excludeContaminated?: boolean;
};

function toWhere(filter: BankFilter) {
  return {
    track: filter.track,
    difficulty: filter.difficulty,
    origin: filter.origin,
    needsReview: filter.includeUnreviewed ? undefined : false,
    contaminationRisk: filter.excludeContaminated ? { not: "high" } : undefined,
  };
}

/** What a candidate is allowed to see: never the reference solution. */
export type PublicProblem = Pick<
  JudgeProblemModel,
  | "id"
  | "slug"
  | "title"
  | "track"
  | "origin"
  | "difficulty"
  | "difficultyScore"
  | "statement"
  | "tags"
  | "sourceRef"
  | "license"
> & {
  hasTests: boolean;
  /**
   * How the hidden tests drive the submission. Datasets mined from competitive judges run
   * `solution.py` as a script over stdin; everything else imports from it. The candidate
   * needs to know which, and the shape of the harness is not the answer.
   */
  harness: Harness;
};

export type Harness = "STDIN" | "IMPORT";

function harnessOf(unitTests: string | null): Harness {
  return unitTests?.includes("subprocess") ? "STDIN" : "IMPORT";
}

const PUBLIC_SELECT = {
  id: true,
  slug: true,
  title: true,
  track: true,
  origin: true,
  difficulty: true,
  difficultyScore: true,
  statement: true,
  tags: true,
  sourceRef: true,
  license: true,
} as const;

export async function browseProblems(
  filter: BankFilter & { skip?: number; take?: number },
): Promise<{ total: number; problems: PublicProblem[] }> {
  const where = toWhere(filter);
  const take = Math.min(Math.max(filter.take ?? 20, 1), 100);
  const [total, rows] = await Promise.all([
    prisma.judgeProblem.count({ where }),
    prisma.judgeProblem.findMany({
      where,
      // Stable order so paging cannot show the same problem twice.
      orderBy: [{ difficultyScore: "asc" }, { slug: "asc" }],
      skip: Math.max(filter.skip ?? 0, 0),
      take,
      select: { ...PUBLIC_SELECT, unitTests: true },
    }),
  ]);
  return {
    total,
    problems: rows.map(({ unitTests, ...rest }) => ({
      ...rest,
      hasTests: unitTests !== null && unitTests.length > 0,
      harness: harnessOf(unitTests),
    })),
  };
}

/** Counts per origin and difficulty over the same slice `browseProblems` would return. */
export async function bankBreakdown(
  filter: BankFilter = {},
): Promise<{ origin: ProblemOrigin; difficulty: ProblemDifficulty; count: number }[]> {
  const groups = await prisma.judgeProblem.groupBy({
    by: ["origin", "difficulty"],
    where: toWhere(filter),
    _count: { _all: true },
    orderBy: [{ origin: "asc" }, { difficulty: "asc" }],
  });
  return groups.map((group) => ({
    origin: group.origin,
    difficulty: group.difficulty,
    count: group._count._all,
  }));
}

/** A repo-repair mission as the bank lists it: the ticket, never the mutation diff. */
export type PublicMission = {
  slug: string;
  title: string;
  origin: ProblemOrigin;
  difficulty: ProblemDifficulty;
  ticket: string | null;
  sourceRef: string | null;
  license: string | null;
  fileCount: number;
  needsReview: boolean;
};

type MissionFilter = {
  difficulty?: ProblemDifficulty;
  origin?: ProblemOrigin;
  includeUnreviewed?: boolean;
  skip?: number;
  take?: number;
};

/**
 * The other half of the bank: missions mined from merged pull requests and from mutation
 * sabotage are whole repositories, not statements, so they live in their own table and
 * can only be attempted inside an assessment sandbox — never in the practice runner.
 */
export async function browseMissions(
  filter: MissionFilter,
): Promise<{ total: number; missions: PublicMission[] }> {
  const where = {
    difficulty: filter.difficulty,
    origin: filter.origin,
    needsReview: filter.includeUnreviewed ? undefined : false,
  };
  const take = Math.min(Math.max(filter.take ?? 20, 1), 100);
  const [total, rows] = await Promise.all([
    prisma.curatedRepository.count({ where }),
    prisma.curatedRepository.findMany({
      where,
      orderBy: [{ difficulty: "asc" }, { slug: "asc" }],
      skip: Math.max(filter.skip ?? 0, 0),
      take,
      select: {
        slug: true,
        title: true,
        origin: true,
        difficulty: true,
        ticket: true,
        sourceRef: true,
        license: true,
        needsReview: true,
        files: true,
      },
    }),
  ]);
  return {
    total,
    missions: rows.map(({ files, ...rest }) => ({
      ...rest,
      // The tree itself is provisioned into the sandbox, so only its size is public.
      fileCount: files && typeof files === "object" ? Object.keys(files).length : 0,
    })),
  };
}

/** Counts per origin and difficulty over the repo-repair half of the bank. */
export async function missionBreakdown(
  filter: Pick<MissionFilter, "includeUnreviewed"> = {},
): Promise<{ origin: ProblemOrigin; difficulty: ProblemDifficulty; count: number }[]> {
  const groups = await prisma.curatedRepository.groupBy({
    by: ["origin", "difficulty"],
    where: { needsReview: filter.includeUnreviewed ? undefined : false },
    _count: { _all: true },
    orderBy: [{ origin: "asc" }, { difficulty: "asc" }],
  });
  return groups.map((group) => ({
    origin: group.origin,
    difficulty: group.difficulty,
    count: group._count._all,
  }));
}

export async function getPublicProblem(slug: string): Promise<PublicProblem | null> {
  const row = await prisma.judgeProblem.findUnique({
    where: { slug },
    select: { ...PUBLIC_SELECT, unitTests: true },
  });
  if (!row) return null;
  const { unitTests, ...rest } = row;
  return {
    ...rest,
    hasTests: unitTests !== null && unitTests.length > 0,
    harness: harnessOf(unitTests),
  };
}

/**
 * Draws a problem from the bank for a session. Uses a random offset rather than
 * `ORDER BY random()` so the query stays index-friendly as the bank grows, and never
 * returns an unreviewed problem: a candidate under evaluation is not a review queue.
 */
export async function drawProblem(filter: BankFilter): Promise<JudgeProblemModel> {
  const where = toWhere({ ...filter, includeUnreviewed: false });
  const total = await prisma.judgeProblem.count({ where });
  if (total === 0) {
    throw new AppError(
      "bank_empty",
      `No reviewed problem matches ${JSON.stringify(filter)}; import a corpus first`,
      409,
    );
  }
  const [problem] = await prisma.judgeProblem.findMany({
    where,
    skip: Math.floor(Math.random() * total),
    take: 1,
  });
  return problem;
}
