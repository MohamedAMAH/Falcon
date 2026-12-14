import type {
  Provider,
  Lane,
  SwitchableStage,
  Settings,
  SetupDrafts,
  JobSummary,
  Draft,
  Application,
  QueueItem,
  SessionLog,
  Detection,
  BrowserStatus,
  QuotaWindow,
  ApifyUsage,
  ClaudeUsage,
  SourceCheck,
  SearchRun,
  DocumentRecord,
  AttachmentChanges,
  StagedAttachment,
  Connection,
} from "../types.js";
import type {
  ApiModelCatalog,
  ApiProvider,
  ModelApiUsage,
} from "../model-api.js";
import type { Opportunity } from "../opportunities.js";

export interface Snapshot {
  revision: number;
  jobsVersion: number;
  settings: Settings;
  setupDrafts?: SetupDrafts;
  jobs: JobSummary[];
  drafts: Draft[];
  applications: Application[];
  queues: QueueItem[];
  paused: Record<Lane, boolean>;
  /** Scheduled searches and the hourly inbox check pause on their own. */
  searchPaused?: boolean;
  inboxPaused?: boolean;
  /** Steps taken out of the pipeline; Resume all leaves them off. */
  stagesOff?: Partial<Record<SwitchableStage, boolean>>;
  inboxChecking?: boolean;
  nextInboxAt?: string | null;
  providerPause: string | null;
  documents: DocumentRecord[];
  stagedAttachments?: StagedAttachment[];
  attachmentChanges?: AttachmentChanges;
  connections: Connection[];
  providers: Partial<Record<Provider, Detection>>;
  browser: BrowserStatus | null;
  quota: QuotaWindow[] | null;
  claudeUsage?: ClaudeUsage | null;
  apifyUsage?: ApifyUsage | null;
  modelApiUsage?: Partial<Record<ApiProvider, ModelApiUsage>>;
  modelApiCatalog?: ApiModelCatalog;
  jevInputTokens?: number;
  activity: { message: string; at: string; error: boolean }[];
  sessions: SessionLog[];
  searches: SearchRun[];
  sourceChecks?: Record<string, SourceCheck>;
  reminders: number[];
  jobsSeenThrough?: number;
  jobsSeenByType?: Partial<Record<Opportunity, number>>;
  jobSources?: Record<number, string[]>;
  weeklyApplicationGoal?: number;
  nextSearchAt?: string | null;
  launchAtLogin?: boolean;
}

export type SnapshotUpdate = Omit<Snapshot, "jobs" | "queues"> & {
  jobs?: JobSummary[];
  queues?: QueueItem[];
  changedJobs?: JobSummary[];
  changedTasks?: QueueItem[];
  oldestRecentTask?: number;
};
export type LiveUpdate = Partial<SnapshotUpdate> &
  Pick<Snapshot, "revision" | "jobsVersion">;
