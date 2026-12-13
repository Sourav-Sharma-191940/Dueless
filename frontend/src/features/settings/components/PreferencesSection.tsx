"use client";

import { useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/shared/ui/primitives";
import { SegmentedControl } from "@/shared/ui/layout";
import { Select } from "@/shared/ui/Select";
import { toast } from "@/shared/ui/toast";
import { navItems } from "@/shared/config/nav";
import { useTheme } from "@/shared/theme/ThemeProvider";
import type { ThemePreference } from "@/shared/theme/constants";
import { currencies, dateFormats, type Preferences } from "../data";
import { useUpdateSettings } from "../hooks";
import type { Settings } from "../data";
import { SettingRow, SettingsSection } from "./SettingsSection";

const themeOptions = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
] as const satisfies readonly { value: ThemePreference; label: string; icon: typeof Sun }[];

export function PreferencesSection({ settings }: { settings: Settings }) {
  const { preference, setPreference } = useTheme();
  const update = useUpdateSettings();
  const [values, setValues] = useState<Preferences>(settings.preferences);
  const dirty = JSON.stringify(values) !== JSON.stringify(settings.preferences);
  const set = <K extends keyof Preferences>(key: K, value: Preferences[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const save = () =>
    update.mutate(
      { ...settings, preferences: values },
      { onSuccess: () => toast.success("Preferences saved") },
    );

  return (
    <SettingsSection
      title="Preferences"
      subtitle="How the app looks and where it opens."
      footer={
        <>
          {!dirty && (
            <span className="mr-auto text-xs text-subtle-foreground">No changes to save.</span>
          )}
          <Button disabled={!dirty || update.isPending} onClick={save}>
            {update.isPending ? "Saving..." : "Save preferences"}
          </Button>
        </>
      }
    >
      <SettingRow title="Theme" description="Applies immediately on this device.">
        <SegmentedControl
          label="Theme"
          value={preference}
          onChange={setPreference}
          options={themeOptions}
          className="w-full sm:w-64"
        />
      </SettingRow>
      <SettingRow title="Currency" description="Used when showing amounts.">
        <Select
          value={values.currency}
          onChange={(value) => set("currency", value)}
          label="Currency"
          className="w-full sm:w-44"
        >
          {currencies.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </Select>
      </SettingRow>
      <SettingRow title="Date format" description="Used when showing dates.">
        <Select
          value={values.dateFormat}
          onChange={(value) => set("dateFormat", value)}
          label="Date format"
          className="w-full sm:w-44"
        >
          {dateFormats.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </Select>
      </SettingRow>
      <SettingRow title="Start page" description="The page you land on after signing in.">
        <Select
          value={values.landingPage}
          onChange={(value) => set("landingPage", value)}
          label="Start page"
          className="w-full sm:w-44"
        >
          {navItems.map((item) => (
            <option key={item.href} value={item.href}>
              {item.label}
            </option>
          ))}
        </Select>
      </SettingRow>
      <p className="mt-3 text-3xs text-subtle-foreground">
        Your start page applies the next time you sign in. Currency and date format are saved to
        your account, but amounts and dates still show as ₹ and DD MMM YYYY for now.
      </p>
    </SettingsSection>
  );
}
