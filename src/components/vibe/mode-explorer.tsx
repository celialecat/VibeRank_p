"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Building2,
  FlaskConical,
  Github,
  Lock,
  Play,
  Sparkle,
  Star,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { exercises, repoModes, type RepoMode } from "@/lib/data";
import { cn } from "@/lib/utils";

const modeIcons: Record<RepoMode, typeof Github> = {
  "open-source": Github,
  "enterprise-raw": Building2,
  "platform-curated": FlaskConical,
  "enterprise-adhoc": Lock,
};

export function ModeExplorer() {
  const router = useRouter();
  const [active, setActive] = useState<RepoMode>("open-source");
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const mode = repoModes.find((item) => item.id === active)!;
  const modeExercises = exercises.filter((item) => item.mode === active);

  const launchExercise = async (exercise: (typeof exercises)[number]) => {
    if (launchingId) return;
    setLaunchingId(exercise.id);
    setLaunchError(null);
    try {
      const response = await fetch("/api/assessment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          assessmentId: exercise.assessmentId ?? "seed-vibe-assessment",
          candidateEmail: "candidate@viberank.local",
          candidateName: "Demo Candidate",
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error?.message ?? "Unable to launch this exercise");
      }
      const { sessionId, candidateToken } = payload.data as {
        sessionId: string;
        candidateToken: string | null;
      };
      const params = new URLSearchParams({ session: sessionId });
      if (candidateToken) params.set("token", candidateToken);
      router.push(`/vibe-coding/run?${params.toString()}`);
    } catch (cause) {
      const params = new URLSearchParams({ demo: exercise.id });
      router.push(`/vibe-coding/run?${params.toString()}`);
      setLaunchError((cause as Error).message);
    } finally {
      setLaunchingId(null);
    }
  };

  return (
    <div className="bento rounded-3xl p-2 ">
      <div
        role="tablist"
        aria-label="Repository ingestion modes"
        className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
      >
        {repoModes.map((item) => {
          const Icon = modeIcons[item.id];
          const selected = item.id === active;
          return (
            <button
              key={item.id}
              role="tab"
              type="button"
              aria-selected={selected}
              onClick={() => setActive(item.id)}
              className={cn(
                "relative flex min-h-[76px] cursor-pointer items-start gap-3 rounded-2xl px-4 py-3.5 text-left transition-colors duration-200 ease-expo",
                selected
                  ? "text-white"
                  : "text-neutral-400 hover:bg-white/5 hover:text-neutral-100",
              )}
            >
              {selected && (
                <motion.span
                  layoutId="mode-tab"
                  className="absolute inset-0 -z-10 rounded-2xl border border-white/20 bg-white/[0.08]"
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                />
              )}
              <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                <span className="block text-sm font-medium">{item.name}</span>
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                  {item.tagline}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={mode.id}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="mt-2 grid gap-4 rounded-2xl border border-white/8 bg-slate-950/30 p-5 lg:grid-cols-5 lg:p-6"
        >
          <div className="lg:col-span-2">
            <h2 className="text-lg font-semibold tracking-tight">{mode.name}</h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
              {mode.description}
            </p>

            <dl className="mt-5 space-y-3">
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-neutral-600">
                  Ingestion
                </dt>
                <dd className="mt-1 font-mono text-xs leading-relaxed text-neutral-100">
                  {mode.ingestion}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-neutral-600">
                  Isolation
                </dt>
                <dd className="mt-1 font-mono text-xs leading-relaxed text-neutral-100">
                  {mode.isolation}
                </dd>
              </div>
            </dl>

            <ul className="mt-5 space-y-2">
              {mode.examples.map((example) => (
                <li
                  key={example}
                  className="flex gap-2 text-xs leading-relaxed text-neutral-400"
                >
                  <Sparkle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent"
                    aria-hidden
                  />
                  {example}
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium text-neutral-100">
                Available exercises
              </h3>
              <Badge tone={mode.badge}>{modeExercises.length} ready</Badge>
            </div>

            <ul className="mt-3 space-y-2.5">
              {modeExercises.map((exercise) => (
                <li
                  key={exercise.id}
                  className="group rounded-2xl border border-white/8 bg-white/[0.03] p-4 transition-colors duration-200 hover:border-white/16 hover:bg-white/[0.06]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-neutral-100">
                        {exercise.title}
                      </p>
                      <p className="mt-1 font-mono text-xs text-muted-foreground">
                        {exercise.repo}
                        {exercise.stars ? (
                          <span className="ml-2 inline-flex items-center gap-1 align-middle">
                            <Star className="h-3 w-3" aria-hidden />
                            {exercise.stars}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void launchExercise(exercise)}
                      disabled={launchingId !== null}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden />
                      {launchingId === exercise.id ? "Launching..." : "Launch"}
                    </Button>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Badge>{exercise.track}</Badge>
                    <Badge tone="neutral">{exercise.difficulty}</Badge>
                    <Badge>{exercise.minutes} min</Badge>
                    {exercise.plantedFlaws > 0 ? (
                      <Badge tone="danger">
                        {exercise.plantedFlaws} planted flaws
                      </Badge>
                    ) : null}
                    {exercise.tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[11px] text-muted-foreground"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            {launchError ? (
              <p className="mt-3 text-xs text-destructive">{launchError}</p>
            ) : null}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
