import type { FitBlocker, RoleRelevance } from "../../shared/types";

export type Verdict = "strong" | "possible" | "filtered" | "pending";
export function isPrimaryMatch(job: Pick<DashboardJob, "verdict" | "relevance" | "expired" | "closed" | "agedOut" | "outsidePreferences">) {
  return !job.expired && !job.closed && !job.agedOut && !job.outsidePreferences &&
    (job.verdict === "strong" || job.verdict === "possible") &&
    job.relevance !== "adjacent" && job.relevance !== "uncertain" && job.relevance !== "outside";
}

export type Stage =
  | "none"
  | "to-apply"
  | "applying"
  | "applied"
  | "interview"
  | "rejected"
  | "offer";

export interface DashboardJob {
  id: number;
  title: string;
  company: string;
  city: string;
  place: number;
  mode: string | null;
  kind: string;
  kinds: string[];
  source: string;
  sourceIds: string[];
  hoursAgo: number;
  postedHoursAgo: number;
  isNew: boolean;
  expired?: boolean;
  closed?: boolean;
  agedOut?: boolean;
  outsidePreferences?: boolean;
  verdict: Verdict;
  relevance?: RoleRelevance;
  sorting: boolean;
  blockers?: FitBlocker[];
  reason: string;
  draft: "none" | "tailoring" | "ready" | "approved";
  stage: Stage;
  stageNote?: string;
}

export type AttentionKind =
  "draft" | "captcha" | "reply" | "reconnect" | "source";

export interface Attention {
  id: string;
  kind: AttentionKind;
  title: string;
  detail: string;
  action: string;
  jobId?: number;
  problem?: boolean;
}

export interface Source {
  id: string;
  name: string;
  kind: string;
  paid: boolean;
  state: "ok" | "failed" | "off" | "running" | "waiting" | "limited";
  found: number;
  fresh: number;
  lastRun: string | null;
  lastRunWasRetry: boolean;
  retrying: boolean;
  retryable: boolean;
  retryFailed: boolean;
  retrySucceeded: boolean;
  note: string;
  error?: string;
  budget: number;
  chargeLimitCents?: number;
  dailyChargeLimitCents?: number | null;
  monthlyChargeLimitCents?: number | null;
  actorId?: string;
}

export interface ActivityItem {
  at: string;
  timestamp: string;
  day: string;
  lane: "Search" | "Sorting" | "Tailoring" | "Applying" | "Inbox" | "General";
  text: string;
  status?: "Sorted";
  error?: boolean;
  jobId?: number;
}

export const stages: { id: Exclude<Stage, "none">; label: string }[] = [
  { id: "to-apply", label: "To apply" },
  { id: "applying", label: "In progress" },
  { id: "applied", label: "Applied" },
  { id: "interview", label: "Interview" },
  { id: "offer", label: "Offer" },
  { id: "rejected", label: "Rejected" },
];

export const verdictLabel: Record<Verdict, string> = {
  strong: "Strong match",
  possible: "Possible match",
  pending: "Awaiting verdict",
  filtered: "Filtered out",
};

export const blockerLabels = {
  seniority: "Too senior",
  german: "German required",
} satisfies Record<FitBlocker, string>;

export function ago(hours: number) {
  if (hours < 1) return "Just now";
  if (hours < 24) return `${Math.floor(hours)} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}
