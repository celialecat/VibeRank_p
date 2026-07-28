import { cn } from "@/lib/utils";

const tones = {
  neutral: "border-white/10 bg-white/[0.04] text-neutral-300",
  strong: "border-white/20 bg-white/10 text-white",
  outline: "border-white/12 bg-transparent text-neutral-400",
  success: "border-success/25 bg-success/10 text-success",
  danger: "border-destructive/25 bg-destructive/10 text-destructive",
  warn: "border-warn/25 bg-warn/10 text-warn",
} as const;

export type BadgeTone = keyof typeof tones;

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tracking-wide",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
