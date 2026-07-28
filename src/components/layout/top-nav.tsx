"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import { navItems } from "@/components/layout/nav-items";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/** Floating glossy pill navigation, the template's signature header. */
export function TopNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-3 z-50 px-4 sm:top-5 sm:px-6">
      <div className="mx-auto flex w-full max-w-6xl items-center gap-3 rounded-full glossy px-3 py-2 backdrop-blur-xl sm:px-4">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 rounded-full py-1 pl-1 pr-2"
          onClick={() => setOpen(false)}
        >
          <span className="h-8 w-8 rounded-full bg-[radial-gradient(circle_at_30%_25%,#ffffff,#8f8f8f_45%,#151515_100%)] shadow-[inset_0_1px_2px_rgb(255_255_255_/_0.6)]" />
          <span className="text-sm font-semibold tracking-tight sm:text-base">
            VibeRank
          </span>
        </Link>

        <nav
          aria-label="Main"
          className="mx-auto hidden items-center gap-1 lg:flex"
        >
          {navItems.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative rounded-full px-3.5 py-2 text-sm transition-colors duration-200",
                  active
                    ? "text-white"
                    : "text-neutral-400 hover:text-neutral-100",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute inset-0 -z-10 rounded-full border border-white/10 bg-white/[0.07]"
                    transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  />
                )}
                {item.short}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <ButtonLink
            href="/vibe-coding"
            size="sm"
            className="hidden sm:inline-flex"
          >
            Start a run
          </ButtonLink>
          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((prev) => !prev)}
            className="grid h-10 w-10 cursor-pointer place-items-center rounded-full text-neutral-300 transition-colors hover:bg-white/8 hover:text-white lg:hidden"
          >
            {open ? (
              <X className="h-5 w-5" aria-hidden />
            ) : (
              <Menu className="h-5 w-5" aria-hidden />
            )}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            aria-label="Main"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto mt-2 w-full max-w-6xl overflow-hidden rounded-3xl bento p-2 backdrop-blur-xl lg:hidden"
          >
            {navItems.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "flex min-h-[52px] items-center gap-3 rounded-2xl px-3 text-sm transition-colors",
                    active
                      ? "bg-white/[0.07] text-white"
                      : "text-neutral-400 hover:text-white",
                  )}
                >
                  <item.icon className="h-4 w-4" aria-hidden />
                  {item.label}
                </Link>
              );
            })}
            <ButtonLink
              href="/vibe-coding"
              className="mt-2 w-full sm:hidden"
              size="md"
            >
              Start a run
            </ButtonLink>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
