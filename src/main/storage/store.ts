import { migrateWorkspace } from "./migrations.js";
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
} from "../../shared/types.js";
import { activityTaskPageSize } from "../../shared/types.js";
import { defaultSettings } from "../features/settings/defaults.js";
import { isEmployer } from "../../shared/employers.js";
import { createTitleRoleClassifier, sortingPriority } from "../../shared/role-relevance.js";
import { atsRequisition, jobKey, sameJob } from "../features/jobs/job-identity.js";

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
    migrateWorkspace(this, now);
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
  removeValue(key: string) {
    this.run("DELETE FROM kv WHERE key=?", key);
  }
  clearSetupState() {
    this.run(
      "DELETE FROM kv WHERE key IN ('setup-drafts', 'setup-attachment-drafts') OR key GLOB 'setup-secret:*'",
    );
  }
  clearSetupCredential(key: string, kind: string) {
    this.run("DELETE FROM kv WHERE key IN (?,?)", key, `setup-secret:${kind}`);
  }
  removeConnection(id: string) {
    this.run("DELETE FROM connections WHERE id=?", id);
  }
  hasOtherApplicationAtRoute(route: string, jobId: number) {
    const stored = this.row("SELECT requisition FROM jobs WHERE id=?", jobId)?.requisition;
    const requisition = atsRequisition(route) ?? (typeof stored === "string" ? stored : null);
    return Boolean(this.row(
      `SELECT applications.job_id FROM applications JOIN jobs ON jobs.id=applications.job_id
       WHERE (applications.route=? OR jobs.requisition=?) AND applications.job_id<>?`,
      route,
      requisition,
      jobId,
    ));
  }
  wakeWaitingTasks(at: string) {
    this.run("UPDATE tasks SET available_at=? WHERE state='waiting'", at);
  }
  hasSeenMail(account: string, messageId: string) {
    return Boolean(this.row(
      "SELECT message_id FROM mailbox_seen WHERE account=? AND message_id=?",
      account,
      messageId,
    ));
  }
  markMailSeen(account: string, messageId: string) {
    this.run("INSERT OR IGNORE INTO mailbox_seen VALUES (?,?)", account, messageId);
  }
  modelUsageByMonth(provider: string, month: string) {
    return this.rows(
      `SELECT json_extract(data,'$.model') AS model,
              SUM(json_extract(data,'$.usage.input')) AS input,
              SUM(json_extract(data,'$.usage.output')) AS output,
              SUM(json_extract(data,'$.usage.cached')) AS cached,
              SUM(json_extract(data,'$.usage.written')) AS written
       FROM sessions
       WHERE json_extract(data,'$.provider') = ?
         AND json_extract(data,'$.at') LIKE ?
       GROUP BY model`,
      provider,
      month + "-%",
    );
  }
  portalLoginHistory(portal: string) {
    return this.rows(
      "SELECT connection_id, verified_at, retry_after FROM portal_login_history WHERE portal=?",
      portal,
    );
  }
  readPortalAccount(portal: string) {
    return this.row("SELECT connection_id, state FROM portal_accounts WHERE portal=?", portal);
  }
  lastVerifiedPortalLogin(portal: string) {
    return this.row(
      "SELECT connection_id FROM portal_login_history WHERE portal=? AND verified_at IS NOT NULL ORDER BY verified_at DESC LIMIT 1",
      portal,
    );
  }
  writePortalLoginHistory(portal: string, verifiedAt: number | null, retryAfter: number, connectionId: string, preserveVerification: boolean) {
    this.run(`INSERT INTO portal_login_history (portal, connection_id, verified_at, retry_after)
     SELECT ?, id, ?, ? FROM connections WHERE id=? AND json_extract(data, '$.kind')='site'
     ON CONFLICT (portal, connection_id) DO UPDATE SET
       verified_at=CASE WHEN ? THEN portal_login_history.verified_at ELSE excluded.verified_at END,
       retry_after=excluded.retry_after`, portal, verifiedAt, retryAfter, connectionId, Number(preserveVerification));
  }
  writePortalAccount(portal: string, id: string | null, state: string) {
    this.run(
    `INSERT INTO portal_accounts (portal, connection_id, state)
     VALUES (?, (SELECT id FROM connections WHERE id=?), ?)
     ON CONFLICT (portal) DO UPDATE SET
       connection_id=excluded.connection_id, state=excluded.state`,
    portal,
    id,
    state,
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
    const requisition = atsRequisition(route) ?? atsRequisition(url);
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
    const sameRequisition = !origin && sameRoute === undefined && requisition
      ? this.rows("SELECT id FROM jobs WHERE requisition=? LIMIT 2", requisition)
      : [];
    const sameKey =
      !origin && sameRoute === undefined && !sameRequisition.length && fingerprint &&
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
    const id = Number(origin?.job_id ?? sameRoute ??
      (sameRequisition.length === 1 ? sameRequisition[0].id : undefined) ?? sameKey ?? 0);
    let jobId = id;
    const normalized = { ...posting, route, url };
    let completed = posting.complete && !id;
    if (!id) {
      jobId = Number(
        this.run(
          "INSERT INTO jobs(posted,first_seen,route,fingerprint,data,requisition) VALUES (?,?,?,?,?,?)",
          posting.postedAt,
          now(),
          route ?? url,
          fingerprint,
          encode(normalized),
          requisition ?? null,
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
          encode({
            ...normalized,
            route: route ?? current.route,
            availability: current.route === (route ?? current.route) &&
              current.url === normalized.url &&
              current.sourceUpdatedAt === normalized.sourceUpdatedAt
              ? current.availability : undefined,
          }),
          id,
        );
        if (
          posting.complete && current.decision && current.decision.method !== "user" &&
          (current.title !== posting.title || current.description !== posting.description) &&
          !this.application(id)
        ) {
          this.decide(id, null);
          completed = true;
        }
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
    if (requisition)
      this.run("UPDATE jobs SET requisition=? WHERE id=? AND requisition IS NULL", requisition, jobId);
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
  recordAvailability(posting: Job, status: NonNullable<Posting["availability"]>["status"]) {
    const current = this.job(posting.id);
    if (posting.route !== current.route || posting.url !== current.url ||
      posting.sourceUpdatedAt !== current.sourceUpdatedAt) return;
    if (status === "unverified" && current.availability?.status === "closed") return;
    this.summaries.delete(posting.id);
    this.run(
      "UPDATE jobs SET data=json_set(data,'$.availability',json(?)) WHERE id=?",
      encode({ status, checkedAt: now() }),
      posting.id,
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
    const at = Date.now();
    const classify = createTitleRoleClassifier(this.settings().preferences);
    return this.atomic(() => {
      const candidates = this.rows(
        `SELECT job.id, job.posted, json_extract(job.data, '$.title') AS title FROM jobs job
       WHERE job.decision IS NULL AND (job.review IS NULL OR job.review = '')
         AND json_extract(job.data, '$.complete') = 1
         AND length(trim(json_extract(job.data, '$.description'))) > 0
         AND COALESCE(json_extract(job.data, '$.availability.status'), '')<>'closed'
         AND (json_extract(job.data, '$.validThrough') IS NULL OR json_extract(job.data, '$.validThrough')>?)
         AND job.id NOT IN (SELECT job_id FROM tasks WHERE lane = 'sorting')`,
        new Date(at).toISOString(),
      );
      let queued = 0;
      for (const candidate of candidates) {
        const job = { title: String(candidate.title ?? ""), postedAt: candidate.posted ? String(candidate.posted) : null };
        if (this.enqueue("sorting", Number(candidate.id), {
          sortingPriority: sortingPriority(job, classify, at),
        })) queued++;
      }
      return queued;
    });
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
  retrySortingGroup(group: ActivityTaskGroupKey, at = now()) {
    if (group.lane !== "sorting") return 0;
    const filter = "runId" in group ? `${taskRun}=?` : `${taskRun} IS NULL AND ${taskDay}=?`;
    return this.run(
      `INSERT OR IGNORE INTO tasks(lane,job_id,state,payload,message,available_at)
       SELECT 'sorting', tasks.job_id, 'queued', tasks.payload, '', ?
       FROM tasks JOIN jobs ON jobs.id=tasks.job_id
       WHERE tasks.lane='sorting' AND tasks.state='failed' AND ${filter}
         AND COALESCE(json_extract(jobs.decision,'$.method'),'')<>'user'
         AND COALESCE(json_extract(jobs.data,'$.availability.status'),'')<>'closed'
         AND (json_extract(jobs.data,'$.validThrough') IS NULL OR json_extract(jobs.data,'$.validThrough')>?)
         AND tasks.id=(SELECT MAX(t.id) FROM tasks AS t WHERE t.lane='sorting' AND t.job_id=tasks.job_id)`,
      at,
      "runId" in group ? group.runId : group.day,
      at,
    ).changes;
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
        lane === "sorting"
          ? `SELECT * FROM tasks WHERE lane=? AND state IN ('queued','waiting') AND available_at<=?
             ORDER BY COALESCE(json_extract(payload,'$.sortingPriority'),1)
               + (julianday(?) - julianday(available_at)) * 2 DESC, id LIMIT 1`
          : "SELECT * FROM tasks WHERE lane=? AND state IN ('queued','waiting') AND available_at<=? ORDER BY id LIMIT 1",
        lane,
        at,
        ...(lane === "sorting" ? [at] : []),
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
    const previous = this.application(value.jobId);
    const firstInterviewAt = previous?.firstInterviewAt ?? value.firstInterviewAt ??
      (value.state === "interview" ? now() : undefined);
    const firstOfferAt = previous?.firstOfferAt ?? value.firstOfferAt ??
      (value.state === "offer" ? now() : undefined);
    this.run(
      "INSERT INTO applications VALUES (?,?,?) ON CONFLICT(job_id) DO UPDATE SET route=excluded.route,data=excluded.data",
      value.jobId,
      value.route,
      encode({ ...value, firstInterviewAt, firstOfferAt }),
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
  startSearch(criteria: SearchRun["criteria"], results: SourceResult[], retry?: true) {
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
       WHERE finished IS NOT NULL AND json_extract(criteria,'$.deep') IS NULL AND EXISTS (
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
