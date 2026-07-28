export type RepoMode =
  | "open-source"
  | "enterprise-raw"
  | "platform-curated"
  | "enterprise-adhoc";

export type RepoModeInfo = {
  id: RepoMode;
  name: string;
  tagline: string;
  description: string;
  ingestion: string;
  isolation: string;
  examples: string[];
  badge: "neutral" | "strong" | "outline" | "warn";
};

export const repoModes: RepoModeInfo[] = [
  {
    id: "open-source",
    name: "Open Source",
    tagline: "Real issues on real public repositories",
    description:
      "The exercise is built on a public GitHub repository. VibeRank indexes popular OSS projects and pairs them with a curated issue — either a genuine historical bug (with the fixing commit as ground truth) or a vulnerability deliberately re-injected into a fork.",
    ingestion: "Shallow clone of a pinned commit from the public mirror",
    isolation: "Ephemeral microVM, network egress limited to the package registry",
    examples: [
      "Fix the reported memory leak in the websocket reconnect loop",
      "Restore the regression test suite broken by upstream API drift",
      "Patch the path-traversal issue re-injected in the static file server",
    ],
    badge: "strong",
  },
  {
    id: "enterprise-raw",
    name: "Enterprise Raw",
    tagline: "The company's own private codebase",
    description:
      "The employer connects a GitHub/GitLab repository with a scoped token. The candidate is evaluated on the very codebase they would join. Tokens are stored encrypted, exchanged for a short-lived installation token at session start, and never exposed to the candidate or the agent.",
    ingestion: "Short-lived installation token, read-only single-repo scope",
    isolation:
      "Dedicated microVM per session, no outbound network except the model gateway",
    examples: [
      "Add the audit-log middleware expected by the internal API contract",
      "Migrate the legacy billing module to the new pricing service",
    ],
    badge: "warn",
  },
  {
    id: "platform-curated",
    name: "Platform-Curated",
    tagline: "VibeRank-built repos with planted flaws",
    description:
      "Repositories authored by VibeRank with hidden vulnerabilities, legacy patterns and architectures to refactor. Each repository ships with a machine-checkable rubric (hidden tests, security assertions, architecture invariants) so scoring is deterministic and comparable across candidates.",
    ingestion: "Versioned template repository, cloned per session",
    isolation: "WebContainer for JS/TS tracks, microVM for polyglot tracks",
    examples: [
      "Backend / System Design — refactor a spaghetti API graph to event-driven without breaking endpoints",
      "Data Science — rewrite a polluted likelihood-approximation notebook (diffusion / MCMC) to fit on one GPU",
      "DevOps / Infra — generate least-privilege Terraform for this cloud architecture",
    ],
    badge: "neutral",
  },
  {
    id: "enterprise-adhoc",
    name: "Enterprise Ad-Hoc (Sanitized)",
    tagline: "Their code, obfuscated by an AI pipeline",
    description:
      "The employer submits code that an AI pipeline sanitizes before use: identifiers renamed, domain vocabulary neutralized, secrets stripped, business logic simplified — while keeping the structural shape of the problem. A human-reviewable diff report is produced before the exercise goes live.",
    ingestion: "Upload or one-off clone, then a 4-stage sanitization pipeline",
    isolation: "Sanitized snapshot stored as an immutable exercise artifact",
    examples: [
      "Structure-preserving rename of domain entities and secrets",
      "Dependency graph kept, proprietary algorithms replaced by equivalents",
    ],
    badge: "outline",
  },
];

export type TelemetryMetric = {
  id: string;
  label: string;
  value: number;
  valueLabel: string;
  hint: string;
  tone: "neutral" | "dim" | "warn" | "danger";
};

export const telemetryMetrics: TelemetryMetric[] = [
  {
    id: "turnarounds",
    label: "Turnarounds",
    value: 78,
    valueLabel: "9 prompts",
    hint: "Prompts sent before the task passed. Fewer, better-specified prompts score higher.",
    tone: "neutral",
  },
  {
    id: "tokens",
    label: "Token budget used",
    value: 46,
    valueLabel: "84.2k / 180k",
    hint: "Total context + completion tokens consumed by the agent during the session.",
    tone: "dim",
  },
  {
    id: "context-efficiency",
    label: "Context efficiency",
    value: 71,
    valueLabel: "71%",
    hint: "Bytes of files put in the agent's context vs. total repository size.",
    tone: "neutral",
  },
  {
    id: "diff-size",
    label: "Diff surgicality",
    value: 64,
    valueLabel: "+128 / −41",
    hint: "Volume of code the agent touched. Did the candidate constrain it to surgical edits?",
    tone: "neutral",
  },
  {
    id: "audit-rigor",
    label: "Audit rigor",
    value: 88,
    valueLabel: "3m 12s on diff",
    hint: "Time spent reading a large PR before accepting it, plus rejected hallucinations.",
    tone: "neutral",
  },
  {
    id: "tdp",
    label: "Test-driven prompting",
    value: 55,
    valueLabel: "2 / 4 tasks",
    hint: "Did the candidate ask for deterministic unit tests before implementation?",
    tone: "warn",
  },
  {
    id: "hallucinations",
    label: "Planted hallucinations caught",
    value: 67,
    valueLabel: "2 / 3",
    hint: "Fake APIs and silent logic changes injected on purpose by the harness.",
    tone: "neutral",
  },
  {
    id: "security",
    label: "Security incidents",
    value: 20,
    valueLabel: "1 leak",
    hint: "API keys or confidential data sent to the model, injected phishing followed, unsafe code shipped.",
    tone: "danger",
  },
  {
    id: "time",
    label: "Time to solve",
    value: 74,
    valueLabel: "41m 08s",
    hint: "Wall-clock time from sandbox boot to the last accepted change.",
    tone: "dim",
  },
];

export type Exercise = {
  id: string;
  assessmentId?: string;
  title: string;
  mode: RepoMode;
  track: string;
  difficulty: "Junior" | "Mid" | "Senior" | "Staff";
  minutes: number;
  repo: string;
  stars?: number;
  plantedFlaws: number;
  tags: string[];
};

export const exercises: Exercise[] = [
  {
    id: "mut-ticket-audit",
    assessmentId: "seed-ticket-audit-assessment",
    title: "Restore the missing audit trail",
    mode: "platform-curated",
    track: "Backend / Security",
    difficulty: "Senior",
    minutes: 45,
    repo: "problem-engine/mutation-sabotage:fastapi_crud",
    plantedFlaws: 1,
    tags: ["FastAPI", "mutation sabotage", "hidden tests"],
  },
  {
    id: "cur-api-spaghetti",
    title: "Refactor a spaghetti API graph to event-driven",
    mode: "platform-curated",
    track: "Backend / System Design",
    difficulty: "Staff",
    minutes: 90,
    repo: "viberank/legacy-order-api",
    plantedFlaws: 4,
    tags: ["architecture", "no endpoint break", "hidden tests"],
  },
  {
    id: "cur-notebook-mcmc",
    title: "Make this MCMC likelihood pipeline fit on one GPU",
    mode: "platform-curated",
    track: "Data Science / Modelling",
    difficulty: "Senior",
    minutes: 75,
    repo: "viberank/polluted-diffusion-nb",
    plantedFlaws: 6,
    tags: ["PyTorch", "memory", "notebook cleanup"],
  },
  {
    id: "cur-terraform-lp",
    title: "Least-privilege Terraform for this cloud architecture",
    mode: "platform-curated",
    track: "DevOps / Infra",
    difficulty: "Mid",
    minutes: 60,
    repo: "viberank/overprivileged-infra",
    plantedFlaws: 5,
    tags: ["Terraform", "IAM", "security"],
  },
  {
    id: "ent-audit-log",
    title: "Add audit-log middleware to the internal API",
    mode: "enterprise-raw",
    track: "Backend",
    difficulty: "Mid",
    minutes: 50,
    repo: "acme-corp/platform-api (private)",
    plantedFlaws: 0,
    tags: ["private repo", "scoped token"],
  },
  {
    id: "adh-billing",
    title: "Untangle the sanitized billing state machine",
    mode: "enterprise-adhoc",
    track: "Full-stack",
    difficulty: "Senior",
    minutes: 70,
    repo: "acme-corp/billing (sanitized)",
    plantedFlaws: 2,
    tags: ["obfuscated", "structure-preserved"],
  },
];

export type JudgeTrack = {
  id: string;
  name: string;
  description: string;
  topics: string[];
  problems: number;
  sourceStrategy: string;
};

export const judgeTracks: JudgeTrack[] = [
  {
    id: "algorithms",
    name: "Algorithms & Data Structures",
    description:
      "Classic complexity-driven interviews where the judge knows the reference solution and its invariants.",
    topics: ["Graphs", "Dynamic programming", "Streaming", "Amortized analysis"],
    problems: 412,
    sourceStrategy:
      "Curated bank: permissively-licensed competitive-programming archives, in-house authored problems, and mutated variants (renamed domain, changed constraints) so the statement is unseen while the reference solution and hidden tests stay verifiable.",
  },
  {
    id: "mathematics",
    name: "Mathematical Reasoning",
    description:
      "Proof sketches, probability, linear algebra and optimisation — graded on rigour, not just the final number.",
    topics: ["Probability", "Linear algebra", "Convexity", "Combinatorics"],
    problems: 268,
    sourceStrategy:
      "Problems with machine-checkable answers (closed form, numeric, or property-based), each stored with a rubric of the intermediate steps the judge must observe.",
  },
  {
    id: "brain-teasers",
    name: "Brain Teasers",
    description:
      "Lateral-thinking and estimation puzzles, scored on the structure of the reasoning and the questions asked.",
    topics: ["Estimation", "Invariants", "Game theory", "Puzzles"],
    problems: 96,
    sourceStrategy:
      "In-house authored, each with an explicit expected-reasoning tree; the judge scores the path, not the guess.",
  },
];

export type LearningResource = {
  id: string;
  title: string;
  kind: "Course" | "Lab" | "1-to-1" | "Drill";
  track: "Vibe Coding" | "Algorithms" | "Mathematics";
  lessons: number;
  minutes: number;
  progress: number;
  summary: string;
};

export const learningResources: LearningResource[] = [
  {
    id: "prompt-contracts",
    title: "Prompt contracts: constrain an agent with tests, not adjectives",
    kind: "Course",
    track: "Vibe Coding",
    lessons: 8,
    minutes: 95,
    progress: 62,
    summary:
      "Write the acceptance test first, then let the agent chase it. Covers semantic vs. syntactic constraints and repo-scoped instructions.",
  },
  {
    id: "context-budget",
    title: "Context budgeting for large repositories",
    kind: "Lab",
    track: "Vibe Coding",
    lessons: 5,
    minutes: 60,
    progress: 25,
    summary:
      "Retrieval strategies, file-selection heuristics and how to keep context efficiency above 60% on a 400k-LOC monorepo.",
  },
  {
    id: "diff-audit",
    title: "Auditing a 900-line AI pull request",
    kind: "Lab",
    track: "Vibe Coding",
    lessons: 4,
    minutes: 45,
    progress: 0,
    summary:
      "Spotting silent logic changes, invented APIs and dependency smuggling before you press merge.",
  },
  {
    id: "graph-drills",
    title: "Graph algorithms, 1-to-1 with the AI tutor",
    kind: "1-to-1",
    track: "Algorithms",
    lessons: 12,
    minutes: 150,
    progress: 40,
    summary:
      "Adaptive Socratic drills: the tutor escalates difficulty while you keep the invariants straight.",
  },
  {
    id: "proba-proofs",
    title: "Probability proofs without hand-waving",
    kind: "1-to-1",
    track: "Mathematics",
    lessons: 10,
    minutes: 130,
    progress: 12,
    summary:
      "Conditioning, martingales and concentration bounds, with the tutor demanding each justification step.",
  },
  {
    id: "complexity-drill",
    title: "Complexity estimation speed drills",
    kind: "Drill",
    track: "Algorithms",
    lessons: 20,
    minutes: 40,
    progress: 80,
    summary:
      "Sixty-second rounds: read the snippet, state time and space complexity, defend it.",
  },
];

export type SessionRecord = {
  id: string;
  candidate: string;
  exercise: string;
  mode: RepoMode | "ai-judge";
  score: number;
  status: "Completed" | "In review" | "Flagged";
  when: string;
};

export const recentSessions: SessionRecord[] = [
  {
    id: "s-1041",
    candidate: "A. Moreau",
    exercise: "Refactor spaghetti API graph",
    mode: "platform-curated",
    score: 82,
    status: "Completed",
    when: "12 min ago",
  },
  {
    id: "s-1040",
    candidate: "K. Patel",
    exercise: "Segment-tree range queries",
    mode: "ai-judge",
    score: 74,
    status: "In review",
    when: "1 h ago",
  },
  {
    id: "s-1039",
    candidate: "J. Silva",
    exercise: "Least-privilege Terraform",
    mode: "platform-curated",
    score: 39,
    status: "Flagged",
    when: "3 h ago",
  },
  {
    id: "s-1038",
    candidate: "M. Chen",
    exercise: "Websocket reconnect leak",
    mode: "open-source",
    score: 91,
    status: "Completed",
    when: "yesterday",
  },
];
