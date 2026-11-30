import type { ComponentProps } from "react";
import { cn } from "@/shared/lib/utils";

/** Pulsing placeholder block for loading states. Size it with `className`. */
export function Skeleton({ className, ...props }: ComponentProps<"span">) {
  return <span aria-hidden className={cn("block animate-pulse rounded-sm bg-secondary", className)} {...props} />;
}
