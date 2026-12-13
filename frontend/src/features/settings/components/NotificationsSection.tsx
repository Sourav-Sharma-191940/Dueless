"use client";

import { useState } from "react";
import { Button } from "@/shared/ui/primitives";
import { Switch } from "@/shared/ui/form";
import { toast } from "@/shared/ui/toast";
import type { NotificationSettings, Settings } from "../data";
import { useUpdateSettings } from "../hooks";
import { SettingRow, SettingsSection } from "./SettingsSection";

const alerts: { key: keyof NotificationSettings; title: string; description: string }[] = [
  {
    key: "bills",
    title: "Bill due dates",
    description: "Before a bill is due or when it becomes overdue.",
  },
  { key: "emi", title: "Loan EMIs", description: "Upcoming EMI debits and missed payments." },
  { key: "reminders", title: "Reminders", description: "Alerts for the reminders you create." },
  {
    key: "renewals",
    title: "Subscription renewals",
    description: "Before a subscription renews or its trial ends.",
  },
  {
    key: "documents",
    title: "Document expiry",
    description: "When a document is about to expire.",
  },
];

const channels: { key: keyof NotificationSettings; title: string; description: string }[] = [
  { key: "email", title: "Email", description: "Send alerts to your account email." },
  {
    key: "push",
    title: "Push notifications",
    description: "Send alerts to this browser or device.",
  },
];

export function NotificationsSection({ settings }: { settings: Settings }) {
  const update = useUpdateSettings();
  const [values, setValues] = useState<NotificationSettings>(settings.notifications);
  const dirty = JSON.stringify(values) !== JSON.stringify(settings.notifications);
  const toggle = (key: keyof NotificationSettings) => (checked: boolean) =>
    setValues((current) => ({ ...current, [key]: checked }));

  const save = () =>
    update.mutate(
      { ...settings, notifications: values },
      { onSuccess: () => toast.success("Notification settings saved") },
    );

  const renderRows = (items: typeof alerts) =>
    items.map((item) => (
      <SettingRow key={item.key} title={item.title} description={item.description}>
        <Switch checked={values[item.key]} onChange={toggle(item.key)}>
          <span className="sr-only">{item.title}</span>
        </Switch>
      </SettingRow>
    ));

  return (
    <SettingsSection
      title="Notifications"
      subtitle="Choose what you hear about and where."
      footer={
        <>
          {!dirty && (
            <span className="mr-auto text-xs text-subtle-foreground">No changes to save.</span>
          )}
          <Button disabled={!dirty || update.isPending} onClick={save}>
            {update.isPending ? "Saving..." : "Save notifications"}
          </Button>
        </>
      }
    >
      <h6 className="mb-1">Alerts</h6>
      <div className="mb-5">{renderRows(alerts)}</div>
      <h6 className="mb-1">Delivery</h6>
      {renderRows(channels)}
    </SettingsSection>
  );
}
