import { createContext, useContext } from "react";
import { createStore } from "zustand";
import type { ScreenProps } from "../ui";
import type { fromSnapshot } from "./live";

export type Screen =
  | "today"
  | "jobs"
  | "applications"
  | "profile"
  | "search"
  | "answers"
  | "workflow"
  | "sources"
  | "connections"
  | "activity"
  | "profile-preview"
  | "search-preview"
  | "automation-preview";

export type ConnectionTab =
  "ai" | "browser" | "gmail" | "apify" | "jev" | "sites";

type DashboardNavigation = {
  screen: Screen;
  selected: number | null;
  sourceFilter: string | null;
  jobSection?: "drafts" | "application";
  connectionTab: ConnectionTab;
  route: number;
  direction: number;
};

export const createDashboardNavigation = () =>
  createStore<DashboardNavigation>()(() => ({
    screen: "today",
    selected: null,
    sourceFilter: null,
    connectionTab: "ai",
    route: 0,
    direction: 1,
  }));

export interface Dash extends ScreenProps, ReturnType<typeof fromSnapshot> {
  go: (screen: Screen, connectionTab?: ConnectionTab) => void;
  openJob: (id: number, section?: "drafts" | "application") => void;
  selected: number | null;
  select: (id: number) => void;
  jobSection: "drafts" | "application" | undefined;
  searching: boolean;
  search: () => void;
  markSeen: () => void;
  browseSource: (source: string) => void;
  sourceFilter: string | null;
  connectionTab: ConnectionTab;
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
