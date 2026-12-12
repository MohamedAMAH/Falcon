import { ONBOARDING_COMPLETE } from "../shared/types.js";
import type {
  Lane,
  QueueItem,
  SearchRun,
  Settings,
  Snapshot,
  SnapshotUpdate,
  SourceCheck,
  SwitchableStage,
} from "../shared/types.js";
import { lanes, now, type Store } from "./store.js";
import {
  ModelFailure,
  subscriptionPausedUntil,
  subscriptionRoutePause,
  type SessionRunner,
} from "./subscription.js";
import { ModelApiUnavailable, type ModelApi } from "./model-api.js";
import { sortJob } from "./decisions.js";
import type { Jev } from "./jev.js";
import { checkSource, collectSource, type Transport } from "./sources.js";
import type { XingSearchPosition } from "./xing.js";
import { isEmployer } from "../shared/employers.js";
import {
  customIntervalMinutes,
  searchSchedule,
  SEARCH_INTERVAL_PRESETS,
  type SearchScheduleChange,
} from "../shared/search-schedule.js";

type Handler = (item: QueueItem) => Promise<void | { wait: string }>;

export class Engine {
  private readonly running = new Map<Lane, number>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private searchRunning = false;
  private searchController?: AbortController;
  private readonly checkingSources = new Map<string, SourceCheck>();
  private readonly modelRetry = new Map<Lane, number>();
  constructor(
    readonly store: Store,
    private readonly handlers: Pick<
      Record<Lane, Handler>,
      "tailoring" | "applying"
    >,
    private readonly options: {
      credential: () => string | null;
      paid: boolean;
      transport?: Transport;
      runner?: SessionRunner;
      jev?: () => Jev | undefined;
      modelApi?: ModelApi;
    },
  ) {}

  start() {
    if (this.timer) return;
    this.store.recover();
    const interrupted = this.store.searches()[0];
    if (
      interrupted &&
      !interrupted.finished &&
      (interrupted.retry || this.automaticSearchHeld(this.store.settings()))
    ) {
      interrupted.finished = now();
      for (const result of interrupted.results) {
        if (result.state !== "pending" && result.state !== "running") continue;
        result.state = "partial";
        result.message = "Interrupted by restart.";
      }
      this.store.updateSearch(interrupted);
    }
    this.timer = setInterval(() => {
      this.tick();
      const settings = this.store.settings();
      if (settings.step < ONBOARDING_COMPLETE || this.searchRunning || this.automaticSearchHeld(settings))
        return;
      const previous = this.store.searches()[0];
      const next = this.nextSearchAt(previous, settings);
      if (
        (previous && !previous.finished) ||
        (next && Date.now() >= Date.parse(next))
      ) {
        void this.search().catch(() =>
          this.store.event(
            "The scheduled search failed. See Sources for details.",
            true,
          ),
        );
      }
    }, 1000);
    this.tick();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.searchController?.abort();
  }

  pause(lane: Lane, paused: boolean) {
    this.store.set("paused", { ...this.store.paused(), [lane]: paused });
    this.store.event(
      `${lane[0].toUpperCase() + lane.slice(1)} ${paused ? "paused" : "resumed"}.`,
    );
    this.tick();
  }

  pauseAll(paused: boolean) {
    this.store.atomic(() => {
      this.store.set("paused", {
        sorting: paused,
        tailoring: paused,
        applying: paused,
      });
      this.store.set("searchPaused", paused);
      this.store.set("inboxPaused", paused);
      this.store.event(
        paused ? "Background work paused." : "Background work resumed.",
      );
    });
    if (paused) this.searchController?.abort();
    this.tick();
  }

  stagesOff(): Partial<Record<SwitchableStage, boolean>> {
    return {
      applying: true,
      ...this.store.get<Partial<Record<SwitchableStage, boolean>>>(
        "stages-off",
        {},
      ),
    };
  }

  private searchHeld() {
    return this.store.get("searchPaused", false) || !!this.stagesOff().search;
  }

  private automaticSearchHeld(settings: Settings) {
    const schedule = searchSchedule(settings);
    return this.searchHeld() || schedule.mode === "manual" ||
      (schedule.mode === "custom" && !schedule.custom);
  }

  setSearchSchedule(change: SearchScheduleChange) {
    const settings = this.store.settings();
    const current = searchSchedule(settings);
    let intervalMinutes = settings.preferences.intervalMinutes;
    let custom = current.custom;
    if (change.mode === "preset") {
      if (!SEARCH_INTERVAL_PRESETS.includes(change.minutes))
        throw new Error("Choose a search interval from the slider.");
      intervalMinutes = change.minutes;
    } else if (change.mode === "custom") {
      if (change.custom !== undefined) {
        const { count, unit } = change.custom;
        if (
          (unit !== "hours" && unit !== "days") ||
          !Number.isInteger(count) || count < 1 || count > (unit === "days" ? 30 : 72)
        )
          throw new Error("Choose 1 to 72 hours or 1 to 30 days.");
        custom = { count, unit };
      }
      if (custom) intervalMinutes = customIntervalMinutes(custom);
    } else if (change.mode !== "manual") {
      throw new Error("Choose a search schedule.");
    }

    this.store.set("settings", {
      ...settings,
      preferences: { ...settings.preferences, intervalMinutes },
      searchSchedule: {
        mode: change.mode,
        custom,
        startFrom: change.mode === "manual" ? undefined :
          current.mode === "manual" ? now() : current.startFrom,
      },
    });
  }

  /* Off takes a step out of the pipeline. Unlike a pause, Resume all does
     not bring it back. */
  setStageOff(stage: SwitchableStage, off: boolean) {
    const previous = this.stagesOff();
    const name = {
      search: "Search",
      sorting: "Sorting",
      applying: "Applying",
      inbox: "Inbox check",
    }[stage];
    this.store.atomic(() => {
      this.store.set("stages-off", { ...previous, [stage]: off });
      if (stage === "sorting" && !off && previous.sorting)
        this.store.enqueueUnsortedPostings();
      this.store.event(`${name} switched ${off ? "off" : "on"}.`);
    });
    if (stage === "search" && off) this.searchController?.abort();
    this.tick();
  }

  /* Search and the inbox check are scheduled, not queued, so they pause
     separately from the sorting, tailoring and applying lanes. */
  pauseStage(stage: "search" | "inbox", paused: boolean) {
    this.store.set(stage === "search" ? "searchPaused" : "inboxPaused", paused);
    this.store.event(
      `${stage === "search" ? "Search" : "Inbox check"} ${paused ? "paused" : "resumed"}.`,
    );
    if (stage === "search" && paused) this.searchController?.abort();
    this.tick();
  }

  private nextSearchAt(latest: SearchRun | undefined, settings: Settings) {
    if (this.searchRunning || (latest && !latest.finished) || this.automaticSearchHeld(settings))
      return null;
    const { sources, preferences } = settings;
    if (!sources.some((source) => source.enabled)) return null;
    const last = latest?.retry ? this.store.lastFullSearch() : latest;
    const schedule = searchSchedule(settings);
    const start = [last?.finished, schedule.startFrom]
      .filter((time): time is string => Boolean(time))
      .sort()
      .at(-1);
    return start
      ? new Date(Date.parse(start) + preferences.intervalMinutes * 60_000).toISOString()
      : null;
  }

  providerPause() {
    return subscriptionPausedUntil(this.store, this.store.settings().provider);
  }

  resumeModelApiWork() {
    this.modelRetry.clear();
    this.store.run(
      "UPDATE tasks SET available_at=? WHERE state='waiting'",
      now(),
    );
    this.tick();
  }

  async retrySource(id: string) {
    const { sources, preferences } = this.store.settings();
    const source = sources.find((item) => item.id === id);
    if (!source) throw new Error("This source could not be found.");
    if (this.checkingSources.has(id)) return;
    if (this.searchRunning || this.store.isCollecting())
      throw new Error("Wait for the current search to finish before checking a source.");

    const afterRun = this.store.searches()[0]?.id ?? 0;
    this.checkingSources.set(id, { afterRun, state: "checking" });
    this.store.notifySnapshotChanged();
    let result: SourceCheck = { afterRun, state: "ready" };
    try {
      await checkSource(
        source,
        preferences,
        this.options.transport,
        source.paid ? this.options.credential() : null,
      );
    } catch (error) {
      const message =
        error instanceof Error && error.name === "TimeoutError"
          ? "The source check timed out."
          : error instanceof Error &&
              /^(?:Source returned HTTP \d{3}\.$|The source (?:returned an unexpected page format\.|has no |did not return a listings feed)|Connect Apify |Set a positive results-per-run limit )/.test(error.message)
            ? error.message
            : "Falcon could not reach or read the source.";
      result = { afterRun, state: "failed", error: message };
    }

    this.checkingSources.delete(id);
    this.store.atomic(() => {
      this.store.set("source-checks", { ...this.sourceChecks(), [id]: result });
      this.store.event(
        result.error
          ? `Source check failed for ${source.label}. ${result.error}`
          : `Source check passed for ${source.label}.`,
        result.state === "failed",
      );
    });
  }

  private sourceChecks() {
    return this.store.get<Record<string, SourceCheck>>("source-checks", {});
  }

  async search() {
    if (this.searchRunning) return;
    if (this.stagesOff().search)
      throw new Error("Turn search on to start one.");
    if (this.store.get("searchPaused", false))
      throw new Error("Resume search to start one.");
    const settings = this.store.settings();
    const sources = settings.sources.filter((source) => source.enabled);
    const last = this.store.searches()[0];
    if ((!last || last.finished) && !sources.length)
      throw new Error("Enable at least one source first.");
    this.searchRunning = true;
    const controller = new AbortController();
    this.searchController = controller;
    try {
      if (!last || last.finished)
        this.store.startSearch(
          settings.preferences,
          sources.map((source) => ({
            source: source.id,
            state: "pending",
            count: 0,
            pages: 0,
            message: "",
          })),
        );
      const current = this.store.searches()[0];
      if (!current) throw new Error("The search could not be created.");
      this.store.event("Search started.");
      const collections = await Promise.allSettled(
        current.results.map(async (result) => {
          if (!["pending", "running"].includes(result.state)) return;
          const source = sources.find(
            (source) => source.id === result.source,
          );
          if (!source) {
            result.state = "partial";
            result.message = "Source switched off.";
            this.store.updateSearch(current);
            return;
          }
          const xingCriteria =
            source.id === "xing"
              ? JSON.stringify([
                  current.criteria.occupations,
                  current.criteria.places,
                ])
              : null;
          await collectSource(
            source,
            current.criteria,
            (posting) => {
              this.store.atomic(() => {
                const { jobId, added, completed } = this.store.ingest(posting);
                const job = this.store.job(jobId);
                if (
                  !job.decision &&
                  (completed ||
                    (job.complete && !job.review) ||
                    (added && !isEmployer(source.id))) &&
                  !this.stagesOff().sorting
                )
                  this.store.enqueue("sorting", jobId, { runId: current.id });
              });
            },
            (progress) => {
              Object.assign(result, progress);
              this.store.updateSearch(current);
            },
            {
              signal: controller.signal,
              apify: source.paid ? this.options.credential() : null,
              allowPaid: this.options.paid,
              fetch: this.options.transport,
              ...((source.id === "arbeitnow" ||
                source.id === "ba" ||
                isEmployer(source.id)) && {
                searchStartedAt: current.started,
                previousSuccessfulSearchAt:
                  this.store.lastSuccessfulSourceSearch(
                    source.id,
                    source.id === "ba" ? current.criteria : undefined,
                  ),
              }),
              ...((source.id === "ba" ||
                source.id === "xing" ||
                isEmployer(source.id)) && {
                previousPosting: (id) =>
                  this.store.sourcePosting(source.id, id),
              }),
              ...(source.id === "stellenwerk" && {
                stellenwerkProgress: {
                  read: (key) =>
                    this.store.get(`stellenwerk-crawl/${key}`, null),
                  write: (key, checkpoint) =>
                    this.store.set(`stellenwerk-crawl/${key}`, checkpoint),
                },
              }),
              ...(xingCriteria && {
                xingProgress: {
                  read: () => {
                    const saved = this.store.get<{
                      criteria: string;
                      position: XingSearchPosition;
                    } | null>("xing-search-progress", null);
                    return saved?.criteria === xingCriteria
                      ? saved.position
                      : undefined;
                  },
                  write: (position) =>
                    this.store.set("xing-search-progress", {
                      criteria: xingCriteria,
                      position,
                    }),
                },
              }),
            },
          );
        }),
      );
      const failed = collections.find(
        (collection) => collection.status === "rejected",
      );
      if (failed) throw failed.reason;
      current.finished = now();
      this.store.updateSearch(current);
      const count = current.results.reduce(
        (sum, source) => sum + source.count,
        0,
      );
      const stopped = current.results.some(
        ({ message }) => message === "Stopped by request.",
      );
      this.store.event(
        stopped
          ? "The search was stopped. Collected postings were saved."
          : `The search finished. Falcon collected ${count} ${count === 1 ? "result" : "results"}.`,
      );
    } finally {
      this.searchRunning = false;
      this.searchController = undefined;
      this.tick();
    }
  }

  tick() {
    const settings = this.store.settings();
    const off = this.stagesOff();
    const paused = this.store.paused();
    const capacity: Record<Lane, number> = {
      sorting: settings.concurrency,
      tailoring: settings.tailoringConcurrency,
      applying: settings.applyingConcurrency,
    };
    for (const lane of lanes) {
      if (
        paused[lane] ||
        (lane === "tailoring" && settings.profile.cvMode === "original-pdf") ||
        (lane !== "tailoring" && off[lane]) ||
        (this.modelRetry.get(lane) ?? 0) > Date.now() ||
        (lane !== "applying" &&
          subscriptionRoutePause(this.store, settings, lane))
      )
        continue;
      while ((this.running.get(lane) ?? 0) < capacity[lane]) {
        const task = this.store.claim(lane);
        if (!task) break;
        this.running.set(lane, (this.running.get(lane) ?? 0) + 1);
        void this.perform(task);
      }
    }
  }

  private async perform(task: QueueItem) {
    try {
      const settings = this.store.settings();
      const recorded = task.payload.runId
        ? this.store.search(task.payload.runId)
        : null;
      const result =
        task.lane === "sorting"
          ? await sortJob(
              this.store,
              task.jobId,
              settings,
              recorded?.criteria ?? settings.preferences,
              this.options.runner,
              settings.jev?.sorting ? this.options.jev?.() : undefined,
              this.options.modelApi,
            )
          : await this.handlers[task.lane](task);
      if (result?.wait)
        this.store.settle(
          task.id,
          "waiting",
          result.wait,
          new Date(Date.now() + 4000).toISOString(),
        );
      else this.store.settle(task.id, "done");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The background task failed.";
      if (error instanceof ModelApiUnavailable) {
        this.modelRetry.set(task.lane, Date.parse(error.retryAt));
        this.store.settle(task.id, "waiting", message, error.retryAt);
      } else if (
        error instanceof ModelFailure &&
        error.rateLimited &&
        this.providerPause()
      ) {
        this.store.settle(task.id, "waiting", message, this.providerPause()!);
        this.store.event(
          "Falcon reached the subscription limit. The task is waiting to resume.",
          true,
        );
      } else {
        if (task.lane === "sorting") {
          const job = this.store.job(task.jobId);
          this.store.decide(job.id, job.decision, message);
        }
        if (task.lane === "applying") {
          const application = this.store.application(task.jobId);
          if (application?.state === "queued")
            this.store.saveApplication({
              ...application,
              state: "needs-input",
              details: message,
            });
        }
        this.store.settle(task.id, "failed", message);
        this.store.event(
          {
            sorting:
              "Falcon could not sort the posting. See the queue for details.",
            tailoring:
              "Falcon could not tailor the draft. See the queue for details.",
            applying:
              "Falcon could not continue the application. See the queue for details.",
          }[task.lane],
          true,
        );
      }
    } finally {
      this.running.set(task.lane, (this.running.get(task.lane) ?? 1) - 1);
      this.tick();
    }
  }

  snapshot(reminders: number[]): Snapshot;
  snapshot(
    reminders: number[],
    jobsVersion: number | undefined,
  ): SnapshotUpdate;
  snapshot(reminders: number[], jobsVersion?: number): SnapshotUpdate {
    const searches = this.store.searches();
    const settings = this.store.settings();
    return {
      revision: this.store.revision,
      jobsVersion: this.store.jobsVersion,
      settings,
      ...this.store.liveChanges(jobsVersion),
      drafts: this.store.drafts(),
      applications: this.store.applications(),
      paused: this.store.paused(),
      searchPaused: this.store.get("searchPaused", false),
      inboxPaused: this.store.get("inboxPaused", false),
      stagesOff: this.stagesOff(),
      providerPause: this.providerPause(),
      documents: this.store.documents(),
      connections: this.store.connections(),
      providers: this.store.get("providers", {}),
      browser: this.store.get<Snapshot["browser"]>("browser", null),
      quota: this.store.get("quota", null),
      activity: this.store.activity(),
      sessions: this.store.sessions(250),
      searches,
      sourceChecks: {
        ...this.sourceChecks(),
        ...Object.fromEntries(this.checkingSources),
      },
      reminders,
      jobsSeenThrough: this.store.get("jobs-seen-through", 0),
      jobsSeenByType: this.store.get("jobs-seen-by-type", {}),
      weeklyApplicationGoal: this.store.get("weekly-application-goal", 10),
      nextSearchAt: this.nextSearchAt(searches[0], settings),
    };
  }
}
