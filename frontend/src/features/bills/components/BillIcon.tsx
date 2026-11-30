import {
  CreditCard,
  GraduationCap,
  HeartPulse,
  House,
  ReceiptIndianRupee,
  ShieldCheck,
  Smartphone,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { IconTile, type Tone } from "@/shared/ui/primitives";

const categoryStyle: Record<string, { icon: LucideIcon; tone: Tone }> = {
  Utilities: { icon: Zap, tone: "amber" },
  Housing: { icon: House, tone: "indigo" },
  Internet: { icon: Wifi, tone: "indigo" },
  Mobile: { icon: Smartphone, tone: "emerald" },
  Insurance: { icon: ShieldCheck, tone: "emerald" },
  "Credit Card": { icon: CreditCard, tone: "rose" },
  Education: { icon: GraduationCap, tone: "indigo" },
  Healthcare: { icon: HeartPulse, tone: "rose" },
};

/** Icon tile for a bill, picked from its category. */
export function BillIcon({ category, large = false }: { category: string; large?: boolean }) {
  const { icon: Icon, tone } = categoryStyle[category] ?? { icon: ReceiptIndianRupee, tone: "slate" as Tone };
  return (
    <IconTile tone={tone} size={large ? "lg" : "sm"}>
      <Icon size={large ? "1.375rem" : "1rem"} />
    </IconTile>
  );
}
