import { Progress } from "@/shared/ui/Progress";
import { passwordStrength } from "@/shared/lib/validation";

const levels = [
  { label: "Enter a password", color: "slate" },
  { label: "Weak", color: "rose" },
  { label: "Fair", color: "amber" },
  { label: "Good", color: "blue" },
  { label: "Strong", color: "emerald" },
] as const;

export function PasswordStrength({ password }: { password: string }) {
  const score = passwordStrength(password);
  const { label, color } = levels[score];
  const text = password && score === 0 ? "Too short" : label;
  return (
    <div className="grid gap-1" aria-live="polite">
      <Progress value={(score / 4) * 100} color={color} label="Password strength" />
      <span className="text-3xs text-subtle-foreground">Password strength: {text}</span>
    </div>
  );
}
