import { Dumbbell } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PracticeArena } from "@/components/practice/practice-arena";
import { Reveal } from "@/components/ui/reveal";

export const metadata = { title: "Practice · VibeRank" };

export default function PracticePage() {
  return (
    <div className="space-y-8 pb-10">
      <PageHeader
        eyebrow="Training"
        eyebrowIcon={Dumbbell}
        kicker="Candidate account"
        title="Practice"
        description="The whole problem bank, open to anyone with a practice account: mined pull requests, sabotaged repositories, public datasets, synthetic variations and problems drawn from research papers — filtered by origin and difficulty, graded in the same sandbox as the real assessments."
      />
      <Reveal delay={0.06}>
        <PracticeArena />
      </Reveal>
    </div>
  );
}
