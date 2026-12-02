import { createContext, useContext } from "react";
import type { ScreenProps } from "../ui";
import type { fromSnapshot } from "./live";

export type Screen =
  | "today"
  | "jobs"
  | "applications"
  | "profile"
  | "tailoring"
  | "preferences"
  | "sources"
  | "connections"
  | "activity"
  | "settings";

export type SettingsTab =
  | "search"
  | "sources"
  | "answers"
  | "documents"
  | "ai"
  | "browser"
  | "gmail"
  | "apify"
  | "jev"
  | "sites"
  | "background";

export interface Dash extends ScreenProps, ReturnType<typeof fromSnapshot> {
  go: (screen: Screen, settingsTab?: SettingsTab) => void;
  openJob: (id: number, section?: "drafts" | "application") => void;
  selected: number | null;
  select: (id: number) => void;
  jobSection: "drafts" | "application" | undefined;
  searching: boolean;
  search: () => void;
  markSeen: () => void;
  browseSource: (source: string) => void;
  sourceFilter: string | null;
  settingsTab: SettingsTab;
  error: string;
}

export const DashContext = createContext<Dash | null>(null);
export function useDash() {
  const value = useContext(DashContext);
  if (!value) throw new Error("Dashboard context missing");
  return value;
}

export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");
