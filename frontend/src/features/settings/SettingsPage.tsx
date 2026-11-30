"use client";

import { useState } from "react";
import { PageHeader } from "@/shared/ui/PageHeader";
import { FilterChips, PageStack } from "@/shared/ui/layout";
import { Skeleton } from "@/shared/ui/Skeleton";
import { useSettings } from "./hooks";
import { NotificationsSection } from "./components/NotificationsSection";
import { PreferencesSection } from "./components/PreferencesSection";
import { ProfileSection } from "./components/ProfileSection";
import { SecuritySection } from "./components/SecuritySection";

const tabs = ["Profile", "Preferences", "Notifications", "Security"] as const;
type Tab = (typeof tabs)[number];

export function SettingsPage() {
  const [tab, setTab] = useState<Tab>("Profile");
  const { data: settings } = useSettings();

  return (
    <PageStack>
      <PageHeader title="Settings" subtitle="Manage your profile, preferences, notifications and security." />
      <FilterChips options={tabs} value={tab} onChange={setTab} label="Settings sections" />
      <div className="max-w-3xl">
        {tab === "Profile" && <ProfileSection />}
        {tab === "Security" && <SecuritySection />}
        {(tab === "Preferences" || tab === "Notifications") &&
          (settings ? (
            tab === "Preferences" ? (
              <PreferencesSection settings={settings} />
            ) : (
              <NotificationsSection settings={settings} />
            )
          ) : (
            <div role="status" aria-label="Loading settings" className="grid gap-3 rounded-lg border border-border bg-card p-4">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ))}
      </div>
    </PageStack>
  );
}
