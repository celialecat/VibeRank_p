import { cn } from "@/lib/utils";

/** Infinite horizontal ticker; the list is duplicated so the loop is seamless. */
export function Marquee({
  items,
  className,
}: {
  items: readonly string[];
  className?: string;
}) {
  return (
    <div className={cn("mask-fade-x overflow-hidden", className)}>
      <ul className="flex w-max animate-marquee items-center gap-3">
        {[...items, ...items].map((item, index) => (
          <li
            key={`${item}-${index}`}
            aria-hidden={index >= items.length}
            className="whitespace-nowrap rounded-full glossy px-4 py-2 font-mono text-xs uppercase tracking-[0.16em] text-neutral-400"
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
