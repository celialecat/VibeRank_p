"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export function Meter({
  value,
  label,
  hint,
  tone = "neutral",
  valueLabel,
}: {
  value: number;
  label: string;
  hint?: string;
  tone?: "neutral" | "dim" | "warn" | "danger";
  valueLabel?: string;
}) {
  const bar = {
    neutral: "bg-gradient-to-r from-neutral-500 to-white",
    dim: "bg-neutral-500",
    warn: "bg-warn",
    danger: "bg-destructive",
  }[tone];

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-neutral-200">{label}</span>
        <span className="font-mono text-sm text-neutral-400">
          {valueLabel ?? `${value}%`}
        </span>
      </div>
      <div
        role="meter"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
      >
        <motion.div
          initial={{ width: 0 }}
          whileInView={{ width: `${Math.min(100, Math.max(0, value))}%` }}
          viewport={{ once: true }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className={cn("h-full rounded-full", bar)}
        />
      </div>
      {hint ? (
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
