"use client";

import { useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { CheckTile, Field, FormGrid, Input } from "@/shared/ui/form";
import { exportCsv } from "@/shared/lib/export-csv";
import { formatDate } from "@/shared/lib/format";
import type { AnalyticsReport } from "../data";

export const reportSections = [
  "Income",
  "Expenses",
  "Category breakdown",
  "Loans & EMIs",
  "Subscriptions",
  "Bills & Payments",
] as const;
type Section = (typeof reportSections)[number];

const slug = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Build one block of CSV rows per selected section, separated by a blank row. */
function buildRows(report: AnalyticsReport, sections: Section[]): (string | number)[][] {
  const rows: (string | number)[][] = [];
  const add = (title: string, header: string[], body: (string | number)[][]) => {
    if (rows.length) rows.push([]);
    rows.push([title], header, ...body);
  };
  if (sections.includes("Income")) {
    add("Income", ["Month", "Amount"], report.monthly.map((item) => [item.month, item.income]));
    add("Income sources", ["Source", "Amount"], report.incomeSources.map((item) => [item.name, item.amount]));
  }
  if (sections.includes("Expenses")) {
    add("Expenses", ["Month", "Amount"], report.monthly.map((item) => [item.month, item.expenses]));
  }
  if (sections.includes("Category breakdown")) {
    add("Category breakdown", ["Category", "Amount"], report.spending.map((item) => [item.name, item.amount]));
  }
  const { loans, subscriptions, bills } = report.commitments;
  if (sections.includes("Loans & EMIs")) {
    add("Loans & EMIs", ["Metric", "Value"], [
      ["Active loans", loans.count],
      ["Outstanding balance", loans.outstanding],
      ["Monthly EMI", loans.monthlyEmi],
    ]);
  }
  if (sections.includes("Subscriptions")) {
    add("Subscriptions", ["Metric", "Value"], [
      ["Active subscriptions", subscriptions.count],
      ["Monthly recurring", subscriptions.monthly],
      ["Annual projected", subscriptions.monthly * 12],
    ]);
  }
  if (sections.includes("Bills & Payments")) {
    add("Bills & Payments", ["Metric", "Value"], [
      ["Overdue bills", bills.overdue],
      ["Upcoming bills", bills.upcoming],
      ["Paid this month", bills.paidThisMonth],
    ]);
  }
  if (sections.includes("Income") || sections.includes("Expenses")) {
    add(
      "Recent activity",
      ["Description", "Category", "Date", "Type", "Amount"],
      report.activity.map((item) => [item.description, item.category, formatDate(item.dateISO), item.type, item.amount]),
    );
  }
  return rows;
}

export function ExportModal({
  report,
  range,
  onClose,
  onExported,
}: {
  report: AnalyticsReport;
  range: string;
  onClose: () => void;
  onExported: () => void;
}) {
  const [name, setName] = useState("Personal finance report");
  const [sections, setSections] = useState<Section[]>([...reportSections]);
  const [submitted, setSubmitted] = useState(false);

  const toggle = (section: Section, checked: boolean) =>
    setSections((current) => (checked ? [...current, section] : current.filter((item) => item !== section)));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!name.trim() || sections.length === 0) return;
    exportCsv(slug(name) || "report", buildRows(report, sections));
    onExported();
  };

  return (
    <FormModal
      title="Export report"
      subtitle="Choose the financial sections to include. Reports download as CSV; PDF is coming soon."
      onSubmit={submit}
      onClose={onClose}
    >
      <FormGrid>
        <Field label="Report name" required error={submitted && !name.trim() && "Enter a report name."}>
          <Input value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Date range">
          <Input value={range} readOnly />
        </Field>
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-2xs font-semibold text-muted-foreground">
            Report sections to include
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {reportSections.map((section) => (
              <CheckTile
                key={section}
                title={section}
                checked={sections.includes(section)}
                onChange={(checked) => toggle(section, checked)}
                className="self-stretch"
              />
            ))}
          </div>
          {submitted && sections.length === 0 && (
            <em role="alert" className="text-3xs font-medium text-destructive not-italic">
              Select at least one report section.
            </em>
          )}
        </fieldset>
      </FormGrid>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">
          <Download size="0.9375rem" />
          Export report
        </Button>
      </DialogFooter>
    </FormModal>
  );
}
