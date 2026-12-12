import type { Settings } from "./types.js";

export const SEARCH_INTERVAL_PRESETS = [30, 60, 120, 180, 360, 720, 1440];

export interface CustomSearchInterval {
  count: number;
  unit: "hours" | "days";
}

export type SearchScheduleChange =
  | { mode: "manual" }
  | { mode: "preset"; minutes: number }
  | { mode: "custom"; custom?: CustomSearchInterval };

export interface SearchSchedule {
  mode: SearchScheduleChange["mode"];
  custom?: CustomSearchInterval;
  /** Anchor the first automatic wait after switching out of Manual. */
  startFrom?: string;
}

export const customIntervalMinutes = ({ count, unit }: CustomSearchInterval) =>
  Math.round(count * (unit === "days" ? 1440 : 60));

export function searchSchedule(settings: Pick<Settings, "preferences" | "searchSchedule">): SearchSchedule {
  if (settings.searchSchedule) return settings.searchSchedule;
  const { intervalMinutes } = settings.preferences;
  if (SEARCH_INTERVAL_PRESETS.includes(intervalMinutes)) return { mode: "preset" };
  return {
    mode: "custom",
    custom: intervalMinutes % 1440 === 0
      ? { count: intervalMinutes / 1440, unit: "days" }
      : { count: intervalMinutes / 60, unit: "hours" },
  };
}
