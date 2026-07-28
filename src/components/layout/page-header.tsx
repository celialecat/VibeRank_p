import { Badge } from "@/components/ui/badge";
import { Reveal } from "@/components/ui/reveal";

type IconType = React.ComponentType<{ className?: string }>;

export function PageHeader({
  eyebrow,
  eyebrowIcon: EyebrowIcon,
  kicker,
  title,
  description,
}: {
  eyebrow: string;
  eyebrowIcon: IconType;
  kicker: string;
  title: string;
  description: string;
}) {
  return (
    <Reveal className="pt-4 text-center sm:pt-8">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Badge tone="strong">
          <EyebrowIcon className="h-3.5 w-3.5" />
          {eyebrow}
        </Badge>
        <Badge tone="outline">{kicker}</Badge>
      </div>
      <h1 className="mx-auto mt-6 max-w-3xl text-balance text-4xl font-semibold leading-[1.06] tracking-[-0.03em] sm:text-5xl lg:text-6xl">
        <span className="text-metal">{title}</span>
      </h1>
      <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground">
        {description}
      </p>
    </Reveal>
  );
}
