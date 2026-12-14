import type { ApifyUsage, ClaudeUsage } from "../../shared/types.js";
import { apiProviders } from "../../shared/model-api.js";
import { dueReminders } from "../features/applications/applications.js";
import type { AttachmentDrafts } from "../features/documents/attachment-drafts.js";
import type { ModelApi } from "../integrations/models/model-api.js";
import type { Engine } from "../workflow/engine.js";
import type { Store } from "../storage/store.js";

export function createSnapshotReader({
  store,
  engine,
  modelApi,
  attachmentDrafts,
  usageMonth,
  readInbox,
  readLaunchAtLogin,
}: {
  store: Store;
  engine: Engine;
  modelApi: ModelApi;
  attachmentDrafts: AttachmentDrafts;
  usageMonth: () => string;
  readInbox: () => { inboxChecking: boolean; nextInboxAt: string | null };
  readLaunchAtLogin: () => { launchAtLogin?: boolean };
}) {
  let lastSnapshotRevision: number | undefined;
  const metadata = new Map<string, string | undefined>();
  const rowFields = new Set([
    "jobs",
    "queues",
    "jobSources",
    "changedJobs",
    "changedTasks",
    "oldestRecentTask",
    "revision",
    "jobsVersion",
  ]);
  return (jobsVersion?: number, revision?: number) => {
    const snapshot = engine.snapshot([], jobsVersion);
    const apifyUsage = store.get<ApifyUsage | null>("apify-usage", null);
    const jevUsage = store.get<{ month: string; tokens: number } | null>(
      "jev-usage",
      null,
    );
    const snapshotFields = {
      ...snapshot,
      apifyUsage:
        apifyUsage?.cycleEndsAt &&
        Date.parse(apifyUsage.cycleEndsAt) < Date.now()
          ? null
          : apifyUsage,
      jevInputTokens: jevUsage?.month === usageMonth() ? jevUsage.tokens : 0,
      modelApiUsage: Object.fromEntries(
        apiProviders.map((provider) => [provider, modelApi.usage(provider)]),
      ),
      modelApiCatalog: modelApi.catalog(),
      claudeUsage: store.get<ClaudeUsage | null>("claude-usage", null),
      reminders: dueReminders(snapshot.applications).map((item) => item.jobId),
      ...attachmentDrafts.snapshot(),
      setupDrafts: store.setupDrafts(),
      ...readInbox(),
      ...readLaunchAtLogin(),
    };
    const incremental =
      revision !== undefined && revision === lastSnapshotRevision;
    lastSnapshotRevision = snapshot.revision;
    return Object.fromEntries(
      Object.entries(snapshotFields).filter(([key, value]) => {
        if (rowFields.has(key)) return true;
        const encoded = JSON.stringify(value);
        const changed = encoded !== metadata.get(key);
        metadata.set(key, encoded);
        return !incremental || changed;
      }),
    );
  };
}
