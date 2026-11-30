import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, ReceiptIndianRupee } from "lucide-react";
import { Badge, Button, Card, IconTile } from "@/shared/ui/primitives";
import { CardHeader } from "@/shared/ui/PageHeader";
import { EmptyState } from "@/shared/ui/layout";
import { CellMain, DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { formatCurrency, formatDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { Activity } from "../data";

export function ActivityTable({ items }: { items: Activity[] | null }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Recent financial activity"
        subtitle="Latest income and expense transactions."
        action={
          <Button asChild variant="ghost">
            <Link href="/expenses">
              View all
              <ArrowRight size="0.8125rem" />
            </Link>
          </Button>
        }
      />
      {!items || items.length === 0 ? (
        <EmptyState
          compact
          icon={ReceiptIndianRupee}
          title="No transactions in this period"
          description="Try selecting a broader date range to see financial activity."
        />
      ) : (
        <DataTable className="sm:min-w-170">
          <THead>
            <TH>Description</TH>
            <TH>Category</TH>
            <TH>Date</TH>
            <TH>Type</TH>
            <TH align="right">Amount</TH>
          </THead>
          <TBody>
            {items.map((item) => {
              const income = item.type === "Income";
              return (
                <TR key={item.id}>
                  <TD primary>
                    <CellMain
                      icon={
                        <IconTile tone={income ? "emerald" : "slate"} size="sm">
                          {income ? <ArrowUpRight size="0.9375rem" /> : <ArrowDownRight size="0.9375rem" />}
                        </IconTile>
                      }
                      title={item.description}
                      subtitle={item.source}
                    />
                  </TD>
                  <TD label="Category">
                    <Badge>{item.category}</Badge>
                  </TD>
                  <TD label="Date">{formatDate(item.dateISO)}</TD>
                  <TD label="Type">
                    <Badge tone={income ? "emerald" : "slate"}>{item.type}</Badge>
                  </TD>
                  <TD label="Amount" align="right" className={cn("font-semibold", income ? "text-success" : "text-foreground")}>
                    {income ? "+" : "−"} {formatCurrency(item.amount)}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      )}
    </Card>
  );
}
