import Link from "next/link";
import { navItems } from "@/components/layout/nav-items";

const columns = [
  {
    title: "Product",
    links: navItems.map((item) => ({ label: item.label, href: item.href })),
  },
  {
    title: "Assessment",
    links: [
      { label: "Repository modes", href: "/vibe-coding" },
      { label: "Tracked signals", href: "/vibe-coding" },
      { label: "Problem banks", href: "/ai-judge" },
      { label: "Hidden report", href: "/ai-judge" },
    ],
  },
  {
    title: "Workspace",
    links: [
      { label: "Assistant model", href: "/settings" },
      { label: "Allowed tools", href: "/settings" },
      { label: "Judge severity", href: "/settings" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-white/8">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="h-8 w-8 rounded-full bg-[radial-gradient(circle_at_30%_25%,#ffffff,#8f8f8f_45%,#151515_100%)]" />
            <span className="text-base font-semibold tracking-tight">
              VibeRank
            </span>
          </div>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted-foreground">
            Technical assessment for the AI era: pilot an agent inside a real
            codebase, then defend your reasoning to an examiner that knows the
            answer.
          </p>
        </div>
        {columns.map((column) => (
          <div key={column.title}>
            <h2 className="text-sm font-medium text-neutral-200">
              {column.title}
            </h2>
            <ul className="mt-3 space-y-2">
              {column.links.map((link) => (
                <li key={`${column.title}-${link.label}`}>
                  <Link
                    href={link.href}
                    className="text-sm text-muted-foreground transition-colors hover:text-white"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto w-full max-w-6xl px-4 pb-10 text-xs text-neutral-600 sm:px-6">
        MVP — the marketing pages illustrate the product; live runs, judge sessions and
        practice submissions execute for real in sandboxes.
      </div>
    </footer>
  );
}
