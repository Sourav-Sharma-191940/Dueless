import { cn } from "@/shared/lib/utils";
import type { Subscription } from "../types";

/** Third-party brand colours live in theme.css (--brand-*); full class names so Tailwind can see them. */
const brandClass: Record<string, string> = {
  netflix: "bg-brand-netflix text-primary-foreground",
  spotify: "bg-brand-spotify text-primary-foreground",
  youtube: "bg-brand-youtube text-primary-foreground",
  google: "bg-brand-google text-primary-foreground",
  microsoft: "bg-brand-microsoft text-primary-foreground",
  amazon: "bg-brand-amazon text-brand-amazon-foreground",
  cult: "bg-brand-cult text-primary-foreground",
};
type LogoSize = "sm" | "md" | "lg";

const sizeClass: Record<LogoSize, string> = {
  sm: "size-7.5 rounded-sm text-sm",
  md: "size-9.5 rounded-md text-lg",
  lg: "size-11.5 rounded-lg text-2xl",
};

/** Smaller lettering for the long "YT"-style wordmark brand. */
const compactText: Record<LogoSize, string> = {
  sm: "text-2xs",
  md: "text-xs",
  lg: "text-xs",
};

export function ServiceLogo({
  item,
  small = false,
  large = false,
}: {
  item: Subscription;
  small?: boolean;
  large?: boolean;
}) {
  const size: LogoSize = small ? "sm" : large ? "lg" : "md";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center self-center leading-none font-bold tracking-tight",
        sizeClass[size],
        brandClass[item.brand] ?? "bg-primary text-primary-foreground",
        item.brand === "youtube" && compactText[size],
        item.brand === "amazon" ? "normal-case" : "uppercase",
      )}
    >
      {item.initials}
    </span>
  );
}
