import { EyeOff, Scale } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Reveal } from "@/components/ui/reveal";
import { JudgeWorkspace } from "@/components/judge/judge-workspace";
import { judgeTracks } from "@/lib/data";

const reportAxes = [
  {
    label: "Complexity claims",
    detail:
      "Stated time/space bounds, checked against the reference solution and the candidate's own code.",
  },
  {
    label: "Mathematical rigour",
    detail:
      "Are invariants justified, edge cases handled, and the proof sketch free of hand-waving?",
  },
  {
    label: "Communication",
    detail:
      "Clarity of the reasoning out loud, quality of clarifying questions, response to counter-examples.",
  },
  {
    label: "Hint dependency",
    detail:
      "How many nudges were needed, and at what specificity level the candidate unblocked.",
  },
];

export default function AiJudgePage() {
  return (
    <div className="space-y-10 pb-10">
      <PageHeader
        eyebrow="Zone 02"
        eyebrowIcon={Scale}
        kicker={"Adaptive 1-to-1 examination"}
        title={"AI Judge Mode"}
        description={"The model does not write your solution. It knows the reference answer, watches your code and reasoning as you type, adapts difficulty when you stall, and writes a report you never see."}
      />

      <Reveal delay={0.06}>
        <JudgeWorkspace />
      </Reveal>

      <section className="grid gap-4 lg:grid-cols-5">
        <Reveal className="lg:col-span-3">
          <BentoCard className="h-full p-6">
            <h2 className="text-lg font-semibold tracking-tight">
              Problem banks &amp; where the problems come from
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              A judge is only credible if it holds the ground truth. Every item
              ships with a reference solution, hidden tests and a reasoning
              rubric.
            </p>
            <ul className="mt-5 space-y-4">
              {judgeTracks.map((track) => (
                <li
                  key={track.id}
                  className="rounded-2xl border border-white/8 bg-white/[0.03] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-neutral-100">
                      {track.name}
                    </h3>
                    <Badge tone="neutral">{track.problems} problems</Badge>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {track.description}
                  </p>
                  <p className="mt-2.5 text-xs leading-relaxed text-neutral-400">
                    <span className="font-medium text-neutral-100">Sourcing:</span>{" "}
                    {track.sourceStrategy}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {track.topics.map((topic) => (
                      <Badge key={topic}>{topic}</Badge>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </BentoCard>
        </Reveal>

        <Reveal delay={0.08} className="lg:col-span-2">
          <BentoCard className="h-full p-6">
            <div className="flex items-center gap-2">
              <EyeOff className="h-4 w-4 text-neutral-300" aria-hidden />
              <h2 className="text-lg font-semibold tracking-tight">
                Hidden employer report
              </h2>
            </div>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Generated at the end of the session, invisible to the candidate.
            </p>
            <ul className="mt-5 space-y-4">
              {reportAxes.map((axis) => (
                <li key={axis.label}>
                  <p className="text-sm font-medium text-neutral-100">
                    {axis.label}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {axis.detail}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-6 rounded-2xl border border-white/12 bg-white/[0.05] p-3.5 text-xs leading-relaxed text-neutral-200">
              Severity is configurable per company in{" "}
              <span className="font-medium">Employer Settings</span> — from
              supportive screening to a hostile staff-level bar.
            </p>
          </BentoCard>
        </Reveal>
      </section>
    </div>
  );
}
