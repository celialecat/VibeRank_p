import { createHash } from "node:crypto";
import { z } from "zod";
import type {
  ProblemDifficulty,
  ProblemOrigin,
  ProblemTrack,
} from "@/generated/prisma/enums";
import type { InputJsonValue } from "@/generated/prisma/internal/prismaNamespace";

/**
 * Every branch of the Problem Generation Engine emits its own JSON shape. This module
 * turns each of them into one bank row, so a single query can sample across origins.
 *
 * The parsers are deliberately strict: a corpus file that drifted from its generator is
 * rejected rather than silently imported with empty statements, because a candidate
 * facing a blank problem is worse than a smaller bank.
 */
export type BankProblem = {
  slug: string;
  title: string;
  track: ProblemTrack;
  origin: ProblemOrigin;
  difficulty: ProblemDifficulty;
  difficultyScore: number;
  statement: string;
  referenceSolution: string;
  optimalComplexity: string;
  unitTests: string | null;
  hints: string[];
  tags: string[];
  sourceRef: string | null;
  license: string | null;
  contaminationRisk: string | null;
  provenance: InputJsonValue;
  needsReview: boolean;
};

export type BankRepoMission = {
  slug: string;
  title: string;
  track: string;
  origin: ProblemOrigin;
  difficulty: ProblemDifficulty;
  brief: string;
  ticket: string | null;
  files: Record<string, string>;
  plantedFlaws: InputJsonValue;
  hiddenTests: { name: string; command: string; weight?: number }[];
  setupCommand: string | null;
  testCommand: string | null;
  sourceRef: string | null;
  license: string | null;
  provenance: InputJsonValue;
  needsReview: boolean;
};

const DIFFICULTY_WORDS: Record<string, ProblemDifficulty> = {
  easy: "EASY",
  introductory: "EASY",
  medium: "MEDIUM",
  interview: "MEDIUM",
  hard: "HARD",
  competition: "HARD",
};

export function toDifficulty(value: string | undefined): ProblemDifficulty {
  return DIFFICULTY_WORDS[(value ?? "").toLowerCase()] ?? "MEDIUM";
}

const TRACK_WORDS: Record<string, ProblemTrack> = {
  algorithms: "ALGORITHMS",
  algorithmique: "ALGORITHMS",
  mathematics: "MATHEMATICS",
  maths: "MATHEMATICS",
  math: "MATHEMATICS",
  "brain-teaser": "BRAIN_TEASER",
  brainteaser: "BRAIN_TEASER",
};

export function toTrack(value: string | undefined): ProblemTrack {
  return TRACK_WORDS[(value ?? "").toLowerCase()] ?? "ALGORITHMS";
}

/** Mid-bucket by default; the ladder in the practice area only needs a stable order. */
function scoreWithin(difficulty: ProblemDifficulty): number {
  return difficulty === "EASY" ? 2 : difficulty === "HARD" ? 5 : 3;
}

export function slugify(...parts: (string | number)[]): string {
  return parts
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90);
}

/** Branch 3 — `codeparrot/apps` + GSM8K, one JSON object per line. */
const openDatasetSchema = z.object({
  system_prompt: z.string().min(1),
  problem_statement: z.string().min(20),
  unit_tests: z.string().min(1),
  solution: z.string(),
  _meta: z.object({
    source: z.string().min(1),
    /** GSM8K rows carry no upstream id, so the slug falls back to a statement hash. */
    source_id: z.string().default(""),
    track: z.string().optional(),
    difficulty: z.string().optional(),
    license: z.string().optional(),
    contamination_risk: z.string().optional(),
    reference_answer: z.string().optional(),
    notes: z.array(z.string()).default([]),
  }),
});

export function fromOpenDataset(raw: unknown): BankProblem {
  const record = openDatasetSchema.parse(raw);
  const meta = record._meta;
  const difficulty = toDifficulty(meta.difficulty);
  const title = firstLine(record.problem_statement);
  const ref = meta.source_id || digest(record.problem_statement);
  return {
    // The derived title must stay out of the slug: it is cosmetic and may be reworded,
    // and a slug change would re-import the same problem as a duplicate.
    slug: slugify("ds", meta.source, ref),
    title,
    track: toTrack(meta.track),
    origin: "OPEN_DATASET",
    difficulty,
    difficultyScore: scoreWithin(difficulty),
    statement: record.problem_statement,
    referenceSolution: record.solution || meta.reference_answer || "",
    optimalComplexity: "unspecified (dataset problem)",
    unitTests: record.unit_tests,
    hints: [],
    tags: [meta.source],
    sourceRef: `${meta.source}#${ref}`,
    license: meta.license ?? null,
    contaminationRisk: meta.contamination_risk ?? "high",
    provenance: { systemPrompt: record.system_prompt, notes: meta.notes },
    // The pipeline replays each dataset oracle against the dataset's own solution; a
    // problem that survived that check is usable. Contamination is recorded as a
    // property (`contaminationRisk`) and filtered at draw time rather than treated as a
    // review gate — otherwise the entire public-dataset corpus would be unusable.
    needsReview: !meta.notes.some((note) => note.includes("oracle") && note.includes("pass")),
  };
}

/** Branch 4 — Evol-Instruct variations of the three seed problems. */
const evolSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  track: z.string().optional(),
  difficulty: z.string().optional(),
  statement: z.string().min(20),
  unit_tests: z.string().min(1),
  solution: z.string().min(1),
  constraints: z.array(z.string()).default([]),
  lineage: z.array(z.string()).default([]),
  source: z.string().optional(),
});

export function fromSyntheticEvol(raw: unknown): BankProblem {
  const record = evolSchema.parse(raw);
  const difficulty = toDifficulty(record.difficulty);
  return {
    slug: slugify("evol", record.id),
    title: record.title,
    track: toTrack(record.track),
    origin: "SYNTHETIC_EVOL",
    difficulty,
    difficultyScore: scoreWithin(difficulty),
    statement: record.statement,
    referenceSolution: record.solution,
    optimalComplexity: record.constraints.join("; ") || "unspecified",
    unitTests: record.unit_tests,
    hints: [],
    tags: ["evol-instruct", ...record.lineage.map((step) => step.split(":")[0])],
    sourceRef: record.source ?? record.id,
    license: "VibeRank (derived from in-house seeds)",
    contaminationRisk: "low",
    provenance: { lineage: record.lineage, constraints: record.constraints },
    // Derived from our own seeds and verified against the inherited oracle, so usable —
    // unless the same operator was applied twice, which stutters the statement
    // ("… as a DevOps incident — as a DevOps incident") and needs an editor.
    needsReview: hasRepeatedOperator(record.lineage),
  };
}

/** Branch 5 — problems derived from arXiv abstracts. */
const researchSchema = z.object({
  arxiv_id: z.string().min(1),
  track: z.string().optional(),
  difficulty: z.string().optional(),
  concept: z.string().optional(),
  title: z.string().min(1),
  problem_statement: z.string().min(20),
  rationale: z.string().optional(),
  source_url: z.string().optional(),
  unit_tests: z.string().min(1),
  solution: z.string().min(1),
  license: z.string().optional(),
  contamination_risk: z.string().optional(),
  needs_human_review: z.boolean().default(true),
  provenance: z.record(z.string(), z.json()).default({}),
});

export function fromResearchPaper(raw: unknown): BankProblem {
  const record = researchSchema.parse(raw);
  const difficulty = toDifficulty(record.difficulty);
  return {
    slug: slugify("arxiv", record.arxiv_id, record.title),
    title: record.title,
    track: toTrack(record.track),
    origin: "RESEARCH_PAPER",
    difficulty,
    difficultyScore: scoreWithin(difficulty),
    statement: record.problem_statement,
    referenceSolution: record.solution,
    optimalComplexity: record.concept ? `see ${record.concept}` : "unspecified",
    unitTests: record.unit_tests,
    hints: record.rationale ? [record.rationale] : [],
    tags: ["arxiv", record.concept ?? "unclassified"],
    sourceRef: record.source_url ?? `arXiv:${record.arxiv_id}`,
    license: record.license ?? "arXiv abstract (see paper licence)",
    contaminationRisk: record.contamination_risk ?? "low",
    provenance: { ...record.provenance, rationale: record.rationale },
    // The generator marks every derived problem for review and we keep that verdict.
    needsReview: record.needs_human_review,
  };
}

/** Branch 1 — a merged bug-fix PR turned into a repair mission. */
const githubPrSchema = z.object({
  source: z.literal("github-pr"),
  license: z.string().min(1),
  repo: z.string().min(1),
  pr_number: z.number().int(),
  pr_title: z.string().min(1),
  base_sha: z.string().min(1),
  head_sha: z.string().min(1),
  statement: z.string().min(1),
  changed_lines: z.number().int().nonnegative(),
  has_test_oracle: z.boolean(),
  files: z.array(
    z.object({
      path: z.string().min(1),
      before: z.string().nullable(),
      after: z.string().nullable(),
      patch: z.string().nullable().optional(),
    }),
  ),
  linked_issues: z.array(z.json()).default([]),
});

/**
 * The candidate gets the *before* tree: the bug as it existed at `base_sha`. The `after`
 * side is the maintainers' merged fix and stays server-side as the reference.
 */
export function fromGithubPr(raw: unknown): BankRepoMission {
  const record = githubPrSchema.parse(raw);
  const files: Record<string, string> = {};
  for (const file of record.files) {
    if (file.before !== null) files[file.path] = file.before;
  }
  const difficulty: ProblemDifficulty =
    record.changed_lines <= 20 ? "EASY" : record.changed_lines <= 120 ? "MEDIUM" : "HARD";
  return {
    slug: slugify("pr", record.repo, record.pr_number),
    title: record.pr_title,
    track: "Repair / regression",
    origin: "GITHUB_PR",
    difficulty,
    brief: record.statement,
    ticket: record.statement,
    files,
    plantedFlaws: { kind: "real-world-bug", prNumber: record.pr_number },
    hiddenTests: [],
    setupCommand: null,
    testCommand: null,
    sourceRef: `${record.repo}#${record.pr_number}`,
    license: record.license,
    provenance: {
      baseSha: record.base_sha,
      headSha: record.head_sha,
      changedLines: record.changed_lines,
      hasTestOracle: record.has_test_oracle,
      linkedIssues: record.linked_issues,
      referenceFix: record.files
        .filter((file) => file.after !== null)
        .map((file) => ({ path: file.path, after: file.after ?? "" })),
    },
    // Without a test oracle there is nothing to grade automatically, so those missions
    // stay behind a human review gate instead of being handed to a candidate.
    needsReview: !record.has_test_oracle,
  };
}

/** Branch 2 — a Tree-sitter mutant whose tests are red by construction. */
const mutationSchema = z.object({
  operator: z.string().min(1),
  target: z.string().min(1),
  path: z.string().min(1),
  description: z.string().min(1),
  expected_failure: z.string().min(1),
  verdict: z.string().min(1),
  solver: z.string().optional(),
  solver_iterations: z.number().int().optional(),
  removed_snippet: z.string().optional(),
  notes: z.array(z.string()).default([]),
});

const OPERATOR_DIFFICULTY: Record<string, ProblemDifficulty> = {
  targeted_ablation: "MEDIUM",
  algorithmic_degradation: "HARD",
  silent_dependency_sabotage: "HARD",
};

export function fromMutation({
  mutation,
  ticket,
  files,
  testCommand,
}: {
  mutation: unknown;
  ticket: string;
  files: Record<string, string>;
  testCommand: string;
}): BankRepoMission {
  const record = mutationSchema.parse(mutation);
  if (record.verdict !== "calibrated") {
    throw new Error(
      `refusing to import mutant ${record.target}: verdict is ${record.verdict}, not calibrated`,
    );
  }
  return {
    slug: slugify("mutant", record.operator, record.target),
    title: `${record.operator.replaceAll("_", " ")} — ${record.path}`,
    track: "Repair / audit",
    origin: "MUTATION_SABOTAGE",
    difficulty: OPERATOR_DIFFICULTY[record.operator] ?? "MEDIUM",
    brief: record.description,
    ticket,
    files,
    plantedFlaws: {
      operator: record.operator,
      target: record.target,
      expectedFailure: record.expected_failure,
      removedSnippet: record.removed_snippet ?? null,
    },
    hiddenTests: [{ name: "pytest", command: testCommand, weight: 1 }],
    setupCommand: "pip install -r requirements.txt",
    testCommand,
    sourceRef: record.target,
    license: "VibeRank (derived from in-house sample app)",
    provenance: {
      solver: record.solver ?? null,
      solverIterations: record.solver_iterations ?? null,
      notes: record.notes,
    },
    // Calibrated by the engine's own validation pipeline: tests fail for a logical
    // reason and a solver repaired it, so no manual gate.
    needsReview: false,
  };
}

/** `["in-depth:o1-memory", "devops:…", "devops:…"]` → true (devops applied twice). */
function hasRepeatedOperator(lineage: string[]): boolean {
  const operators = lineage.map((step) => step.split(":")[0]);
  return new Set(operators).size !== operators.length;
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 12);
}

/**
 * Dataset rows carry no title, so one is derived from the statement: first sentence of
 * the first non-empty line, cut on a word boundary so a list of them stays readable.
 */
function firstLine(statement: string): string {
  const line = statement.split("\n").find((candidate) => candidate.trim().length > 0);
  const sentence = (line ?? "Untitled problem").trim().split(/(?<=[.?!])\s/)[0].trim();
  if (sentence.length <= 72) return sentence;
  const cut = sentence.slice(0, 72);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).replace(/[,;:]$/, "")}…`;
}
