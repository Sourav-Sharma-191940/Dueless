import {
  CircleDollarSign,
  Clock3,
  CreditCard,
  FileText,
  LayoutDashboard,
  ReceiptText,
  RefreshCw,
  Settings,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  icon: LucideIcon;
  href: string;
  count?: number;
}

/**
 * Single source of truth for primary navigation.
 */
export const navItems: NavItem[] = [
  { label: "Dashboard", icon: LayoutDashboard, href: "/" },
  { label: "Documents", icon: FileText, href: "/documents" },
  { label: "Expenses", icon: ReceiptText, href: "/expenses" },
  { label: "Loans & EMIs", icon: CircleDollarSign, href: "/loans" },
  { label: "Subscriptions", icon: RefreshCw, href: "/subscriptions" },
  { label: "Bills & Payments", icon: CreditCard, href: "/bills" },
  { label: "Reminders", icon: Clock3, href: "/reminders", count: 3 },
  { label: "Analytics", icon: TrendingUp, href: "/analytics" },
];

export const settingsNav: { label: string; icon: LucideIcon; href: string } = {
  label: "Settings",
  icon: Settings,
  href: "/settings",
};

