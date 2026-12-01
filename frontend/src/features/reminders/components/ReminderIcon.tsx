import { Bell, CreditCard, FileText, Landmark, RefreshCw, User, type LucideIcon } from "lucide-react";
import { IconTile, type Tone } from "@/shared/ui/primitives";
import type { Priority } from "../types";

const categoryStyle: Record<string, { icon: LucideIcon; tone: Tone }> = {
  "Bills & Payments": { icon: CreditCard, tone: "amber" },
  "Loans & EMIs": { icon: Landmark, tone: "indigo" },
  Subscriptions: { icon: RefreshCw, tone: "emerald" },
  Documents: { icon: FileText, tone: "slate" },
  Personal: { icon: User, tone: "rose" },
};

/** Icon tile for a reminder, picked from its category. */
export function ReminderIcon({ category, large = false }: { category: string; large?: boolean }) {
  const { icon: Icon, tone } = categoryStyle[category] ?? { icon: Bell, tone: "slate" as Tone };
  return (
    <IconTile tone={tone} size={large ? "lg" : "sm"}>
      <Icon size={large ? "1.375rem" : "1rem"} />
    </IconTile>
  );
}

export const priorityTone = (priority: Priority): Tone =>
  priority === "High" ? "rose" : priority === "Medium" ? "amber" : "slate";
