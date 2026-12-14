import type { Preferences, Settings, SetupDrafts } from "../../shared/types.js";
import { ONBOARDING_COMPLETE, SETUP_STEP } from "../../shared/types.js";
import {
  defaultSettings,
  stellenwerkSource,
  xingSource,
} from "../features/settings/defaults.js";
import { employerSources } from "../../shared/employers.js";
import { normalizeResume, normalizeSections } from "../../shared/resume.js";
import { preferredOpportunityTypes } from "../../shared/opportunities.js";
import { normalizeFields } from "../../shared/occupations.js";
import { atsRequisition, jobKey } from "../features/jobs/job-identity.js";
import type { Store } from "./store.js";

export function migrateWorkspace(
  storage: Pick<
    Store,
    | "active"
    | "atomic"
    | "db"
    | "decide"
    | "enqueue"
    | "get"
    | "row"
    | "rows"
    | "run"
    | "saveSetupDraft"
    | "set"
    | "setupDrafts"
  >,
  now: () => string,
) {
  storage.db.exec(`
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
  if (storage.row("PRAGMA user_version")?.user_version === 0) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (settings) {
        const step = [0, 1, 6, 7, 8, 9][settings.step] ?? 0;
        storage.set("settings", { ...settings, step });
      }
      const browser = storage.get<boolean | null>("browser", null);
      if (typeof browser === "boolean")
        storage.set("browser", browser ? "ready" : "not-detected");
      storage.db.exec("PRAGMA user_version=1");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 1) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (settings && !settings.applyingModels) {
        const { models } = defaultSettings;
        storage.set("settings", {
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
      storage.db.exec("PRAGMA user_version=2");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 2) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (
        settings?.step === 0 &&
        settings.models.claude === "sonnet" &&
        settings.applyingModels.claude === "opus"
      ) {
        storage.set("settings", {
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
      storage.db.exec("PRAGMA user_version=3");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 3) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (settings && settings.setupStarted === undefined)
        storage.set("settings", { ...settings, setupStarted: true });
      storage.db.exec("PRAGMA user_version=4");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 4) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (settings) {
        const { profile } = settings;
        const masters = Object.fromEntries(
          Object.entries(profile.masters).map(([language, resume]) => [
            language,
            resume && normalizeResume(resume),
          ]),
        );
        storage.set("settings", {
          ...settings,
          profile: {
            ...profile,
            masters,
            library: normalizeSections(profile.library),
          },
        });
      }
      storage.db.exec("PRAGMA user_version=5");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 5) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (settings) {
        const profile = { ...settings.profile } as Settings["profile"] &
          Partial<Record<"rules" | "chat" | "tailoring", unknown>>;
        delete profile.rules;
        delete profile.chat;
        delete profile.tailoring;
        const step = [0, 1, 2, 3, 3, 3, 4, 5, 6, 7][settings.step] ?? 0;
        storage.set("settings", {
          ...settings,
          step,
          profile,
          tailoringModels: settings.models,
          inboxModels: settings.models,
        });
      }
      storage.run(
        "DELETE FROM kv WHERE key GLOB 'setup-session:*:rules:*' OR key GLOB 'setup-session:*:tailoring:*'",
      );
      storage.db.exec("PRAGMA user_version=6");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 6) {
    storage.atomic(() => {
      const settings = storage.get<
        (Omit<Settings, "cvModels"> & { cvModels?: unknown }) | null
      >("settings", null);
      if (settings && "cvModels" in settings) {
        delete settings.cvModels;
        storage.set("settings", settings);
      }
      storage.db.exec("PRAGMA user_version=7");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 7) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (settings) {
        const answers = { ...settings.answers } as Settings["answers"] &
          Partial<Record<"enrollment" | "authorization", unknown>>;
        delete answers.enrollment;
        delete answers.authorization;
        storage.set("settings", { ...settings, answers });
      }
      storage.db.exec("PRAGMA user_version=8");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 8) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (settings) {
        const answers = { ...settings.answers } as Settings["answers"] & {
          weeklyHours?: unknown;
        };
        delete answers.weeklyHours;
        storage.set("settings", { ...settings, answers });
      }
      storage.db.exec("PRAGMA user_version=9");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 9) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (settings) {
        const preferences = { ...settings.preferences } as Preferences & {
          opportunityRequired?: unknown;
        };
        delete preferences.opportunityRequired;
        storage.set("settings", { ...settings, preferences });
      }
      storage.run(
        `UPDATE jobs SET decision=json_set(decision, '$.verdict', 'Possible match',
          '$.reason', 'The posting lists a different opportunity type.')
        WHERE json_extract(decision, '$.method')='rules'
          AND json_extract(decision, '$.reason')='The opportunity type is outside your requirements.'`,
      );
      storage.db.exec("PRAGMA user_version=10");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 10) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (settings) {
        const preferences = settings.preferences;
        const opportunities = preferredOpportunityTypes(
          preferences.opportunities,
        );
        storage.set("settings", {
          ...settings,
          preferences: { ...preferences, opportunities },
        });
      }
      storage.db.exec("PRAGMA user_version=11");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 11) {
    storage.atomic(() => {
      const settings = storage.get<
        (Settings & { holidayRegion?: unknown }) | null
      >("settings", null);
      if (settings) {
        delete settings.holidayRegion;
        const { occupations, opportunities, places, intervalMinutes } =
          settings.preferences;
        storage.set("settings", {
          ...settings,
          preferences: {
            occupations,
            opportunities,
            places,
            intervalMinutes,
          },
        });
      }
      storage.run(
        `UPDATE jobs SET decision=json_set(decision, '$.verdict', 'Possible match',
          '$.reason', 'Review this posting against your current search preferences.')
        WHERE json_extract(decision, '$.method')='rules'
          AND json_extract(decision, '$.reason')='The published weekly hours are outside your range.'`,
      );
      storage.db.exec("PRAGMA user_version=12");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 12) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (settings) {
        const places = settings.preferences.places.map(
          ({ name, kind, state, modes }) => ({ name, kind, state, modes }),
        );
        storage.set("settings", {
          ...settings,
          preferences: { ...settings.preferences, places },
        });
      }
      storage.run(
        `UPDATE jobs SET decision=json_set(decision, '$.verdict', 'Possible match',
          '$.reason', 'This posting is outside your preferred locations or work modes.')
        WHERE json_extract(decision, '$.method')='rules'
          AND json_extract(decision, '$.reason')='The published location and work mode do not match a required place.'`,
      );
      storage.db.exec("PRAGMA user_version=13");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 13) {
    storage.atomic(() => {
      const addXing = (sources: Settings["sources"]) => [
        ...sources.filter(({ paid }) => !paid),
        xingSource,
        ...sources.filter(({ paid }) => paid),
      ];
      const settings = storage.get<Settings | null>("settings", null);
      if (
        settings?.sources &&
        !settings.sources.some(({ id }) => id === xingSource.id)
      )
        storage.set("settings", {
          ...settings,
          sources: addXing(settings.sources),
        });
      const { sources } = storage.setupDrafts();
      if (sources && !sources.some(({ id }) => id === xingSource.id))
        storage.saveSetupDraft({ sources: addXing(sources) });
      storage.db.exec("PRAGMA user_version=14");
    });
  }
  const fieldVersion = storage.row("PRAGMA user_version")?.user_version;
  if (fieldVersion === 14 || fieldVersion === 15) {
    storage.atomic(() => {
      const upgrade = (preferences: Preferences): Preferences => ({
        ...preferences,
        occupations: normalizeFields(preferences.occupations),
      });
      const settings = storage.get<Settings | null>("settings", null);
      if (settings)
        storage.set("settings", {
          ...settings,
          preferences: upgrade(settings.preferences),
        });
      const { search } = storage.setupDrafts();
      if (search)
        storage.saveSetupDraft({
          search: { ...search, preferences: upgrade(search.preferences) },
        });
      storage.db.exec("PRAGMA user_version=16");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 16) {
    storage.atomic(() => {
      if (
        !storage
          .rows("PRAGMA table_info(searches)")
          .some((column) => column.name === "retry")
      )
        storage.db.exec(
          "ALTER TABLE searches ADD COLUMN retry INTEGER NOT NULL DEFAULT 0",
        );
      storage.db.exec("PRAGMA user_version=17");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 17) {
    storage.atomic(() => {
      const addStellenwerk = (sources: Settings["sources"]) => [
        ...sources.filter(({ paid }) => !paid),
        stellenwerkSource,
        ...sources.filter(({ paid }) => paid),
      ];
      const hasStellenwerk = (sources: Settings["sources"]) =>
        sources.some(({ id }) => id === stellenwerkSource.id);
      const settings = storage.get<Settings | null>("settings", null);
      if (settings?.sources && !hasStellenwerk(settings.sources))
        storage.set("settings", {
          ...settings,
          sources: addStellenwerk(settings.sources),
        });
      const { sources } = storage.setupDrafts();
      if (sources && !hasStellenwerk(sources))
        storage.saveSetupDraft({ sources: addStellenwerk(sources) });
      storage.db.exec("PRAGMA user_version=18");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 18) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
      if (settings) {
        const applying = storage.setupDrafts().applying as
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
        storage.set("settings", { ...settings, step });
      }
      storage.db.exec("PRAGMA user_version=19");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 19) {
    storage.atomic(() => {
      const settings = storage.get<Settings | null>("settings", null);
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
        storage.set("settings", { ...settings, step });
      }
      storage.db.exec("PRAGMA user_version=20");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 20) {
    storage.atomic(() => {
      const suffix = " The posting lists a different opportunity type.";
      storage.run(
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
      for (const row of storage.rows(
        `SELECT id FROM jobs WHERE json_extract(decision, '$.method') = 'rules'
         AND json_extract(decision, '$.reason') = ?`,
        suffix.trim(),
      )) {
        storage.decide(Number(row.id), null);
        storage.enqueue("sorting", Number(row.id));
      }
      storage.db.exec("PRAGMA user_version=21");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 21) {
    storage.atomic(() => {
      const legacyError =
        "The subscription returned an invalid result twice. Review this item or retry it from Activity.";
      const failed = storage.rows(
        `SELECT t.id,t.job_id FROM tasks t JOIN jobs j ON j.id=t.job_id
         JOIN (SELECT job_id,max(id) AS latest FROM tasks WHERE lane='sorting' GROUP BY job_id) s ON s.latest=t.id
         WHERE t.state='failed' AND t.message=? AND j.decision IS NULL AND j.review=t.message`,
        legacyError,
      );
      for (const task of failed) {
        const jobId = Number(task.job_id);
        if (storage.active("sorting", jobId)) continue;
        storage.run(
          "UPDATE tasks SET state='queued',message='',available_at=? WHERE id=?",
          now(),
          Number(task.id),
        );
        storage.decide(jobId, null);
      }
      storage.db.exec("PRAGMA user_version=22");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 22) {
    storage.atomic(() => {
      storage.run(
        "UPDATE kv SET value=json_remove(value,'$.modelApi.monthlyCapCents') WHERE key='settings'",
      );
      storage.run(
        "UPDATE kv SET value=json_remove(value,'$.engine.caps') WHERE key='setup-drafts'",
      );
      storage.run(
        "UPDATE kv SET value=json_remove(value,'$.costNanos') WHERE key GLOB 'model-api-usage:*'",
      );
      storage.run(
        `UPDATE tasks SET state='queued', message='', available_at=?
         WHERE state='waiting' AND (
           message LIKE '% has reached the monthly Falcon spending cap for this request.'
           OR message LIKE '% is waiting for in-flight requests to finish.'
         )`,
        now(),
      );
      storage.db.exec("PRAGMA user_version=23");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 23) {
    storage.atomic(() => {
      storage.run(
        "UPDATE kv SET value=json_remove(value,'$.profile.pageLimit') WHERE key='settings'",
      );
      storage.db.exec("PRAGMA user_version=24");
    });
  }
  if (
    [24, 25].includes(Number(storage.row("PRAGMA user_version")?.user_version))
  ) {
    storage.atomic(() => {
      const addEmployers = (sources: Settings["sources"]) => [
        ...sources,
        ...employerSources.filter(
          (source) => !sources.some(({ id }) => id === source.id),
        ),
      ];
      const settings = storage.get<Settings | null>("settings", null);
      if (settings)
        storage.set("settings", {
          ...settings,
          sources: addEmployers(settings.sources),
        });
      const { sources } = storage.setupDrafts();
      if (sources) storage.saveSetupDraft({ sources: addEmployers(sources) });
      storage.db.exec("PRAGMA user_version=26");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 26) {
    storage.atomic(() => {
      const remaining = (sources: Settings["sources"]) =>
        sources.filter(({ id }) => id !== "uber" && id !== "servicenow");
      const settings = storage.get<Settings | null>("settings", null);
      if (settings) {
        storage.set("settings", {
          ...settings,
          sources: remaining(settings.sources),
        });
      }
      const { sources } = storage.setupDrafts();
      if (sources) storage.saveSetupDraft({ sources: remaining(sources) });
      storage.db.exec("PRAGMA user_version=27");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 27) {
    storage.atomic(() => {
      // Job keys no longer include places, gender tags or legal forms.
      for (const row of storage.rows(
        "SELECT id,json_extract(data,'$.company') AS company,json_extract(data,'$.title') AS title FROM jobs",
      ))
        storage.run(
          "UPDATE jobs SET fingerprint=? WHERE id=?",
          jobKey(String(row.company ?? ""), String(row.title ?? "")),
          Number(row.id),
        );
      storage.db.exec("PRAGMA user_version=28");
    });
  }
  if (storage.row("PRAGMA user_version")?.user_version === 28) {
    storage.atomic(() => {
      storage.db.exec("ALTER TABLE jobs ADD COLUMN requisition TEXT; CREATE INDEX jobs_requisition ON jobs(requisition) WHERE requisition IS NOT NULL;");
      for (const row of storage.rows("SELECT id, route, json_extract(data,'$.url') AS url FROM jobs")) {
        const requisition = atsRequisition(row.route ? String(row.route) : null) ??
          atsRequisition(row.url ? String(row.url) : null);
        if (requisition)
          storage.run("UPDATE jobs SET requisition=? WHERE id=?", requisition, Number(row.id));
      }
      storage.db.exec("PRAGMA user_version=29");
    });
  }
}
