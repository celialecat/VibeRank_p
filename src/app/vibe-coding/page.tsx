import { Boxes, ShieldCheck, Terminal } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { BentoCard } from "@/components/ui/bento-card";
import { Meter } from "@/components/ui/meter";
import { Reveal } from "@/components/ui/reveal";
import { ModeExplorer } from "@/components/vibe/mode-explorer";
import { telemetryMetrics } from "@/lib/data";

const sandboxLayers = [
  {
    title: "WebContainer (in-browser)",
    detail:
      "Node/TS tracks boot in the candidate's tab: instant start, zero infra cost, no host escape surface. Used for front-end and pure-JS exercises.",
  },
  {
    title: "Firecracker microVM (server-side)",
    detail:
      "Polyglot tracks (Python/GPU notebooks, Terraform, Go) run in a per-session microVM: 1 vCPU, 2 GB, read-only base image, overlay writes discarded at teardown.",
  },
  {
    title: "Model gateway",
    detail:
      "Every agent call is proxied. The gateway counts tokens, records prompts/diffs for telemetry, injects the employer's allowed tool list and scans payloads for secret leaks.",
  },
];

export default function VibeCodingPage() {
  return (
    <div className="space-y-10 pb-10">
      <PageHeader
        eyebrow="Zone 01"
        eyebrowIcon={Terminal}
        kicker={"Sandboxed agent evaluation"}
        title={"Agentic & Vibe Coding"}
        description={"Pick how the codebase gets in. The employer configures one of four ingestion modes; the harness, telemetry and scoring rubric stay identical so results are comparable across candidates."}
      />

      <Reveal delay={0.06}>
        <ModeExplorer />
      </Reveal>

      <section className="grid gap-4 lg:grid-cols-5">
        <Reveal className="lg:col-span-3">
          <BentoCard className="h-full p-6">
            <div className="flex items-center gap-2">
              <Boxes className="h-4 w-4 text-accent" aria-hidden />
              <h2 className="text-lg font-semibold tracking-tight">
                Tracked signals (all 9)
              </h2>
            </div>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Collected by the harness during the run, aggregated into the hidden
              employer report.
            </p>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              {telemetryMetrics.map((metric) => (
                <Meter
                  key={metric.id}
                  label={metric.label}
                  value={metric.value}
                  valueLabel={metric.valueLabel}
                  hint={metric.hint}
                  tone={metric.tone}
                />
              ))}
            </div>
          </BentoCard>
        </Reveal>

        <Reveal delay={0.08} className="lg:col-span-2">
          <BentoCard className="h-full p-6">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-accent" aria-hidden />
              <h2 className="text-lg font-semibold tracking-tight">
                Sandbox architecture
              </h2>
            </div>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Two isolation tiers behind one candidate-facing IDE.
            </p>
            <ol className="mt-5 space-y-4">
              {sandboxLayers.map((layer, index) => (
                <li key={layer.title} className="flex gap-3">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/5 font-mono text-[11px]">
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-neutral-100">
                      {layer.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {layer.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </BentoCard>
        </Reveal>
      </section>
    </div>
  );
}
