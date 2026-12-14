import { searchSchedule } from "../../shared/search-schedule.js";
import type { SearchRun, Settings } from "../../shared/types.js";

export function scheduledSearchTime(
  last: SearchRun | null | undefined,
  settings: Settings,
) {
  const schedule = searchSchedule(settings);
  const start = [last?.finished, schedule.startFrom]
    .filter((time): time is string => Boolean(time))
    .sort()
    .at(-1);
  return start
    ? new Date(
        Date.parse(start) + settings.preferences.intervalMinutes * 60_000,
      ).toISOString()
    : null;
}
