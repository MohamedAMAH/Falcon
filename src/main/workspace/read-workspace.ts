import type {
  SearchRun,
  Settings,
  Snapshot,
  SnapshotUpdate,
  SourceCheck,
} from "../../shared/types.js";
import { readWeeklyApplicationGoal } from "../features/settings/weekly-goal.js";
import type { Store } from "../storage/store.js";

export function readWorkspace(
  store: Store,
  workflow: {
    stagesOff: () => Snapshot["stagesOff"];
    providerPause: () => Snapshot["providerPause"];
    sourceChecks: () => Record<string, SourceCheck>;
    checkingSources: ReadonlyMap<string, SourceCheck>;
    nextSearchAt: (
      latest: SearchRun | undefined,
      settings: Settings,
    ) => string | null;
  },
  reminders: number[],
  jobsVersion?: number,
): SnapshotUpdate {
  const searches = store.searches();
  const settings = store.settings();
  return {
    revision: store.revision,
    jobsVersion: store.jobsVersion,
    settings,
    ...store.liveChanges(jobsVersion),
    drafts: store.drafts(),
    applications: store.applications(),
    paused: store.paused(),
    searchPaused: store.get("searchPaused", false),
    inboxPaused: store.get("inboxPaused", false),
    stagesOff: workflow.stagesOff(),
    providerPause: workflow.providerPause(),
    documents: store.documents(),
    connections: store.connections(),
    providers: store.get("providers", {}),
    browser: store.get<Snapshot["browser"]>("browser", null),
    quota: store.get("quota", null),
    activity: store.activity(),
    sessions: store.sessions(250),
    searches,
    sourceChecks: {
      ...workflow.sourceChecks(),
      ...Object.fromEntries(workflow.checkingSources),
    },
    reminders,
    jobsSeenThrough: store.get("jobs-seen-through", 0),
    jobsSeenByType: store.get("jobs-seen-by-type", {}),
    weeklyApplicationGoal: readWeeklyApplicationGoal(store),
    nextSearchAt: workflow.nextSearchAt(searches[0], settings),
  };
}
