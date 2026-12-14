import type {
  Language,
  SetupSecretKind,
  JobText,
  QueueItem,
  ActivityTaskGroupKey,
  ActivityTaskGroup,
} from "../types.js";
import type { ApiModelCatalog } from "../model-api.js";
import type { Snapshot, LiveUpdate } from "./snapshot.js";
import type { Command } from "./command.js";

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
