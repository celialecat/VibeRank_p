import { cn } from "@/lib/utils";

/**
 * Ambient background: a steel-and-red gradient plate bleeding from the top of a
 * black page, over a faint grid. Purely decorative — hidden from assistive tech.
 */
export function AuroraBackground({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-background",
        className,
      )}
    >
      <div className="absolute inset-x-0 top-0 h-[86vh] bg-[url('/backdrop.svg')] bg-cover bg-top bg-no-repeat opacity-80" />
      <div className="absolute inset-x-0 top-0 h-[70vh] grid-bg mask-fade-b opacity-40" />
      <div className="absolute left-1/2 top-[-24rem] h-[42rem] w-[74rem] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgb(255_10_36_/_0.5),transparent_64%)] blur-3xl animate-glow-drift" />
      <div className="absolute left-1/2 top-[-30rem] h-[40rem] w-[52rem] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgb(255_255_255_/_0.2),transparent_60%)] blur-3xl" />
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-red/70 to-transparent" />
      <div className="absolute inset-0 bg-[radial-gradient(130%_95%_at_50%_0%,transparent_28%,rgb(0_0_0_/_0.94))]" />
    </div>
  );
}
