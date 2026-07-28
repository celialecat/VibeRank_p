import { cn } from "@/lib/utils";

/** Bento tile: near-black gradient fill, hairline border, deep drop shadow. */
export function BentoCard({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "bento rounded-3xl transition-colors duration-200 ease-expo",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
