import Link from "next/link";
import {
  ArrowUpRight,
  Bot,
  Brain,
  GraduationCap,
  Radar,
  Scale,
  ShieldAlert,
  Sparkles,
  Terminal,
  Timer,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Counter } from "@/components/ui/counter";
import { BentoCard } from "@/components/ui/bento-card";
import { Marquee } from "@/components/ui/marquee";
import { Reveal } from "@/components/ui/reveal";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { recentSessions, telemetryMetrics } from "@/lib/data";
import { cn } from "@/lib/utils";
import { Meter } from "@/components/ui/meter";

const zones = [
  {
    href: "/vibe-coding",
    eyebrow: "Zone 01",
    title: "Agentic & Vibe Coding",
    description:
      "Integration and architecture exercises on real codebases, inside a sandboxed microVM. You pilot the agent — we measure how well you constrain it.",
    icon: Terminal,
    span: "lg:col-span-3",
    wide: false,
    bullets: [
      "Open Source",
      "Enterprise Raw",
      "Platform-Curated",
      "Sanitized Ad-Hoc",
    ],
    stats: [
      { label: "Repo modes", value: "4" },
      { label: "Exercises", value: "128" },
      { label: "Avg. session", value: "62 min" },
    ],
  },
  {
    href: "/ai-judge",
    eyebrow: "Zone 02",
    title: "AI Judge Mode",
    description:
      "One-to-one sessions on algorithms and mathematics. The AI does not write your code — it examines you, adapts the difficulty and reports back.",
    icon: Scale,
    span: "lg:col-span-3",
    wide: false,
    bullets: ["Algorithms", "Mathematics", "Brain teasers"],
    stats: [
      { label: "Problem bank", value: "776" },
      { label: "Tracks", value: "3" },
      { label: "Adaptive hints", value: "live" },
    ],
  },
  {
    href: "/learning",
    eyebrow: "Zone 03",
    title: "Learning",
    description:
      "Courses, labs and 1-to-1 tutoring on vibe coding, algorithmics and mathematics. Train the exact skills the assessment measures.",
    icon: GraduationCap,
    span: "lg:col-span-6",
    bullets: ["Prompt contracts", "Diff auditing", "Proof rigour"],
    wide: true,
    stats: [
      { label: "Courses", value: "24" },
      { label: "Labs", value: "31" },
      { label: "Tutor", value: "1-to-1" },
    ],
  },
];

const headline = [
  { icon: Bot, label: "Agent runs", value: 1284, suffix: "" },
  { icon: Radar, label: "Signals traced / session", value: 42, suffix: "" },
  {
    icon: Timer,
    label: "Median time to solve",
    value: 41.1,
    suffix: " min",
    decimals: 1,
  },
  { icon: ShieldAlert, label: "Leaks caught", value: 97, suffix: "%" },
];

export default function DashboardPage() {
  return (
    <div className="space-y-20 sm:space-y-28">
      <section className="relative pt-6 text-center sm:pt-10">
        <Reveal>
          <div className="flex justify-center">
            <Badge tone="neutral" className="gap-2 px-3 py-1.5">
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              MVP preview · candidate workspace
            </Badge>
          </div>
          <h1 className="mx-auto mt-7 max-w-4xl text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.03em] sm:text-6xl lg:text-[72px]">
            <span className="text-metal">
              Hiring in the AI era needs a new kind of test.
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            VibeRank scores what actually matters now: how you pilot an AI agent
            inside a real codebase, and how you reason when the AI is the
            examiner instead of the author.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/vibe-coding" size="lg" variant="secondary">
              Start a vibe coding run
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </ButtonLink>
            <ButtonLink href="/ai-judge" size="lg" variant="ghost">
              <Brain className="h-4 w-4" aria-hidden />
              Face the AI Judge
            </ButtonLink>
          </div>
        </Reveal>

        <Reveal delay={0.08} className="mt-14">
          <dl className="grid grid-cols-2 divide-white/8 rounded-3xl bento px-2 py-6 sm:grid-cols-4 sm:divide-x">
            {headline.map((item) => (
              <div key={item.label} className="px-4 py-3 sm:py-0">
                <dd className="text-2xl font-semibold tracking-tight sm:text-3xl">
                  <Counter
                    to={item.value}
                    suffix={item.suffix}
                    decimals={item.decimals ?? 0}
                  />
                </dd>
                <dt className="mt-1.5 flex items-center justify-center gap-1.5 text-xs text-muted-foreground sm:text-[13px]">
                  <item.icon className="h-3.5 w-3.5" aria-hidden />
                  {item.label}
                </dt>
              </div>
            ))}
          </dl>
        </Reveal>
      </section>

      <section aria-labelledby="signals-strip">
        <h2
          id="signals-strip"
          className="text-center text-sm text-muted-foreground"
        >
          Nine signals traced on every agent run
        </h2>
        <Marquee
          className="mt-6"
          items={telemetryMetrics.map((metric) => metric.label)}
        />
      </section>

      <section aria-labelledby="zones-heading">
        <Reveal className="text-center">
          <h2
            id="zones-heading"
            className="text-3xl font-semibold tracking-[-0.02em] sm:text-5xl"
          >
            <span className="text-metal">Choose your arena</span>
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Three independent zones, one telemetry backbone. Employers compose
            an assessment from any mix of them.
          </p>
        </Reveal>

        <div className="mt-10 grid gap-4 lg:grid-cols-6">
          {zones.map((zone, index) => (
            <Reveal key={zone.href} delay={0.06 * index} className={zone.span}>
              <SpotlightCard
                href={zone.href}
                className={
                  zone.wide
                    ? "h-full p-6 sm:p-7 lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-12"
                    : "h-full p-6 sm:p-7"
                }
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="grid h-11 w-11 place-items-center rounded-2xl glossy">
                      <zone.icon
                        className="h-5 w-5 text-neutral-200"
                        aria-hidden
                      />
                    </span>
                    <span className="font-mono text-xs uppercase tracking-[0.22em] text-neutral-600">
                      {zone.eyebrow}
                    </span>
                  </div>

                  <h3 className="mt-6 text-xl font-semibold tracking-tight sm:text-2xl">
                    {zone.title}
                  </h3>
                  <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-muted-foreground">
                    {zone.description}
                  </p>

                  <ul className="mt-5 flex flex-wrap gap-1.5">
                    {zone.bullets.map((bullet) => (
                      <li key={bullet}>
                        <Badge tone="outline">{bullet}</Badge>
                      </li>
                    ))}
                  </ul>
                </div>

                <div
                  className={
                    zone.wide ? "lg:border-l lg:border-white/8 lg:pl-10" : ""
                  }
                >
                  <dl
                    className={cn(
                      "mt-6 grid grid-cols-3 gap-2 border-t border-white/8 pt-5",
                      zone.wide && "lg:mt-0 lg:border-t-0 lg:pt-0",
                    )}
                  >
                    {zone.stats.map((stat) => (
                      <div key={stat.label}>
                        <dd className="font-mono text-sm text-neutral-100">
                          {stat.value}
                        </dd>
                        <dt className="mt-0.5 text-[11px] leading-tight text-muted-foreground">
                          {stat.label}
                        </dt>
                      </div>
                    ))}
                  </dl>

                  <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-neutral-200 transition-transform duration-200 group-hover:translate-x-0.5">
                    Enter zone
                    <ArrowUpRight className="h-4 w-4" aria-hidden />
                  </span>
                </div>
              </SpotlightCard>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-5">
        <Reveal className="lg:col-span-3">
          <BentoCard className="h-full p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
                  Your last vibe coding session
                </h2>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  Telemetry the employer sees — piloting quality, not
                  keystrokes.
                </p>
              </div>
              <Badge tone="strong">Score 82</Badge>
            </div>
            <div className="mt-7 grid gap-5 sm:grid-cols-2">
              {telemetryMetrics.slice(0, 6).map((metric) => (
                <Meter
                  key={metric.id}
                  label={metric.label}
                  value={metric.value}
                  valueLabel={metric.valueLabel}
                  tone={metric.tone}
                />
              ))}
            </div>
            <Link
              href="/vibe-coding"
              className="mt-7 inline-flex items-center gap-1.5 text-sm font-medium text-neutral-100 hover:underline"
            >
              See all 9 tracked signals
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </BentoCard>
        </Reveal>

        <Reveal delay={0.08} className="lg:col-span-2">
          <BentoCard className="h-full p-6 sm:p-7">
            <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
              Recent activity
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Workspace-wide sessions.
            </p>
            <ul className="mt-5 divide-y divide-white/8">
              {recentSessions.map((session) => (
                <li
                  key={session.id}
                  className="flex items-center gap-3 py-3.5 first:pt-0 last:pb-0"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl glossy text-xs font-medium">
                    {session.candidate
                      .split(" ")
                      .map((part) => part[0])
                      .join("")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-neutral-100">
                      {session.exercise}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {session.candidate} · {session.when}
                    </p>
                  </div>
                  <Badge
                    tone={
                      session.status === "Flagged"
                        ? "danger"
                        : session.status === "In review"
                          ? "warn"
                          : "success"
                    }
                  >
                    {session.score}
                  </Badge>
                </li>
              ))}
            </ul>
          </BentoCard>
        </Reveal>
      </section>
    </div>
  );
}
