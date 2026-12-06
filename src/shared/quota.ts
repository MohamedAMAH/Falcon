export function quotaPeriod(minutes: number | null, slot: string) {
  if (minutes === 10080) return "Weekly limit";
  if (minutes === 1440) return "Daily limit";
  if (!minutes || minutes < 0)
    return slot === "secondary" ? "Secondary limit" : "Primary limit";
  if (minutes % 1440 === 0) return `${minutes / 1440}-day limit`;
  if (minutes % 60 === 0) return `${minutes / 60}-hour limit`;
  return `${minutes}-minute limit`;
}

export function quotaLabel(scope: string, period: string) {
  return !scope || scope.toLowerCase() === "codex"
    ? period
    : `${scope} · ${period}`;
}

export function displayQuotaLabel(label: string) {
  const legacy = /^(.+) · (\d+|primary|secondary) minutes$/.exec(label);
  return legacy
    ? quotaLabel(legacy[1], quotaPeriod(Number(legacy[2]) || null, legacy[2]))
    : label;
}
