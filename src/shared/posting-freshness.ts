import type { Posting } from "./types.js";

export const dayMs = 86_400_000;

export function discoveryCutoff(start: number, previous?: string) {
  const last = Date.parse(previous ?? "");
  const incremental = Number.isFinite(last) && last <= start;
  return Math.max(
    start - 30 * dayMs,
    incremental ? last - dayMs : start - 14 * dayMs,
  );
}

export function pastDeadline(
  posting: Pick<Posting, "validThrough">,
  at = Date.now(),
) {
  if (!posting.validThrough) return false;
  return Date.parse(posting.validThrough) <= at;
}

export function publishedBefore(
  posting: Pick<Posting, "postedAt">,
  cutoff: number,
) {
  return Date.parse(posting.postedAt ?? "") < cutoff;
}
