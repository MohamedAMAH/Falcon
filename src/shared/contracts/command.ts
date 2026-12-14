import type {
  Provider,
  Language,
  Lane,
  SwitchableStage,
  Verdict,
  Resume,
  SourceConfig,
  Settings,
  SetupDrafts,
  TestedSetupKey,
  SetupSecretKind,
  DocumentRecord,
  AttachmentChanges,
  ActivityTaskGroupKey,
  Connection,
} from "../types.js";
import type { ApiProvider } from "../model-api.js";
import type { SearchScheduleChange } from "../search-schedule.js";

export type Command =
  | { type: "settings"; patch: Partial<Settings> }
  | { type: "setup-draft"; patch: Partial<SetupDrafts> }
  | { type: "setup-secret"; kind: SetupSecretKind; value: string }
  | { type: "detect" }
  | { type: "provider-install"; provider: Provider }
  | { type: "detect-browser" }
  | { type: "finish-browser-setup"; skip: boolean }
  | { type: "browser-download" }
  | { type: "search"; deep?: true; sourceId?: string }
  | { type: "retry-source"; id: string }
  | {
      type: "source-config";
      id: string;
      patch: Partial<Pick<SourceConfig, "enabled" | "budget" | "chargeLimitCents" | "dailyChargeLimitCents" | "monthlyChargeLimitCents" | "actorId">>;
    }
  | { type: "pause"; lane: Lane; paused: boolean }
  | { type: "retry-sorting-group"; group: ActivityTaskGroupKey }
  | { type: "queue-unsorted" }
  | { type: "backup-workspace" }
  | { type: "career-source"; url: string }
  | { type: "pause-all"; paused: boolean }
  | { type: "pause-stage"; stage: "search" | "inbox"; paused: boolean }
  | { type: "stage-off"; stage: SwitchableStage; off: boolean }
  | { type: "search-schedule"; change: SearchScheduleChange }
  | { type: "tailoring-mode"; enabled: boolean }
  | { type: "mark-jobs-seen"; through: number }
  | { type: "weekly-application-goal"; goal: number }
  | { type: "launch-at-login"; enabled: boolean }
  | { type: "decision"; id: number; verdict: Verdict | "Fits" }
  | { type: "job-feedback"; id: number; reason: string }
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
  | { type: "verify-posting"; id: number }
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
