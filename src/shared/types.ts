import type { ApplicationPdfNames, DocumentKind } from "./documents.js";
import type {
  ApiModelCatalog,
  ApiProvider,
  ApiTask,
  ModelApiSettings,
  ModelRoute,
  ModelApiUsage,
  ReasoningEffort,
} from "./model-api.js";
import type { Opportunity } from "./opportunities.js";
import type { SearchSchedule, SearchScheduleChange } from "./search-schedule.js";
export type { Opportunity } from "./opportunities.js";

export const SETUP_STEP = {
  approach: 0,
  ai: 1,
  documents: 2,
  answers: 3,
  search: 4,
  sources: 5,
  browser: 6,
  inbox: 7,
} as const;
export const ONBOARDING_COMPLETE = SETUP_STEP.inbox + 1;
/* Jobs each lane works on at once: the default sits in the middle of the
   allowed range, 1 to twice the default. */
export const DEFAULT_CONCURRENCY = {
  concurrency: 20,
  tailoringConcurrency: 10,
  applyingConcurrency: 5,
} as const;
export const MAX_CONCURRENCY = {
  concurrency: 40,
  tailoringConcurrency: 20,
  applyingConcurrency: 10,
} as const;
export type ConcurrencyField = keyof typeof MAX_CONCURRENCY;
export const modelKeys = [
  "models",
  "tailoringModels",
  "applyingModels",
  "inboxModels",
  "cvModels",
] as const;
export const BROWSEROS_DOWNLOAD_URL = "https://browseros.com/download/";
export const PROVIDER_INSTALL_URLS = {
  codex: "https://learn.chatgpt.com/docs/codex/cli",
  claude: "https://code.claude.com/docs/en/quickstart",
} as const;

export type Provider = "codex" | "claude";
export type Language = "en" | "de";
export type Lane = "sorting" | "tailoring" | "applying";
/* Tailoring is switched off through the CV mode instead. */
export type SwitchableStage = "search" | "sorting" | "applying" | "inbox";
export type WorkMode = "on-site" | "hybrid" | "remote";
export type Verdict = "Strong match" | "Possible match" | "Filtered out";

export interface Place {
  name: string;
  kind: "municipality" | "region";
  state?: string;
  modes: WorkMode[];
}

export interface Preferences {
  occupations: string[];
  opportunities: Opportunity[];
  places: Place[];
  intervalMinutes: number;
}

export interface Link {
  label: string;
  url: string;
}

export interface Entry {
  id: string;
  title: string;
  subtitle: string;
  rightTitle?: string;
  rightSubtitle?: string;
  titleEmphasis?: "plain" | "bold" | "italic" | "bold-italic";
  subtitleEmphasis?: "plain" | "bold" | "italic" | "bold-italic";
  emphasis?: { line: number; text: string; bold: boolean; italic: boolean }[];
  listStyle?: "bullet" | "numbered";
  bullets: string[];
  /** Positions in the entry body that are paragraphs instead of list items. */
  paragraphIndexes?: number[];
  /** Links that belong to this entry, such as a project's repository. */
  links: Link[];
  locked: boolean;
  mandatory: boolean;
}

export interface Section {
  heading: string;
  kind: "experience" | "projects" | "other";
  divider?: "none" | "solid" | "dashed";
  entries: Entry[];
}

export interface Resume {
  language: Language;
  firstName: string;
  lastName: string;
  /** The professional title printed in the CV header. */
  headline?: string;
  email: string;
  phone: string;
  /** City and country. */
  location: string;
  /** The person's own profile links, such as LinkedIn or GitHub. */
  links: Link[];
  sections: Section[];
  layout: {
    marginMm: number;
    fontPt: number;
    fontFamily?: string;
    columns?: 1 | 2;
    headerAlignment?: "left" | "center" | "right";
    marginsMm?: { top: number; right: number; bottom: number; left: number };
    pageSizePt?: { width: number; height: number };
    textRuns?: {
      page: number;
      text: string;
      x: number;
      y: number;
      width: number;
      height: number;
      font: string;
    }[];
  };
}

export interface Profile {
  masters: Partial<Record<Language, Resume>>;
  /** The imported CV the details were read from. */
  source?: string;
  cvMode?: "original-pdf" | "latex";
  coverLetter?: boolean;
  cvLayout?: CvLayout;
  approved: Partial<Record<Language, boolean>>;
  originalLanguage: Language;
  updatedAt: string;
  library: Section[];
  corrections: string[];
  examples: string[];
  preferredLanguage: Language | "posting";
}

export interface CvLayout {
  id: string;
  source: string;
  uploadedSource?: string;
  pages: Record<Language, number>;
}

export interface Answers {
  availability: "immediate" | "relative" | "";
  relativeWeeks: number | null;
  annualSalary: number | null;
  hourlySalary: number | null;
  useAdvertisedAnnualPay?: boolean;
  useAdvertisedHourlyPay?: boolean;
  examples: "ask" | "use";
  extra: Record<string, string>;
}

export interface SourceConfig {
  id: string;
  label: string;
  paid: boolean;
  enabled: boolean;
  budget: number;
}

export interface Settings {
  step: number;
  setupStarted: boolean;
  provider: Provider;
  models: Record<Provider, string>;
  tailoringModels: Record<Provider, string>;
  applyingModels: Record<Provider, string>;
  inboxModels: Record<Provider, string>;
  cvModels: Record<Provider, string>;
  modelApi?: ModelApiSettings;
  jev?: { sorting: boolean; inbox: boolean };
  contextChars: number;
  concurrency: number;
  tailoringConcurrency: number;
  applyingConcurrency: number;
  sources: SourceConfig[];
  preferences: Preferences;
  searchSchedule?: SearchSchedule;
  profile: Profile;
  answers: Answers;
}

export type ApplyingMode = "as-is" | "tailored";

export interface SetupDrafts {
  provider?: Pick<Settings, "provider" | (typeof modelKeys)[number]> &
    Partial<
      Pick<
        Settings,
        "concurrency" | "tailoringConcurrency" | "applyingConcurrency"
      >
    >;
  cv?: {
    selectedId?: string | null;
    review?: "original" | "translation";
    edits?: Omit<Resume, "layout">;
  };
  answers?: {
    values: Answers;
    extras: { question: string; answer: string }[];
  };
  search?: { preferences: Preferences; pendingPlace?: string };
  applying?: {
    mode?: ApplyingMode;
    coverLetter?: boolean;
    /** Asked with tailoring; saved to the profile when the step is done. */
    cvLanguage?: Profile["preferredLanguage"];
  };
  // The starting AI route and optional Jev connection selected during setup.
  engine?: {
    screen?: "choose" | "connect" | "jev" | "routes";
    subscriptions?: Provider[];
    /** The main way Falcon pays for AI; it decides the default routes. */
    heavy?: "subscription" | "api" | "both";
    jev?: { sorting?: boolean; inbox?: boolean };
    /** Model and fallback for each task. */
    routes?: Partial<Record<ApiTask, ModelRoute>>;
  };
  sources?: SourceConfig[];
  gmailClientId?: string;
  ready?: boolean;
}

export type TestedSetupKey = "openai" | "anthropic" | "typesafe";
export type SetupSecretKind = "apify" | "gmail" | TestedSetupKey;

export interface PostingLocation {
  city: string;
  region: string;
  country: string;
}

export interface Posting {
  source: string;
  externalId: string;
  url: string;
  route: string | null;
  title: string;
  company: string;
  places: string[];
  mode: WorkMode | null;
  opportunity: Opportunity | null;
  opportunityTypes?: Opportunity[];
  hours: number | null;
  postedAt: string | null;
  sourceUpdatedAt?: string;
  sourceLocations?: PostingLocation[];
  description: string;
  sourceText: string;
  complete: boolean;
  validThrough: string | null;
}

export type FitBlocker = "seniority" | "german";

export interface FitAssessment {
  verdict: Verdict;
  reason: string;
  evidence: string[];
  method: "rules" | "subscription" | "jev" | "user";
  blockers?: { kind: FitBlocker; quote: string }[];
}

export interface Decision extends FitAssessment {
  assessment?: FitAssessment;
}

export interface Job extends Posting {
  id: number;
  firstSeen: string;
  decision: Decision | null;
  review: string | null;
}

export type JobText = Pick<Job, "description" | "sourceText">;
export type JobSummary = Omit<Job, keyof JobText> & { textVersion: number };

export interface Draft {
  editableCv?: "cv.tex";
  id: number;
  jobId: number;
  createdAt: string;
  profileUpdatedAt: string;
  language: Language;
  folder: string;
  files: string[];
  pages: number;
  status: "ready" | "needs-review";
  notes: string;
  approvedAt?: string;
}

export type ApplicationStatus =
  | "queued"
  | "needs-input"
  | "entry-point"
  | "uncertain"
  | "submitted"
  | "rejected"
  | "interview"
  | "offer";
export interface ApplicationQuestion {
  key: string;
  label: string;
}
export interface Application {
  jobId: number;
  route: string;
  draftId: number | null;
  originalCvId?: string;
  approvedCv?: { layoutId: string; language: Language };
  state: ApplicationStatus;
  details: string;
  reference: string | null;
  thread: string | null;
  submittedAt: string | null;
  remindedOn: string | null;
  snoozedUntil: string | null;
  dismissed: boolean;
  lastMailAt?: string;
  questions?: ApplicationQuestion[];
  preparedAnswers?: Record<string, string>;
  pdfNames?: ApplicationPdfNames;
  autoSubmit?: boolean;
}

export interface QueueItem {
  id: number;
  lane: Lane;
  jobId: number;
  state: "queued" | "running" | "waiting" | "done" | "failed";
  payload: {
    comments?: string;
    draftId?: number;
    runId?: number;
    tailoringTaskId?: number;
    reviewDraft?: true;
  };
  message: string;
  availableAt: string;
}

export type ActivityTaskGroupKey = {
  lane: Lane;
} & ({ runId: number } | { day: string });

export interface ActivityTaskGroup {
  key: ActivityTaskGroupKey;
  timestamp: string;
  retry: boolean;
  total: number;
  finished: number;
  failed: number;
}

export const activityTaskPageSize = 50;

export interface Usage {
  input: number | null;
  cached: number | null;
  // Tokens saved to the provider's prompt cache, billed at its cache write price.
  written?: number | null;
  output: number | null;
}

export interface SessionResult {
  id: string | null;
  model: string | null;
  usage: Usage;
  output: string;
}

export interface SessionLog {
  task: string;
  provider: Provider | ApiProvider;
  jobId: number | null;
  model: string | null;
  attempt: number;
  sessionId: string | null;
  usage: Usage;
  outcome: string;
  verdict?: Verdict;
  at: string;
}

export interface Detection {
  installed: boolean;
  signIn: "subscription" | "other" | "unknown" | "signed-out";
  detail: string;
  models?: { id: string; label: string; efforts?: ReasoningEffort[] }[];
}

export type BrowserStatus = "ready" | "installed" | "not-detected";

export interface QuotaWindow {
  label: string;
  usedPercent: number;
  resetsAt: string | null;
}

export interface ApifyUsage {
  usedUsd: number;
  limitUsd: number | null;
  cycleEndsAt: string | null;
}

export interface ClaudeUsage {
  windows: QuotaWindow[];
  credits?: { used: number; limit: number | null; currency: string };
}

export interface SourceResult {
  source: string;
  state:
    | "pending"
    | "running"
    | "complete"
    | "catching-up"
    | "partial"
    | "capped"
    | "budget"
    | "failed";
  count: number;
  pages: number;
  message: string;
}

export interface SourceCheck {
  afterRun: number;
  state: "checking" | "ready" | "failed";
  error?: string;
}

export interface SearchRun {
  id: number;
  started: string;
  finished: string | null;
  criteria: Preferences;
  results: SourceResult[];
  retry?: true;
}

export interface DocumentRecord {
  cvInput?: "latex" | "translation";
  id: string;
  filename: string;
  kind: DocumentKind;
  imported: string;
  /** Identifies the setup row shared by successive uploads of an attachment. */
  attachmentSlot?: string;
}

export interface AttachmentChoice {
  id: string;
  kind: DocumentKind;
}

export interface AttachmentChanges {
  rows: AttachmentChoice[];
  removed: string[];
}

export interface StagedAttachment {
  id: string;
  filename: string;
}

export interface Connection {
  id: string;
  kind: "gmail" | "apify" | "typesafe" | "site" | ApiProvider;
  label: string;
  identity?: string;
  gmailReconnectReason?: string;
}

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

export type Command =
  | { type: "settings"; patch: Partial<Settings> }
  | { type: "setup-draft"; patch: Partial<SetupDrafts> }
  | { type: "setup-secret"; kind: SetupSecretKind; value: string }
  | { type: "detect" }
  | { type: "provider-install"; provider: Provider }
  | { type: "detect-browser" }
  | { type: "finish-browser-setup"; skip: boolean }
  | { type: "browser-download" }
  | { type: "search" }
  | { type: "retry-source"; id: string }
  | {
      type: "source-config";
      id: string;
      patch: Partial<Pick<SourceConfig, "enabled" | "budget">>;
    }
  | { type: "pause"; lane: Lane; paused: boolean }
  | { type: "pause-all"; paused: boolean }
  | { type: "pause-stage"; stage: "search" | "inbox"; paused: boolean }
  | { type: "stage-off"; stage: SwitchableStage; off: boolean }
  | { type: "search-schedule"; change: SearchScheduleChange }
  | { type: "tailoring-mode"; enabled: boolean }
  | { type: "mark-jobs-seen"; through: number }
  | { type: "weekly-application-goal"; goal: number }
  | { type: "launch-at-login"; enabled: boolean }
  | { type: "decision"; id: number; verdict: Verdict | "Fits" }
  | { type: "import"; kind: DocumentRecord["kind"] }
  | { type: "stage-attachment"; id: string }
  | { type: "open-staged-attachment"; id: string }
  | { type: "open-cv-layout"; language: Language }
  | { type: "edit-attachments"; changes: AttachmentChanges }
  | { type: "finish-documents"; changes: AttachmentChanges }
  | { type: "extract"; id?: string; language?: Language }
  | { type: "translate" }
  | { type: "upload-cv-latex" }
  | { type: "rebuild-cv-layout" }
  | { type: "accept-cv-layout"; layoutId: string }
  | { type: "save-master"; resume: Resume; approved: boolean }
  | { type: "tailor"; id: number; comments: string }
  | { type: "approve-draft"; id: number }
  | { type: "apply"; id: number; draftId?: number; reviewed?: true }
  | { type: "apply-after-review"; id: number }
  | { type: "apply-original"; id: number }
  | { type: "apply-approved-cv"; id: number }
  | {
      type: "application-outcome";
      id: number;
      outcome: "interview" | "offer" | "rejected";
    }
  | {
      type: "record-application";
      id: number;
      submittedAt: string;
      reference: string;
      actualAnswers?: string;
    }
  | { type: "application-answers"; id: number; answers: Record<string, string> }
  | { type: "resume-application"; id: number }
  | { type: "application-uncertain"; id: number }
  | { type: "application-receipt"; id: number }
  | { type: "open-posting"; id: number }
  | { type: "open-entry"; id: number; browser?: "neo" | "system" }
  | { type: "folder"; id: number }
  | {
      type: "open-file";
      group: "originals" | "draft";
      id: string | number;
      file?: string;
    }
  | {
      type: "connection";
      kind: Connection["kind"];
      label: string;
      identity?: string;
      secret: string;
    }
  | { type: "test-apify-token"; secret: string }
  | { type: "test-key"; kind: TestedSetupKey; secret: string }
  | { type: "gmail-connect"; clientId: string; clientSecret: string }
  | { type: "save-model-api-key"; provider: ApiProvider; key: string }
  | { type: "check-model-api-key"; provider: ApiProvider }
  | {
      type: "save-portal-login";
      label: string;
      identity: string;
      secret: string;
    }
  | { type: "gmail-reconnect"; id: string }
  | {
      type: "open-gmail-setup";
      page:
        "personal" | "project" | "api" | "branding" | "audience" | "clients";
      clientId?: string;
    }
  | { type: "disconnect"; id: string }
  | { type: "reminder"; id: number; action: "dismiss" | "snooze" | "resolve" }
  | { type: "retry"; id: number };

export type CvProgress =
  | "importing"
  | "reading"
  | "analyzing"
  | "saving"
  | "preparing-compiler"
  | "compiling"
  | "translating"
  | "rendering-previews";

export interface DesktopApi {
  snapshot(): Promise<Snapshot>;
  snapshotUpdate(jobsVersion: number, revision: number): Promise<LiveUpdate>;
  onSnapshotChanged(listener: (revision: number) => void): () => void;
  jobText(id: number): Promise<JobText>;
  activityTaskGroups(): Promise<ActivityTaskGroup[]>;
  activityTasks(
    group: ActivityTaskGroupKey,
    page: number,
  ): Promise<QueueItem[]>;
  run(command: Command): Promise<void | boolean>;
  setupSecret(
    kind: SetupSecretKind,
  ): Promise<{ value: string; verified: boolean }>;
  refreshApiModelCatalog(): Promise<ApiModelCatalog>;
  /** A saved Apify token or Jev key, read only when the person asks to see it. */
  connectionSecret(id: string): Promise<string>;
  /** Falcon's own window buttons. Resolves to whether the window is maximized. */
  windowControl(
    action: "minimize" | "maximize" | "close" | "state",
  ): Promise<boolean>;
  onWindowState(listener: (maximized: boolean) => void): () => void;
  onCvProgress(listener: (stage: CvProgress) => void): () => void;
  dropCv(file: File): Promise<void>;
  preview(id: number, file: string): Promise<Uint8Array>;
  setupCvPdf(layoutId: string, language: Language): Promise<Uint8Array>;
  profileCvPdf(id: string, language: Language): Promise<Uint8Array>;
}
