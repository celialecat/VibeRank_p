import { Settings2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Reveal } from "@/components/ui/reveal";
import { EmployerSettings } from "@/components/settings/employer-settings";

export default function SettingsPage() {
  return (
    <div className="space-y-8 pb-10">
      <PageHeader
        eyebrow="Employer panel"
        eyebrowIcon={Settings2}
        kicker={"Acme Corp workspace"}
        title={"Assessment configuration"}
        description={"Pick the assistant model your licences cover, decide which tools the candidate may use during the exercise, and tune how hard the AI Judge pushes."}
      />

      <Reveal delay={0.06}>
        <EmployerSettings />
      </Reveal>
    </div>
  );
}
