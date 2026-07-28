import { GraduationCap, MessagesSquare, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BentoCard } from "@/components/ui/bento-card";
import { Reveal } from "@/components/ui/reveal";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { learningResources } from "@/lib/data";

const tutors = [
  {
    name: "Vibe coding coach",
    detail:
      "Reviews your prompt transcripts from past runs and drills the weakest signal — usually context efficiency or diff discipline.",
  },
  {
    name: "Algorithms tutor",
    detail:
      "Socratic drilling on the tracks you failed in AI Judge mode, with progressively harder variants of the same problem family.",
  },
  {
    name: "Mathematics tutor",
    detail:
      "Demands each justification step; refuses to accept a result until the intermediate lemma is stated.",
  },
];

const trackTone = {
  "Vibe Coding": "strong",
  Algorithms: "neutral",
  Mathematics: "outline",
} as const;

export default function LearningPage() {
  return (
    <div className="space-y-10 pb-10">
      <PageHeader
        eyebrow="Zone 03"
        eyebrowIcon={GraduationCap}
        kicker={"Training & 1-to-1 tutoring"}
        title={"Learning"}
        description={"Courses and labs on vibe coding, plus 1-to-1 AI tutoring on algorithmics and mathematics. Every resource maps to a signal the assessment measures."}
      />

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {learningResources.map((resource, index) => (
          <Reveal key={resource.id} delay={0.05 * index}>
            <SpotlightCard
              glow="rgb(56 189 248 / 0.2)"
              className="h-full p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge tone={trackTone[resource.track]}>{resource.track}</Badge>
                <Badge>{resource.kind}</Badge>
              </div>
              <h2 className="mt-4 text-base font-semibold leading-snug tracking-tight">
                {resource.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {resource.summary}
              </p>
              <div className="mt-4 flex items-center gap-3 text-xs text-muted-foreground">
                <span>{resource.lessons} lessons</span>
                <span aria-hidden>·</span>
                <span>{resource.minutes} min</span>
              </div>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                <div
                  className="h-full rounded-full bg-neutral-200"
                  style={{ width: `${resource.progress}%` }}
                />
              </div>
              <div className="mt-4 flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">
                  {resource.progress > 0
                    ? `${resource.progress}% complete`
                    : "Not started"}
                </span>
                <Button size="sm" variant="secondary">
                  {resource.progress > 0 ? "Resume" : "Start"}
                </Button>
              </div>
            </SpotlightCard>
          </Reveal>
        ))}
      </section>

      <Reveal>
        <BentoCard className="p-6">
          <div className="flex items-center gap-2">
            <MessagesSquare className="h-4 w-4 text-neutral-300" aria-hidden />
            <h2 className="text-lg font-semibold tracking-tight">
              1-to-1 AI tutors
            </h2>
          </div>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Same engine as the AI Judge, opposite intent: here it explains.
          </p>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {tutors.map((tutor) => (
              <div
                key={tutor.name}
                className="rounded-2xl border border-white/8 bg-white/[0.03] p-4"
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-accent" aria-hidden />
                  <p className="text-sm font-medium text-neutral-100">
                    {tutor.name}
                  </p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {tutor.detail}
                </p>
                <Button size="sm" variant="ghost" className="mt-3 px-0">
                  Open session
                </Button>
              </div>
            ))}
          </div>
        </BentoCard>
      </Reveal>
    </div>
  );
}
