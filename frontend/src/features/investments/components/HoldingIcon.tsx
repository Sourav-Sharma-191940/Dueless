import { Banknote, ChartNoAxesCombined, Coins, Gem, Landmark, PiggyBank, type LucideIcon } from "lucide-react";
import { IconTile, type Tone } from "@/shared/ui/primitives";

const kindStyle: Record<string, { icon: LucideIcon; tone: Tone }> = {
  "Mutual fund": { icon: ChartNoAxesCombined, tone: "indigo" },
  Stock: { icon: ChartNoAxesCombined, tone: "indigo" },
  ETF: { icon: ChartNoAxesCombined, tone: "indigo" },
  "Fixed deposit": { icon: Landmark, tone: "emerald" },
  "Recurring deposit": { icon: Landmark, tone: "emerald" },
  PPF: { icon: PiggyBank, tone: "emerald" },
  EPF: { icon: PiggyBank, tone: "emerald" },
  NPS: { icon: PiggyBank, tone: "amber" },
  "Bond / SGB": { icon: Banknote, tone: "amber" },
  Gold: { icon: Gem, tone: "amber" },
  "Chit fund": { icon: Coins, tone: "rose" },
};

/** Icon tile for a holding, picked from its type. */
export function HoldingIcon({ kind, large = false }: { kind: string; large?: boolean }) {
  const { icon: Icon, tone } = kindStyle[kind] ?? { icon: Coins, tone: "slate" as Tone };
  return (
    <IconTile tone={tone} size={large ? "lg" : "sm"}>
      <Icon size={large ? "1.375rem" : "1rem"} />
    </IconTile>
  );
}
