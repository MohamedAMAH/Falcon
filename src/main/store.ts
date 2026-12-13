import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type {
  ActivityTaskGroup,
  ActivityTaskGroupKey,
  Application,
  Connection,
  Decision,
  DocumentRecord,
  Draft,
  Job,
  JobSummary,
  JobText,
  Lane,
  Posting,
  Preferences,
  QueueItem,
  SearchRun,
  SessionLog,
  Settings,
  SetupDrafts,
  SourceResult,
} from "../shared/types.js";
import { activityTaskPageSize, ONBOARDING_COMPLETE, SETUP_STEP } from "../shared/types.js";
import { defaultSettings, stellenwerkSource, xingSource } from "./defaults.js";
import { employerSources, isEmployer } from "../shared/employers.js";
import { normalizeResume, normalizeSections } from "../shared/resume.js";
import { preferredOpportunityTypes } from "../shared/opportunities.js";
import { normalizeFields } from "../shared/occupations.js";
import { jobKey, sameJob } from "./job-identity.js";

const encode = JSON.stringify;
const decode = <T>(value: unknown): T => JSON.parse(String(value)) as T;
export const now = () => new Date().toISOString();
export const lanes: Lane[] = ["sorting", "tailoring", "applying"];
const taskRun = "json_extract(tasks.payload,'$.runId')";
const taskDay = "date(tasks.available_at,'localtime')";
const slug = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
export const folderName = (job: Pick<Job, "company" | "title" | "id">) =>
  `${slug(job.company + " " + job.title).slice(0, 90) || "job"}-${job.id}`;

export function canonicalRoute(raw: string) {
  const url = new URL(raw);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("A public posting URL is required.");
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_|^(ref|source|trackingId|trk|gh_src|fbclid|gclid)$/i.test(key))
      url.searchParams.delete(key);
  }
  url.searchParams.sort();
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  return url.href;
}

export class Store {
  readonly db: DatabaseSync;
  private readonly changeListeners = new Set<(revision: number) => void>();
  private readonly textVersions = new Map<number, number>();
  private readonly summaries = new Map<number, JobSummary>();
  private snapshotRevision = 0;
  private transactionChanged: boolean | undefined;

  constructor(filename: string) {
    this.db = new DatabaseSync(filename);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS jobs (id INTEGER PRIMARY KEY, posted TEXT, first_seen TEXT NOT NULL, route TEXT, fingerprint TEXT NOT NULL, data TEXT NOT NULL, decision TEXT, review TEXT);
      CREATE INDEX IF NOT EXISTS jobs_route ON jobs(route);
      CREATE INDEX IF NOT EXISTS jobs_fingerprint ON jobs(fingerprint);
      CREATE TABLE IF NOT EXISTS origins (source TEXT NOT NULL, external_id TEXT NOT NULL, job_id INTEGER NOT NULL REFERENCES jobs(id), data TEXT NOT NULL, PRIMARY KEY(source, external_id));
      CREATE INDEX IF NOT EXISTS origins_job_source ON origins(job_id,source);
      CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY, lane TEXT NOT NULL, job_id INTEGER NOT NULL REFERENCES jobs(id), state TEXT NOT NULL, payload TEXT NOT NULL, message TEXT NOT NULL, available_at TEXT NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS task_active ON tasks(lane,job_id) WHERE state IN ('queued','running','waiting');
      CREATE TABLE IF NOT EXISTS drafts (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), task_id INTEGER UNIQUE, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS applications (job_id INTEGER PRIMARY KEY REFERENCES jobs(id), route TEXT NOT NULL UNIQUE, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS connections (id TEXT PRIMARY KEY, data TEXT NOT NULL, secret BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS portal_login_history (
        portal TEXT NOT NULL,
        connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
        verified_at INTEGER,
        retry_after INTEGER NOT NULL,
        PRIMARY KEY (portal, connection_id)
      );
      CREATE TABLE IF NOT EXISTS portal_accounts (
        portal TEXT PRIMARY KEY,
        connection_id TEXT REFERENCES connections(id) ON DELETE SET NULL,
        state TEXT NOT NULL CHECK (state IN ('registering', 'sign-in', 'verified'))
      );
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, at TEXT NOT NULL, message TEXT NOT NULL, error INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (id INTEGER PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS searches (id INTEGER PRIMARY KEY, started TEXT NOT NULL, finished TEXT, criteria TEXT NOT NULL, results TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS mailbox_seen (account TEXT NOT NULL, message_id TEXT NOT NULL, PRIMARY KEY(account,message_id));
    `);
    if (this.row("PRAGMA user_version")?.user_version === 0) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (settings) {
          const step = [0, 1, 6, 7, 8, 9][settings.step] ?? 0;
          this.set("settings", { ...settings, step });
        }
        const browser = this.get<boolean | null>("browser", null);
        if (typeof browser === "boolean")
          this.set("browser", browser ? "ready" : "not-detected");
        this.db.exec("PRAGMA user_version=1");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 1) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (settings && !settings.applyingModels) {
          const { models } = defaultSettings;
          this.set("settings", {
            ...settings,
            models:
              settings.step === 0
                ? models
                : {
                    codex: settings.models.codex || models.codex,
                    claude: settings.models.claude || models.claude,
                  },
            applyingModels: defaultSettings.applyingModels,
          });
        }
        this.db.exec("PRAGMA user_version=2");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 2) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (
          settings?.step === 0 &&
          settings.models.claude === "sonnet" &&
          settings.applyingModels.claude === "opus"
        ) {
          this.set("settings", {
            ...settings,
            models: {
              ...settings.models,
              claude: defaultSettings.models.claude,
            },
            applyingModels: {
              ...settings.applyingModels,
              claude: defaultSettings.applyingModels.claude,
            },
          });
        }
        this.db.exec("PRAGMA user_version=3");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 3) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (settings && settings.setupStarted === undefined)
          this.set("settings", { ...settings, setupStarted: true });
        this.db.exec("PRAGMA user_version=4");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 4) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (settings) {
          const { profile } = settings;
          const masters = Object.fromEntries(
            Object.entries(profile.masters).map(([language, resume]) => [
              language,
              resume && normalizeResume(resume),
            ]),
          );
          this.set("settings", {
            ...settings,
            profile: {
              ...profile,
              masters,
              library: normalizeSections(profile.library),
            },
          });
        }
        this.db.exec("PRAGMA user_version=5");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 5) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (settings) {
          const profile = { ...settings.profile } as Settings["profile"] &
            Partial<Record<"rules" | "chat" | "tailoring", unknown>>;
          delete profile.rules;
          delete profile.chat;
          delete profile.tailoring;
          const step = [0, 1, 2, 3, 3, 3, 4, 5, 6, 7][settings.step] ?? 0;
          this.set("settings", {
            ...settings,
            step,
            profile,
            tailoringModels: settings.models,
            inboxModels: settings.models,
          });
        }
        this.run(
          "DELETE FROM kv WHERE key GLOB 'setup-session:*:rules:*' OR key GLOB 'setup-session:*:tailoring:*'",
        );
        this.db.exec("PRAGMA user_version=6");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 6) {
      this.atomic(() => {
        const settings = this.get<
          (Omit<Settings, "cvModels"> & { cvModels?: unknown }) | null
        >("settings", null);
        if (settings && "cvModels" in settings) {
          delete settings.cvModels;
          this.set("settings", settings);
        }
        this.db.exec("PRAGMA user_version=7");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 7) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (settings) {
          const answers = { ...settings.answers } as Settings["answers"] &
            Partial<Record<"enrollment" | "authorization", unknown>>;
          delete answers.enrollment;
          delete answers.authorization;
          this.set("settings", { ...settings, answers });
        }
        this.db.exec("PRAGMA user_version=8");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 8) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (settings) {
          const answers = { ...settings.answers } as Settings["answers"] & {
            weeklyHours?: unknown;
          };
          delete answers.weeklyHours;
          this.set("settings", { ...settings, answers });
        }
        this.db.exec("PRAGMA user_version=9");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 9) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (settings) {
          const preferences = { ...settings.preferences } as Preferences & {
            opportunityRequired?: unknown;
          };
          delete preferences.opportunityRequired;
          this.set("settings", { ...settings, preferences });
        }
        this.run(
          `UPDATE jobs SET decision=json_set(decision, '$.verdict', 'Possible match',
            '$.reason', 'The posting lists a different opportunity type.')
          WHERE json_extract(decision, '$.method')='rules'
            AND json_extract(decision, '$.reason')='The opportunity type is outside your requirements.'`,
        );
        this.db.exec("PRAGMA user_version=10");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 10) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (settings) {
          const preferences = settings.preferences;
          const opportunities = preferredOpportunityTypes(
            preferences.opportunities,
          );
          this.set("settings", {
            ...settings,
            preferences: { ...preferences, opportunities },
          });
        }
        this.db.exec("PRAGMA user_version=11");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 11) {
      this.atomic(() => {
        const settings = this.get<
          (Settings & { holidayRegion?: unknown }) | null
        >("settings", null);
        if (settings) {
          delete settings.holidayRegion;
          const { occupations, opportunities, places, intervalMinutes } =
            settings.preferences;
          this.set("settings", {
            ...settings,
            preferences: {
              occupations,
              opportunities,
              places,
              intervalMinutes,
            },
          });
        }
        this.run(
          `UPDATE jobs SET decision=json_set(decision, '$.verdict', 'Possible match',
            '$.reason', 'Review this posting against your current search preferences.')
          WHERE json_extract(decision, '$.method')='rules'
            AND json_extract(decision, '$.reason')='The published weekly hours are outside your range.'`,
        );
        this.db.exec("PRAGMA user_version=12");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 12) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (settings) {
          const places = settings.preferences.places.map(
            ({ name, kind, state, modes }) => ({ name, kind, state, modes }),
          );
          this.set("settings", {
            ...settings,
            preferences: { ...settings.preferences, places },
          });
        }
        this.run(
          `UPDATE jobs SET decision=json_set(decision, '$.verdict', 'Possible match',
            '$.reason', 'This posting is outside your preferred locations or work modes.')
          WHERE json_extract(decision, '$.method')='rules'
            AND json_extract(decision, '$.reason')='The published location and work mode do not match a required place.'`,
        );
        this.db.exec("PRAGMA user_version=13");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 13) {
      this.atomic(() => {
        const addXing = (sources: Settings["sources"]) => [
          ...sources.filter(({ paid }) => !paid),
          xingSource,
          ...sources.filter(({ paid }) => paid),
        ];
        const settings = this.get<Settings | null>("settings", null);
        if (
          settings?.sources &&
          !settings.sources.some(({ id }) => id === xingSource.id)
        )
          this.set("settings", {
            ...settings,
            sources: addXing(settings.sources),
          });
        const { sources } = this.setupDrafts();
        if (sources && !sources.some(({ id }) => id === xingSource.id))
          this.saveSetupDraft({ sources: addXing(sources) });
        this.db.exec("PRAGMA user_version=14");
      });
    }
    const fieldVersion = this.row("PRAGMA user_version")?.user_version;
    if (fieldVersion === 14 || fieldVersion === 15) {
      this.atomic(() => {
        const upgrade = (preferences: Preferences): Preferences => ({
          ...preferences,
          occupations: normalizeFields(preferences.occupations),
        });
        const settings = this.get<Settings | null>("settings", null);
        if (settings)
          this.set("settings", {
            ...settings,
            preferences: upgrade(settings.preferences),
          });
        const { search } = this.setupDrafts();
        if (search)
          this.saveSetupDraft({
            search: { ...search, preferences: upgrade(search.preferences) },
          });
        this.db.exec("PRAGMA user_version=16");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 16) {
      this.atomic(() => {
        if (
          !this.rows("PRAGMA table_info(searches)").some(
            (column) => column.name === "retry",
          )
        )
          this.db.exec(
            "ALTER TABLE searches ADD COLUMN retry INTEGER NOT NULL DEFAULT 0",
          );
        this.db.exec("PRAGMA user_version=17");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 17) {
      this.atomic(() => {
        const addStellenwerk = (sources: Settings["sources"]) => [
          ...sources.filter(({ paid }) => !paid),
          stellenwerkSource,
          ...sources.filter(({ paid }) => paid),
        ];
        const hasStellenwerk = (sources: Settings["sources"]) =>
          sources.some(({ id }) => id === stellenwerkSource.id);
        const settings = this.get<Settings | null>("settings", null);
        if (settings?.sources && !hasStellenwerk(settings.sources))
          this.set("settings", {
            ...settings,
            sources: addStellenwerk(settings.sources),
          });
        const { sources } = this.setupDrafts();
        if (sources && !hasStellenwerk(sources))
          this.saveSetupDraft({ sources: addStellenwerk(sources) });
        this.db.exec("PRAGMA user_version=18");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 18) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        if (settings) {
          const applying = this.setupDrafts().applying as
            | (NonNullable<SetupDrafts["applying"]> & { confirmed?: boolean })
            | undefined;
          const wasOnAi =
            settings.setupStarted &&
            applying?.mode &&
            typeof applying.coverLetter === "boolean" &&
            applying.confirmed !== false;
          const step =
            settings.step > 0
              ? settings.step + 1
              : wasOnAi
                ? SETUP_STEP.ai
                : SETUP_STEP.approach;
          this.set("settings", { ...settings, step });
        }
        this.db.exec("PRAGMA user_version=19");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 19) {
      this.atomic(() => {
        const settings = this.get<Settings | null>("settings", null);
        const migratedSteps = [
          SETUP_STEP.approach,
          SETUP_STEP.ai,
          SETUP_STEP.documents,
          SETUP_STEP.documents,
          SETUP_STEP.answers,
          SETUP_STEP.search,
          SETUP_STEP.sources,
          SETUP_STEP.inbox,
          ONBOARDING_COMPLETE,
        ];
        if (settings) {
          const step = migratedSteps[settings.step] ?? settings.step;
          this.set("settings", { ...settings, step });
        }
        this.db.exec("PRAGMA user_version=20");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 20) {
      this.atomic(() => {
        const suffix = " The posting lists a different opportunity type.";
        this.run(
          `UPDATE jobs SET decision = json_set(decision,
             '$.verdict', 'Strong match',
             '$.reason', substr(json_extract(decision, '$.reason'), 1,
                               length(json_extract(decision, '$.reason')) - length(?)))
           WHERE json_extract(decision, '$.method') = 'subscription'
             AND json_extract(decision, '$.verdict') = 'Possible match'
             AND substr(json_extract(decision, '$.reason'), -length(?)) = ?`,
          suffix,
          suffix,
          suffix,
        );
        for (const row of this.rows(
          `SELECT id FROM jobs WHERE json_extract(decision, '$.method') = 'rules'
           AND json_extract(decision, '$.reason') = ?`,
          suffix.trim(),
        )) {
          this.decide(Number(row.id), null);
          this.enqueue("sorting", Number(row.id));
        }
        this.db.exec("PRAGMA user_version=21");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 21) {
      this.atomic(() => {
        const legacyError =
          "The subscription returned an invalid result twice. Review this item or retry it from Activity.";
        const failed = this.rows(
          `SELECT t.id,t.job_id FROM tasks t JOIN jobs j ON j.id=t.job_id
           JOIN (SELECT job_id,max(id) AS latest FROM tasks WHERE lane='sorting' GROUP BY job_id) s ON s.latest=t.id
           WHERE t.state='failed' AND t.message=? AND j.decision IS NULL AND j.review=t.message`,
          legacyError,
        );
        for (const task of failed) {
          const jobId = Number(task.job_id);
          if (this.active("sorting", jobId)) continue;
          this.run(
            "UPDATE tasks SET state='queued',message='',available_at=? WHERE id=?",
            now(),
            Number(task.id),
          );
          this.decide(jobId, null);
        }
        this.db.exec("PRAGMA user_version=22");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 22) {
      this.atomic(() => {
        this.run(
          "UPDATE kv SET value=json_remove(value,'$.modelApi.monthlyCapCents') WHERE key='settings'",
        );
        this.run(
          "UPDATE kv SET value=json_remove(value,'$.engine.caps') WHERE key='setup-drafts'",
        );
        this.run(
          "UPDATE kv SET value=json_remove(value,'$.costNanos') WHERE key GLOB 'model-api-usage:*'",
        );
        this.run(
          `UPDATE tasks SET state='queued', message='', available_at=?
           WHERE state='waiting' AND (
             message LIKE '% has reached the monthly Falcon spending cap for this request.'
             OR message LIKE '% is waiting for in-flight requests to finish.'
           )`,
          now(),
        );
        this.db.exec("PRAGMA user_version=23");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 23) {
      this.atomic(() => {
        this.run(
          "UPDATE kv SET value=json_remove(value,'$.profile.pageLimit') WHERE key='settings'",
        );
        this.db.exec("PRAGMA user_version=24");
      });
    }
    if ([24, 25].includes(Number(this.row("PRAGMA user_version")?.user_version))) {
      this.atomic(() => {
        const addEmployers = (sources: Settings["sources"]) => [
          ...sources,
          ...employerSources.filter((source) => !sources.some(({ id }) => id === source.id)),
        ];
        const settings = this.get<Settings | null>("settings", null);
        if (settings) this.set("settings", { ...settings, sources: addEmployers(settings.sources) });
        const { sources } = this.setupDrafts();
        if (sources) this.saveSetupDraft({ sources: addEmployers(sources) });
        this.db.exec("PRAGMA user_version=26");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 26) {
      this.atomic(() => {
        const remaining = (sources: Settings["sources"]) =>
          sources.filter(({ id }) => id !== "uber" && id !== "servicenow");
        const settings = this.get<Settings | null>("settings", null);
        if (settings) {
          this.set("settings", { ...settings, sources: remaining(settings.sources) });
        }
        const { sources } = this.setupDrafts();
        if (sources) this.saveSetupDraft({ sources: remaining(sources) });
        this.db.exec("PRAGMA user_version=27");
      });
    }
    if (this.row("PRAGMA user_version")?.user_version === 27) {
      this.atomic(() => {
        // Job keys no longer include places, gender tags or legal forms.
        for (const row of this.rows(
          "SELECT id,json_extract(data,'$.company') AS company,json_extract(data,'$.title') AS title FROM jobs",
        ))
          this.run(
            "UPDATE jobs SET fingerprint=? WHERE id=?",
            jobKey(String(row.company ?? ""), String(row.title ?? "")),
            Number(row.id),
          );
        this.db.exec("PRAGMA user_version=28");
      });
    }
    // This connection owns the live feed. SQLite rolls its journal back with the write.
    this.db.exec(`
      CREATE TEMP TABLE live_changes (version INTEGER PRIMARY KEY, job_id INTEGER, task_id INTEGER);
      CREATE TEMP TRIGGER live_job_insert AFTER INSERT ON jobs BEGIN
        INSERT INTO live_changes(job_id) VALUES (NEW.id); END;
      CREATE TEMP TRIGGER live_job_update AFTER UPDATE ON jobs
        WHEN NEW.data IS NOT OLD.data OR NEW.posted IS NOT OLD.posted
          OR NEW.decision IS NOT OLD.decision OR NEW.review IS NOT OLD.review BEGIN
        INSERT INTO live_changes(job_id) VALUES (NEW.id); END;
      CREATE TEMP TRIGGER live_origin AFTER INSERT ON origins BEGIN
        INSERT INTO live_changes(job_id) VALUES (NEW.job_id); END;
      CREATE TEMP TRIGGER live_task_insert AFTER INSERT ON tasks BEGIN
        INSERT INTO live_changes(task_id) VALUES (NEW.id); END;
      CREATE TEMP TRIGGER live_task_update AFTER UPDATE ON tasks BEGIN
        INSERT INTO live_changes(task_id) VALUES (NEW.id); END;
      CREATE TEMP TRIGGER trim_live_changes AFTER INSERT ON live_changes WHEN NEW.version % 256 = 0 BEGIN
        DELETE FROM live_changes WHERE version <= NEW.version - 4096; END;
    `);
  }
  atomic<T>(operation: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    this.transactionChanged = false;
    let result: T;
    try {
      result = operation();
      this.db.exec("COMMIT");
    } catch (error) {
      this.transactionChanged = undefined;
      this.db.exec("ROLLBACK");
      throw error;
    }
    const changed = this.transactionChanged;
    this.transactionChanged = undefined;
    if (changed) this.publishChange();
    return result;
  }
  get revision() {
    return this.snapshotRevision;
  }
  get jobsVersion() {
    return Number(
      this.row("SELECT max(version) AS version FROM live_changes")?.version ??
        0,
    );
  }
  liveChanges(since: number | undefined) {
    const version = this.jobsVersion;
    if (
      since === undefined ||
      !Number.isSafeInteger(since) ||
      since < 0 ||
      since > version ||
      (since < version &&
        since + 1 <
          Number(
            this.row("SELECT min(version) AS first FROM live_changes")?.first,
          ))
    )
      return {
        jobs: this.jobSummaries(),
        jobSources: this.jobSources(),
        queues: this.queues(),
      };
    const rows = this.rows(
      "SELECT DISTINCT job_id,task_id FROM live_changes WHERE version>?",
      since,
    );
    const jobs = rows.flatMap((row) =>
      row.job_id === null ? [] : [Number(row.job_id)],
    );
    const tasks = rows.flatMap((row) =>
      row.task_id === null ? [] : [Number(row.task_id)],
    );
    return {
      ...(jobs.length && {
        changedJobs: this.jobSummaries(jobs),
        jobSources: this.jobSources(jobs),
      }),
      ...(tasks.length && {
        changedTasks: this.rows(
          "SELECT * FROM tasks WHERE id IN (SELECT value FROM json_each(?))",
          encode(tasks),
        ).map((row) => this.task(row)),
        oldestRecentTask: Number(
          this.row("SELECT id FROM tasks ORDER BY id DESC LIMIT 1 OFFSET 299")
            ?.id ?? 0,
        ),
      }),
    };
  }
  onChange(listener: (revision: number) => void) {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }
  notifySnapshotChanged() {
    this.publishChange();
  }
  private publishChange() {
    this.snapshotRevision++;
    for (const listener of this.changeListeners)
      listener(this.snapshotRevision);
  }
  run(sql: string, ...args: SQLInputValue[]) {
    const result = this.db.prepare(sql).run(...args);
    if (result.changes) {
      if (this.transactionChanged === undefined) this.publishChange();
      else this.transactionChanged = true;
    }
    return result;
  }
  rows(sql: string, ...args: SQLInputValue[]) {
    return this.db.prepare(sql).all(...args);
  }
  row(sql: string, ...args: SQLInputValue[]) {
    return this.db.prepare(sql).get(...args);
  }
  get<T>(key: string, fallback: T): T {
    const row = this.row("SELECT value FROM kv WHERE key=?", key);
    return row ? decode<T>(row.value) : fallback;
  }
  set(key: string, value: unknown) {
    this.run(
      "INSERT INTO kv VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      key,
      encode(value),
    );
  }
  settings() {
    const saved = this.get<Settings>("settings", defaultSettings);
    return {
      ...saved,
      cvModels: saved.cvModels ?? defaultSettings.cvModels,
      // Settings saved before these lanes existed ran one job at a time.
      tailoringConcurrency: saved.tailoringConcurrency ?? 1,
      applyingConcurrency: saved.applyingConcurrency ?? 1,
    };
  }
  setupDrafts() {
    return this.get<SetupDrafts>("setup-drafts", {});
  }
  saveSetupDraft(patch: Partial<SetupDrafts>) {
    this.set("setup-drafts", { ...this.setupDrafts(), ...patch });
  }
  event(message: string, error = false) {
    this.run(
      "INSERT INTO events(at,message,error) VALUES (?,?,?)",
      now(),
      message,
      Number(error),
    );
  }
  activity() {
    return this.rows(
      "SELECT at,message,error FROM events ORDER BY id DESC LIMIT 250",
    ).map((row) => ({
      at: String(row.at),
      message: String(row.message),
      error: Boolean(row.error),
    }));
  }
  addSession(log: SessionLog) {
    this.run("INSERT INTO sessions(data) VALUES (?)", encode(log));
  }
  sessions(limit = -1) {
    return this.rows(
      "SELECT data FROM sessions ORDER BY id DESC LIMIT ?",
      limit,
    ).map((row) => decode<SessionLog>(row.data));
  }
  ingest(posting: Posting) {
    const route = posting.route ? canonicalRoute(posting.route) : null;
    const url = canonicalRoute(posting.url);
    const fingerprint = jobKey(posting.company ?? "", posting.title ?? "");
    const origin = this.row(
      "SELECT job_id FROM origins WHERE source=? AND external_id=?",
      posting.source,
      posting.externalId,
    );
    const sameRoute = origin
      ? undefined
      : this.row(
          "SELECT id FROM jobs WHERE route=? ORDER BY id LIMIT 1",
          route ?? url,
        )?.id;
    const sameKey =
      !origin && sameRoute === undefined && fingerprint &&
      posting.complete && posting.description.trim()
      ? sameJob(
          posting.places,
          posting.description,
          this.rows(
            `SELECT job.id,json_extract(job.data,'$.places') AS places,
                    json_extract(job.data,'$.description') AS description
             FROM jobs AS job
             WHERE job.fingerprint=? AND json_extract(job.data,'$.complete')=1
               AND (? IS NULL OR json_extract(job.data,'$.route') IS NULL)
               AND NOT EXISTS (
                 SELECT 1 FROM origins
                 WHERE job_id=job.id AND source=?
               )`,
            fingerprint,
            route,
            posting.source,
          ).map((row) => ({
            id: Number(row.id),
            places: row.places ? decode<string[]>(row.places) : [],
            description: String(row.description ?? ""),
          })),
        )
      : undefined;
    const id = Number(origin?.job_id ?? sameRoute ?? sameKey ?? 0);
    let jobId = id;
    const normalized = { ...posting, route, url };
    let completed = posting.complete && !id;
    if (!id) {
      jobId = Number(
        this.run(
          "INSERT INTO jobs(posted,first_seen,route,fingerprint,data) VALUES (?,?,?,?,?)",
          posting.postedAt,
          now(),
          route ?? url,
          fingerprint,
          encode(normalized),
        ).lastInsertRowid,
      );
    } else {
      const current = this.job(id);
      completed = !current.complete && posting.complete;
      if (
        !current.complete ||
        (current.source === posting.source &&
          (posting.complete || (!isEmployer(posting.source) && current.externalId === posting.externalId)))
      ) {
        this.summaries.delete(id);
        if (
          current.description !== posting.description ||
          current.sourceText !== posting.sourceText
        )
          this.textVersions.set(id, (this.textVersions.get(id) ?? 0) + 1);
        this.run(
          "UPDATE jobs SET posted=COALESCE(?,posted),route=?,fingerprint=?,data=? WHERE id=?",
          posting.postedAt,
          route ?? current.route ?? url,
          fingerprint,
          encode({ ...normalized, route: route ?? current.route }),
          id,
        );
      } else if (!current.route && route) {
        this.summaries.delete(id);
        this.run(
          "UPDATE jobs SET route=?,data=? WHERE id=?",
          route,
          encode({ ...current, route }),
          id,
        );
      }
    }
    this.run(
      "INSERT INTO origins VALUES (?,?,?,?) ON CONFLICT(source,external_id) DO UPDATE SET data=excluded.data",
      posting.source,
      posting.externalId,
      jobId,
      encode(normalized),
    );
    return { jobId, added: !id, completed };
  }
  private jobMetadata(row: Record<string, unknown>) {
    return {
      id: Number(row.id),
      firstSeen: String(row.first_seen),
      decision: row.decision ? decode<Decision>(row.decision) : null,
      review: row.review ? String(row.review) : null,
    };
  }
  private readJob(row: Record<string, unknown>): Job {
    return { ...decode<Posting>(row.data), ...this.jobMetadata(row) };
  }
  job(id: number) {
    const row = this.row("SELECT * FROM jobs WHERE id=?", id);
    if (!row) throw new Error("This job could not be found.");
    return this.readJob(row);
  }
  jobs() {
    return this.rows(
      "SELECT * FROM jobs ORDER BY posted DESC NULLS LAST, first_seen DESC, id DESC",
    ).map((row) => this.readJob(row));
  }
  jobSummaries(changed?: number[]): JobSummary[] {
    const summaries =
      this.transactionChanged === undefined
        ? this.summaries
        : new Map<number, JobSummary>();
    const ids =
      changed ??
      this.rows(
        "SELECT id FROM jobs ORDER BY posted DESC NULLS LAST, first_seen DESC, id DESC",
      ).map(({ id }) => Number(id));
    const missing = ids.filter((id) => !summaries.has(id));
    if (missing.length) {
      for (const row of this.rows(
        `SELECT id,posted,first_seen,decision,review,json_remove(data,'$.description','$.sourceText') AS summary
         FROM jobs WHERE id IN (SELECT value FROM json_each(?))`,
        encode(missing),
      )) {
        const meta = this.jobMetadata(row);
        summaries.set(meta.id, {
          ...decode<Omit<Posting, keyof JobText>>(row.summary),
          postedAt: row.posted === null ? null : String(row.posted),
          ...meta,
          textVersion: this.textVersions.get(meta.id) ?? 0,
        });
      }
    }
    return ids.map((id) => summaries.get(id)!);
  }
  jobSources(ids?: number[]) {
    const sources: Record<number, string[]> = {};
    const query = "SELECT DISTINCT job_id,source FROM origins";
    for (const row of ids
      ? this.rows(
          query + " WHERE job_id IN (SELECT value FROM json_each(?))",
          encode(ids),
        )
      : this.rows(query))
      (sources[Number(row.job_id)] ??= []).push(String(row.source));
    return sources;
  }
  reviewableJob(id: number) {
    const job = this.job(id);
    if (!job.decision && this.active("sorting", id))
      throw new Error("Wait for sorting to finish for this posting.");
    return job;
  }
  decide(id: number, decision: Decision | null, review: string | null = null) {
    this.summaries.delete(id);
    this.run(
      "UPDATE jobs SET decision=?,review=? WHERE id=?",
      decision ? encode(decision) : null,
      review,
      id,
    );
  }
  enqueue(lane: Lane, jobId: number, payload: QueueItem["payload"] = {}) {
    return Boolean(
      this.run(
        "INSERT OR IGNORE INTO tasks(lane,job_id,state,payload,message,available_at) VALUES (?,?,'queued',?,'',?)",
        lane,
        jobId,
        encode(payload),
        now(),
      ).changes,
    );
  }
  enqueueUnsortedPostings() {
    this.run(
      `INSERT OR IGNORE INTO tasks(lane,job_id,state,payload,message,available_at)
       SELECT 'sorting', job.id, 'queued', '{}', '', ?
       FROM jobs job
       WHERE job.decision IS NULL AND (job.review IS NULL OR job.review = '')
         AND json_extract(job.data, '$.complete') = 1
         AND length(trim(json_extract(job.data, '$.description'))) > 0
         AND job.id NOT IN (SELECT job_id FROM tasks WHERE lane = 'sorting')`,
      now(),
    );
  }
  private task(row: Record<string, unknown>): QueueItem {
    return {
      id: Number(row.id),
      lane: row.lane as Lane,
      jobId: Number(row.job_id),
      state: row.state as QueueItem["state"],
      payload: decode(row.payload),
      message: String(row.message),
      availableAt: String(row.available_at),
    };
  }
  queues() {
    return this.rows(
      "SELECT * FROM tasks WHERE state IN ('running','queued','waiting') OR id IN (SELECT id FROM tasks ORDER BY id DESC LIMIT 300) ORDER BY id DESC",
    ).map((row) => this.task(row));
  }
  activityTaskGroups(): ActivityTaskGroup[] {
    return this.rows(
      `SELECT lane, ${taskRun} AS run_id,
         CASE WHEN ${taskRun} IS NULL THEN ${taskDay} END AS day,
         COALESCE(searches.started, MAX(tasks.available_at)) AS timestamp,
         COALESCE(searches.retry, 0) AS retry, COUNT(*) AS total,
         SUM(tasks.state='done') AS finished, SUM(tasks.state='failed') AS failed
       FROM tasks LEFT JOIN searches ON searches.id=${taskRun}
       GROUP BY lane, run_id, day ORDER BY timestamp DESC`,
    ).map((row) => {
      const lane = row.lane as Lane;
      return {
        key: row.run_id === null
          ? { lane, day: String(row.day) }
          : { lane, runId: Number(row.run_id) },
        timestamp: String(row.timestamp),
        retry: Boolean(row.retry),
        total: Number(row.total),
        finished: Number(row.finished),
        failed: Number(row.failed),
      };
    });
  }
  activityTasks(group: ActivityTaskGroupKey, page: number) {
    const filter = "runId" in group
      ? `${taskRun} = ?`
      : `${taskRun} IS NULL AND ${taskDay} = ?`;
    return this.rows(
      `SELECT * FROM tasks WHERE lane=? AND ${filter}
       ORDER BY available_at DESC, id DESC LIMIT ? OFFSET ?`,
      group.lane,
      "runId" in group ? group.runId : group.day,
      activityTaskPageSize,
      page * activityTaskPageSize,
    ).map((row) => this.task(row));
  }
  runningTaskCount() {
    return Number(
      this.row("SELECT count(*) AS total FROM tasks WHERE state='running'")
        ?.total ?? 0,
    );
  }
  claim(lane: Lane, at = now()) {
    return this.atomic(() => {
      const row = this.row(
        "SELECT * FROM tasks WHERE lane=? AND state IN ('queued','waiting') AND available_at<=? ORDER BY id LIMIT 1",
        lane,
        at,
      );
      if (!row) return null;
      this.run("UPDATE tasks SET state='running' WHERE id=?", Number(row.id));
      return this.task({ ...row, state: "running" });
    });
  }
  settle(id: number, state: QueueItem["state"], message = "", at = now()) {
    this.run(
      "UPDATE tasks SET state=?,message=?,available_at=? WHERE id=?",
      state,
      message,
      at,
      id,
    );
  }
  active(lane: Lane, jobId: number) {
    return Boolean(this.activeTask(lane, jobId));
  }
  activeTask(lane: Lane, jobId: number) {
    const row = this.row(
      "SELECT * FROM tasks WHERE lane=? AND job_id=? AND state IN ('queued','running','waiting')",
      lane,
      jobId,
    );
    return row ? this.task(row) : null;
  }
  recover() {
    this.run(
      "UPDATE tasks SET state='queued',message='Resumed after restart' WHERE state='running'",
    );
  }
  paused(): Record<Lane, boolean> {
    return this.get("paused", {
      sorting: false,
      tailoring: false,
      applying: false,
    });
  }
  draft(id: number) {
    const row = this.row("SELECT data FROM drafts WHERE id=?", id);
    return row ? decode<Draft>(row.data) : null;
  }
  drafts() {
    return this.rows("SELECT data FROM drafts ORDER BY id DESC").map((row) =>
      decode<Draft>(row.data),
    );
  }
  approveDraft(id: number) {
    const draft = this.draft(id);
    if (!draft || draft.status !== "ready")
      throw new Error("Choose a ready draft before approving it.");
    if (!draft.approvedAt)
      this.run(
        "UPDATE drafts SET data=? WHERE id=?",
        encode({ ...draft, approvedAt: now() }),
        id,
      );
  }
  saveDraft(taskId: number, data: Omit<Draft, "id">) {
    return this.atomic(() => {
      const previous = this.row(
        "SELECT id,data FROM drafts WHERE task_id=?",
        taskId,
      );
      if (previous) return decode<Draft>(previous.data);
      const id = Number(
        this.run(
          "INSERT INTO drafts(job_id,task_id,data) VALUES (?,?,?)",
          data.jobId,
          taskId,
          "{}",
        ).lastInsertRowid,
      );
      const draft = { id, ...data };
      this.run("UPDATE drafts SET data=? WHERE id=?", encode(draft), id);
      return draft;
    });
  }
  draftForTask(taskId: number) {
    const row = this.row("SELECT data FROM drafts WHERE task_id=?", taskId);
    return row ? decode<Draft>(row.data) : null;
  }
  application(id: number) {
    const row = this.row("SELECT data FROM applications WHERE job_id=?", id);
    return row ? decode<Application>(row.data) : null;
  }
  applications() {
    return this.rows("SELECT data FROM applications ORDER BY job_id DESC").map(
      (row) => decode<Application>(row.data),
    );
  }
  saveApplication(value: Application) {
    this.run(
      "INSERT INTO applications VALUES (?,?,?) ON CONFLICT(job_id) DO UPDATE SET route=excluded.route,data=excluded.data",
      value.jobId,
      value.route,
      encode(value),
    );
  }
  documents() {
    return this.rows("SELECT data FROM documents ORDER BY rowid DESC").map(
      (row) => decode<DocumentRecord>(row.data),
    );
  }
  saveDocument(value: DocumentRecord) {
    this.run("INSERT INTO documents VALUES (?,?)", value.id, encode(value));
  }
  updateDocument(value: DocumentRecord) {
    this.run("UPDATE documents SET data=? WHERE id=?", encode(value), value.id);
  }
  removeDocument(id: string) {
    this.run("DELETE FROM documents WHERE id=?", id);
  }
  connections() {
    return this.rows("SELECT data FROM connections ORDER BY rowid").map((row) =>
      decode<Connection>(row.data),
    );
  }
  saveConnection(value: Connection, secret: Buffer) {
    this.run(
      "INSERT INTO connections VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,secret=excluded.secret",
      value.id,
      encode(value),
      secret,
    );
  }
  markGmailReconnectNeeded(value: Connection, secret: Buffer, reason: string) {
    return Boolean(
      this.run(
        "UPDATE connections SET data=? WHERE id=? AND secret=?",
        encode({ ...value, gmailReconnectReason: reason }),
        value.id,
        secret,
      ).changes,
    );
  }
  secret(id: string) {
    const row = this.row("SELECT secret FROM connections WHERE id=?", id);
    return row ? Buffer.from(row.secret as Uint8Array) : null;
  }
  startSearch(criteria: Preferences, results: SourceResult[], retry?: true) {
    return Number(
      this.run(
        "INSERT INTO searches(started,criteria,results,retry) VALUES (?,?,?,?)",
        now(),
        encode(criteria),
        encode(results),
        Number(!!retry),
      ).lastInsertRowid,
    );
  }
  searches() {
    return this.rows("SELECT * FROM searches ORDER BY id DESC LIMIT 30").map(
      this.readSearch,
    );
  }
  isCollecting() {
    return (
      this.row("SELECT finished FROM searches ORDER BY id DESC LIMIT 1")
        ?.finished === null
    );
  }
  lastFullSearch() {
    const row = this.row(
      "SELECT * FROM searches WHERE retry=0 ORDER BY id DESC LIMIT 1",
    );
    return row ? this.readSearch(row) : null;
  }
  lastSuccessfulSourceSearch(source: string, criteria?: Preferences) {
    const filters = criteria
      ? `AND json_extract(criteria,'$.occupations')=json(?)
         AND json_extract(criteria,'$.places')=json(?)`
      : "";
    const args = criteria
      ? [criteria.occupations, criteria.places].map((value) => encode(value))
      : [];
    const result = this.row(
      `SELECT started FROM searches
       WHERE finished IS NOT NULL AND EXISTS (
         SELECT 1 FROM json_each(results) WHERE json_extract(value,'$.source')=?
           AND json_extract(value,'$.state')='complete'
       ) ${filters} ORDER BY id DESC LIMIT 1`,
      source,
      ...args,
    );
    return result ? String(result.started) : undefined;
  }
  sourcePosting(source: string, externalId: string) {
    const row = this.row(
      "SELECT data FROM origins WHERE source=? AND external_id=?",
      source,
      externalId,
    );
    return row ? decode<Posting>(row.data) : undefined;
  }
  search(id: number) {
    const row = this.row("SELECT * FROM searches WHERE id=?", id);
    return row ? this.readSearch(row) : null;
  }
  private readSearch(row: Record<string, unknown>): SearchRun {
    return {
      id: Number(row.id),
      started: String(row.started),
      finished: row.finished ? String(row.finished) : null,
      criteria: decode(row.criteria),
      results: decode(row.results),
      ...(row.retry ? { retry: true as const } : {}),
    };
  }
  updateSearch(run: SearchRun) {
    this.run(
      "UPDATE searches SET finished=?,results=? WHERE id=?",
      run.finished,
      encode(run.results),
      run.id,
    );
  }
}
