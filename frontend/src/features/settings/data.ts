export interface Preferences {
  currency: string;
  dateFormat: string;
  /** Route opened after sign-in, e.g. "/" or "/bills". */
  landingPage: string;
}

export interface NotificationSettings {
  bills: boolean;
  emi: boolean;
  reminders: boolean;
  renewals: boolean;
  documents: boolean;
  email: boolean;
  push: boolean;
}

export interface Settings {
  preferences: Preferences;
  notifications: NotificationSettings;
}

export interface ActiveSession {
  id: number;
  device: string;
  location: string;
  lastActive: string;
  current: boolean;
}

export const currencies = ["INR (₹)", "USD ($)", "EUR (€)", "GBP (£)"];
export const dateFormats = ["DD MMM YYYY", "DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"];

export const defaultSettings: Settings = {
  preferences: { currency: "INR (₹)", dateFormat: "DD MMM YYYY", landingPage: "/" },
  notifications: {
    bills: true,
    emi: true,
    reminders: true,
    renewals: true,
    documents: false,
    email: true,
    push: false,
  },
};

export const sessionFixtures: ActiveSession[] = [
  { id: 1, device: "Chrome on macOS", location: "Mumbai, IN", lastActive: "Active now", current: true },
  { id: 2, device: "Safari on iPhone", location: "Mumbai, IN", lastActive: "2 hours ago", current: false },
  { id: 3, device: "Firefox on Windows", location: "Pune, IN", lastActive: "5 days ago", current: false },
];
