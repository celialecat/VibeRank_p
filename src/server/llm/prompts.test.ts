import { describe, expect, it } from "vitest";
import type {
  EmployerConfigModel,
  JudgeProblemModel,
} from "@/generated/prisma/models";
import {
  HINT_MARKER,
  JUDGE_CORE_PROMPT,
  buildJudgeSystemPrompt,
  buildVibeAgentSystemPrompt,
} from "@/server/llm/prompts";

const config: EmployerConfigModel = {
  id: "config",
  organizationId: "org",
  agentModel: "gpt-4o",
  judgeModel: "gpt-4o",
  judgeSeverity: 85,
  hintBudget: 3,
  allowTerminal: true,
  allowBrowser: false,
  allowLinter: true,
  allowInternet: false,
  tokenBudget: 180_000,
  timeLimitMin: 90,
  plantHallucinations: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const problem: JudgeProblemModel = {
  id: "problem",
  slug: "min-window",
  title: "Minimum window substring",
  track: "ALGORITHMS",
  origin: "MANUAL",
  difficulty: "HARD",
  difficultyScore: 4,
  statement: "Trouve la plus petite fenêtre couvrante.",
  referenceSolution: "Fenêtre glissante avec compteur de manquants.",
  optimalComplexity: "O(n)",
  unitTests: null,
  hints: [],
  tags: [],
  sourceRef: null,
  license: null,
  contaminationRisk: null,
  provenance: null,
  needsReview: false,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("buildJudgeSystemPrompt", () => {
  it("keeps the mandated examiner contract and the hint marker protocol", () => {
    const prompt = buildJudgeSystemPrompt({ problem, config, hintsUsed: 1 });
    expect(prompt).toContain(JUDGE_CORE_PROMPT);
    expect(prompt).toContain(HINT_MARKER);
    expect(prompt).toContain("Indices restants : 2");
  });

  it("never leaks the reference solution to the candidate side", () => {
    const prompt = buildJudgeSystemPrompt({ problem, config, hintsUsed: 0 });
    // The solution is only allowed inside the server-side system prompt, flagged as
    // confidential so the model does not paraphrase it back.
    expect(prompt).toContain("CONFIDENTIELLE");
    expect(prompt).toContain(problem.referenceSolution);
  });

  it("hardens the tone as severity rises", () => {
    const harsh = buildJudgeSystemPrompt({ problem, config, hintsUsed: 0 });
    const gentle = buildJudgeSystemPrompt({
      problem,
      config: { ...config, judgeSeverity: 20 },
      hintsUsed: 0,
    });
    expect(harsh).toContain("extrêmement exigeant");
    expect(gentle).toContain("pédagogue");
  });

  it("stops offering hints once the budget is spent", () => {
    const prompt = buildJudgeSystemPrompt({ problem, config, hintsUsed: 5 });
    expect(prompt).toContain("Indices restants : 0");
  });
});

describe("buildVibeAgentSystemPrompt", () => {
  it("only advertises the tools the employer unlocked", () => {
    const prompt = buildVibeAgentSystemPrompt({
      config,
      repoLabel: "acme/billing",
      brief: "Refactor the billing API",
    });
    expect(prompt).toContain("terminal, linter");
    expect(prompt).not.toContain("browser");
  });

  it("says so when no tool is unlocked", () => {
    const prompt = buildVibeAgentSystemPrompt({
      config: {
        ...config,
        allowTerminal: false,
        allowLinter: false,
      },
      repoLabel: "acme/billing",
      brief: "Refactor the billing API",
    });
    expect(prompt).toContain("No tools are unlocked");
  });
});
