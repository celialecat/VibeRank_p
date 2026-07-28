import Link from "next/link";
import { cn } from "@/lib/utils";

const variants = {
  /** White pill — the single loud element on a black page. */
  primary:
    "bg-foreground text-primary-foreground font-semibold hover:bg-white hover:shadow-halo",
  /** Glossy dark pill, the template's default CTA treatment. */
  secondary: "glossy text-neutral-100 hover:brightness-125",
  ghost: "text-neutral-400 hover:text-white hover:bg-white/5",
} as const;

const sizes = {
  sm: "h-9 px-4 text-sm",
  md: "h-11 px-5 text-sm",
  lg: "h-12 px-7 text-base",
} as const;

type BaseProps = {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  className?: string;
  children: React.ReactNode;
};

const base =
  "inline-flex cursor-pointer select-none items-center justify-center gap-2 rounded-full transition-all duration-200 ease-expo active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50";

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: BaseProps & React.ComponentProps<"button">) {
  return (
    <button
      className={cn(base, variants[variant], sizes[size], className)}
      {...props}
    >
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
}: BaseProps & { href: string }) {
  return (
    <Link
      href={href}
      className={cn(base, variants[variant], sizes[size], className)}
    >
      {children}
    </Link>
  );
}
