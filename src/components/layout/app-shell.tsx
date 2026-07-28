import { AuroraBackground } from "@/components/ui/aurora-background";
import { SiteFooter } from "@/components/layout/site-footer";
import { TopNav } from "@/components/layout/top-nav";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-dvh">
      <AuroraBackground />
      <TopNav />
      <main className="mx-auto w-full max-w-6xl px-4 pb-24 pt-10 sm:px-6 sm:pt-16">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
