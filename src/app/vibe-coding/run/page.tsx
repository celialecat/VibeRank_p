import { Terminal } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Reveal } from "@/components/ui/reveal";
import { VibeWorkspace } from "@/components/vibe/vibe-workspace";

export const metadata = { title: "Vibe coding run · VibeRank" };

export default function VibeCodingRunPage() {
  return (
    <div className="space-y-8 pb-10">
      <PageHeader
        eyebrow="Live run"
        eyebrowIcon={Terminal}
        kicker="Sandboxed agent session"
        title="Vibe coding workspace"
        description="Your checkout lives in an ephemeral sandbox. Attach the files the agent needs, constrain it, edit what it gives you, then submit for the hidden tests."
      />
      <Reveal delay={0.06}>
        <VibeWorkspace />
      </Reveal>
    </div>
  );
}
