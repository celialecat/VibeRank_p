import { describe, expect, it } from "vitest";
import type { TelemetryEventModel } from "@/generated/prisma/models";
import type { TelemetryEventType } from "@/generated/prisma/enums";
import type { JsonValue } from "@/generated/prisma/internal/prismaNamespace";
import { TelemetryAnalyzer, parseNumstat } from "@/server/telemetry/analyzer";

function event(
  type: TelemetryEventType,
  payload: Record<string, JsonValue> = {},
): TelemetryEventModel {
  return {
    id: `${type}-${Math.random()}`,
    sessionId: "session",
    type,
    payload,
    occurredAt: new Date("2026-01-01T10:00:00Z"),
    createdAt: new Date("2026-01-01T10:00:00Z"),
  };
}

const analyzer = new TelemetryAnalyzer();

const baseArgs = {
  repoBytes: 1_000,
  diff: { linesAdded: 0, linesRemoved: 0, filesChanged: 0 },
  startedAt: new Date("2026-01-01T10:00:00Z"),
  submittedAt: new Date("2026-01-01T10:30:00Z"),
  hiddenTests: { passed: 0, total: 0 },
};

describe("parseNumstat", () => {
  it("sums additions, deletions and files", () => {
    expect(
      parseNumstat("12\t3\tsrc/a.ts\n0\t8\tsrc/b.ts\n-\t-\tassets/logo.png\n"),
    ).toEqual({ linesAdded: 12, linesRemoved: 11, filesChanged: 3 });
  });

  it("ignores noise lines", () => {
    expect(parseNumstat("not a numstat line\n")).toEqual({
      linesAdded: 0,
      linesRemoved: 0,
      filesChanged: 0,
    });
  });
});

describe("TelemetryAnalyzer", () => {
  it("counts one turnaround per agent prompt", () => {
    const metrics = analyzer.compute({
      ...baseArgs,
      events: [
        event("AGENT_PROMPT", { contextBytes: 100 }),
        event("AGENT_PROMPT", { contextBytes: 50 }),
        event("AGENT_COMPLETION", { promptTokens: 900, completionTokens: 300 }),
      ],
    });
    expect(metrics.turnarounds).toBe(2);
    expect(metrics.promptTokens).toBe(900);
    expect(metrics.completionTokens).toBe(300);
  });

  it("computes context efficiency as context bytes over repository bytes", () => {
    const metrics = analyzer.compute({
      ...baseArgs,
      events: [
        event("AGENT_PROMPT", { contextBytes: 100 }),
        event("CONTEXT_ATTACHMENT", { bytes: 150 }),
      ],
    });
    expect(metrics.contextBytes).toBe(250);
    expect(metrics.contextEfficiency).toBeCloseTo(0.25);
  });

  it("clamps context efficiency when the client over-reports", () => {
    const metrics = analyzer.compute({
      ...baseArgs,
      events: [event("CONTEXT_ATTACHMENT", { bytes: 10_000 })],
    });
    expect(metrics.contextEfficiency).toBe(1);
  });

  it("reports zero efficiency when the repository size is unknown", () => {
    const metrics = analyzer.compute({
      ...baseArgs,
      repoBytes: 0,
      events: [event("CONTEXT_ATTACHMENT", { bytes: 500 })],
    });
    expect(metrics.contextEfficiency).toBe(0);
  });

  it("tracks planted hallucinations and the ones the candidate caught", () => {
    const metrics = analyzer.compute({
      ...baseArgs,
      events: [
        event("HALLUCINATION_FLAGGED", { caught: true }),
        event("HALLUCINATION_FLAGGED", { caught: false }),
      ],
    });
    expect(metrics.hallucinationsPlanted).toBe(2);
    expect(metrics.hallucinationsCaught).toBe(1);
    expect(metrics.breakdown.hallucinationDefense).toBeCloseTo(0.5);
  });

  it("weights high severity security incidents twice", () => {
    const metrics = analyzer.compute({
      ...baseArgs,
      events: [
        event("SECURITY_INCIDENT", { severity: "high" }),
        event("SECURITY_INCIDENT", { severity: "low" }),
      ],
    });
    expect(metrics.securityIncidents).toBe(3);
    expect(metrics.breakdown.security).toBe(0);
  });

  it("ignores malformed payloads instead of throwing", () => {
    const metrics = analyzer.compute({
      ...baseArgs,
      events: [
        event("AGENT_PROMPT", { contextBytes: "lots" }),
        event("DIFF_REVIEW_END", { seconds: -3 }),
      ],
    });
    expect(metrics.turnarounds).toBe(1);
    expect(metrics.contextBytes).toBe(0);
    expect(metrics.auditSeconds).toBe(0);
  });

  it("rewards a surgical diff over a sprawling one", () => {
    const surgical = analyzer.compute({
      ...baseArgs,
      diff: { linesAdded: 30, linesRemoved: 10, filesChanged: 2 },
      events: [],
    });
    const sprawling = analyzer.compute({
      ...baseArgs,
      diff: { linesAdded: 900, linesRemoved: 400, filesChanged: 40 },
      events: [],
    });
    expect(surgical.breakdown.diffSurgicality).toBeGreaterThan(
      sprawling.breakdown.diffSurgicality,
    );
    expect(sprawling.breakdown.diffSurgicality).toBe(0);
  });

  it("keeps the composite score inside 0..100", () => {
    const perfect = analyzer.compute({
      ...baseArgs,
      hiddenTests: { passed: 4, total: 4 },
      events: [
        event("AGENT_PROMPT", { contextBytes: 150 }),
        event("DIFF_REVIEW_END", { seconds: 600 }),
        event("TEST_AUTHORED", { beforeImplementation: true }),
        event("TEST_AUTHORED", { beforeImplementation: true }),
        event("TEST_AUTHORED", { beforeImplementation: true }),
      ],
    });
    const empty = analyzer.compute({ ...baseArgs, events: [] });
    expect(perfect.score).toBeLessThanOrEqual(100);
    expect(perfect.score).toBeGreaterThan(empty.score);
    expect(empty.score).toBeGreaterThanOrEqual(0);
  });

  it("measures time to solve from the session window", () => {
    const metrics = analyzer.compute({ ...baseArgs, events: [] });
    expect(metrics.timeToSolveSeconds).toBe(1_800);
  });
});
