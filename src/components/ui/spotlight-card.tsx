"use client";

import { motion, useMotionTemplate, useMotionValue } from "framer-motion";
import Link from "next/link";
import { useRef } from "react";
import { cn } from "@/lib/utils";

type SpotlightCardProps = {
  href?: string;
  glow?: string;
  className?: string;
  children: React.ReactNode;
};

/**
 * Bento tile with a cursor-tracking radial highlight (21st.dev / Aceternity style).
 * Falls back to a static card when the pointer never moves (touch, keyboard).
 */
export function SpotlightCard({
  href,
  glow = "rgb(255 255 255 / 0.1)",
  className,
  children,
}: SpotlightCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useMotionValue(-200);
  const y = useMotionValue(-200);
  const background = useMotionTemplate`radial-gradient(340px circle at ${x}px ${y}px, ${glow}, transparent 72%)`;

  const content = (
    <motion.div
      ref={ref}
      onPointerMove={(event) => {
        const bounds = ref.current?.getBoundingClientRect();
        if (!bounds) return;
        x.set(event.clientX - bounds.left);
        y.set(event.clientY - bounds.top);
      }}
      whileHover={{ y: -4 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className={cn(
        "group relative isolate overflow-hidden rounded-3xl bento hover:border-white/16",
        className,
      )}
    >
      <motion.div
        aria-hidden
        style={{ background }}
        className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />
      {children}
    </motion.div>
  );

  if (!href) return content;

  return (
    <Link href={href} className="block focus-visible:rounded-3xl">
      {content}
    </Link>
  );
}
