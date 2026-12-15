import { Car, HeartPulse, House, Plane, ShieldCheck, Umbrella, type LucideIcon } from "lucide-react";
import { IconTile, type Tone } from "@/shared/ui/primitives";

const kindStyle: Record<string, { icon: LucideIcon; tone: Tone }> = {
  Health: { icon: HeartPulse, tone: "rose" },
  "Term life": { icon: Umbrella, tone: "indigo" },
  "Life / endowment": { icon: Umbrella, tone: "indigo" },
  Vehicle: { icon: Car, tone: "amber" },
  Home: { icon: House, tone: "emerald" },
  Travel: { icon: Plane, tone: "indigo" },
};

/** Icon tile for a policy, picked from its type. */
export function PolicyIcon({ kind, large = false }: { kind: string; large?: boolean }) {
  const { icon: Icon, tone } = kindStyle[kind] ?? { icon: ShieldCheck, tone: "slate" as Tone };
  return (
    <IconTile tone={tone} size={large ? "lg" : "sm"}>
      <Icon size={large ? "1.375rem" : "1rem"} />
    </IconTile>
  );
}
