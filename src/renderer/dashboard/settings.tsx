import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  RefreshCw,
  Upload,
  Plus,
  Trash2,
} from "lucide-react";
import { DOCUMENT_KINDS, kindLabel } from "../../shared/documents";
import { MAX_CONCURRENT_JOBS } from "../../shared/types";
import type { DocumentRecord, Settings, Snapshot } from "../../shared/types";
import { Dropdown } from "../dropdown";
import { modelChoices, selectedModels } from "../model-choices";
import { MasterEditor } from "../settings";
import {
  authLabels,
  authState,
  BrowserStatusView,
  providers,
} from "../setup-connections";
import {
  LiveAnswers,
  LiveInbox,
  LiveSearch,
  LiveSources,
  setupFormId,
} from "../setup/live-forms";
import {
  CredentialInput,
  Notice,
  Section,
  Stepper,
  Switch,
} from "../setup/steps";
import { date, languageName, SaveActions, SaveButton, SaveReveal } from "../ui";
import { isActive, laneLabels } from "./live";
import { cx, useDash, type SettingsTab } from "./state";

const groups: {
  label: string;
  connections?: true;
  tabs: { id: SettingsTab; label: string; title: string; note: string }[];
}[] = [
  {
    label: "Search",
    tabs: [
      {
        id: "search",
        label: "Places and fields",
        title: "Places and fields",
        note: "Where Falcon looks, in your order, and which kinds of jobs it collects.",
      },
      {
        id: "sources",
        label: "Job sources",
        title: "Job sources",
        note: "The job boards Falcon searches every hour, and the paid ones through Apify.",
      },
      {
        id: "answers",
        label: "Application answers",
        title: "Application answers",
        note: "The answers Falcon reuses when an application form asks for them.",
      },
    ],
  },
  {
    label: "Documents",
    tabs: [
      {
        id: "documents",
        label: "CV and documents",
        title: "CV and documents",
        note: "Your original files and the CV details Falcon tailors from.",
      },
    ],
  },
  {
    label: "Connections",
    connections: true,
    tabs: [
      {
        id: "ai",
        label: "AI Integration",
        title: "AI Integration",
        note: "Falcon uses your own Codex or Claude subscription to sort, tailor and apply.",
      },
      {
        id: "browser",
        label: "BrowserOS Neo",
        title: "BrowserOS Neo",
        note: "Falcon opens and fills application pages in BrowserOS Neo.",
      },
      {
        id: "gmail",
        label: "Gmail",
        title: "Gmail",
        note: "Falcon reads replies to your applications. It never sends, deletes or changes mail.",
      },
      {
        id: "apify",
        label: "Apify",
        title: "Apify",
        note: "Falcon uses your Apify token to collect postings from LinkedIn, Indeed and StepStone.",
      },
      {
        id: "jev",
        label: "Jev",
        title: "Jev by TypeSafe",
        note: "An optional fast model for sorting jobs and matching emails.",
      },
      {
        id: "sites",
        label: "Logins",
        title: "Saved logins",
        note: "If a new portal requires an account, Falcon registers with your first saved login. It remembers the login that worked for each portal.",
      },
    ],
  },
  {
    label: "App",
    tabs: [
      {
        id: "background",
        label: "Background work",
        title: "Background work",
        note: "Pause any part of Falcon, and choose whether it starts with Windows.",
      },
    ],
  },
];
const formTabs: SettingsTab[] = ["search", "sources", "answers"];
const aiFormId = "ai-integration-form";

export function SettingsScreen({
  connections = false,
}: {
  connections?: boolean;
}) {
  const { data, run, go, settingsTab, error } = useDash();
  const [selected, setSelected] = useState(settingsTab);
  const [aiDraft, setAiDraft] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const timeout = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timeout.current), []);
  const visibleGroups = groups.filter(
    (group) => !!group.connections === connections,
  );
  const tabs = visibleGroups.flatMap((group) => group.tabs);
  const current = tabs.find((item) => item.id === selected) ?? tabs[0];
  const tab = current.id;
  const title = connections ? "Connections" : "Settings";
  const props = { data, run };
  const status = (id: SettingsTab) => connectionState(id, data);
  const aiChanged =
    aiDraft !== null && hasAiChanges(data.settings, aiDraft, data.providers);
  async function onSave(patch: Partial<Settings>) {
    if (saving || (tab === "ai" && !aiChanged)) return;
    setSaving(true);
    window.clearTimeout(timeout.current);
    try {
      if (await run({ type: "settings", patch })) {
        if (tab === "ai")
          setAiDraft((draft) => (draft === aiDraft ? null : draft));
        else setFormDirty(false);
        setSaved(true);
        timeout.current = window.setTimeout(() => setSaved(false), 1100);
      }
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className={cx("db-page", connections && "db-connections")}>
      <header className="db-head">
        <div>
          <h1>{title}</h1>
          <p>
            {connections
              ? "Manage the services Falcon uses to search, apply and follow replies."
              : "Manage your search, documents and background work."}
          </p>
        </div>
      </header>
      <div className="db-settings">
        <nav className="db-subnav" aria-label={title}>
          {visibleGroups.map((group) => (
            <div key={group.label} className="db-subnav-group">
              {!connections && <h2>{group.label}</h2>}
              {group.tabs.map((item) => {
                const state = status(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={tab === item.id ? "page" : undefined}
                    onClick={() => {
                      if (item.id !== tab) {
                        setAiDraft(null);
                        setFormDirty(false);
                        setSaved(false);
                      }
                      setSaved(false);
                      setSelected(item.id);
                    }}
                  >
                    <span>{item.label}</span>
                    {state && (
                      <i
                        className={cx("db-subnav-dot", `is-${state}`)}
                        aria-hidden="true"
                        title={
                          state === "ok"
                            ? item.id === "apify"
                              ? "Token saved"
                              : "Connected"
                            : state === "problem"
                              ? "Needs attention"
                              : "Not set up"
                        }
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <section
          className="db-panel db-settings-body"
          aria-labelledby="settings-title"
        >
          <header
            className={cx("db-settings-head", tab === "ai" && "db-ai-head")}
          >
            <h2 id="settings-title">{current.title}</h2>
            <SaveReveal show={tab === "ai" && (aiChanged || saving || saved)}>
              <SaveButton
                type="submit"
                form={aiFormId}
                className="sp-primary sp-small"
                disabled={saving || !aiChanged}
                saving={saving}
              >
                {saving
                  ? "Saving…"
                  : saved && !aiChanged
                    ? "Saved"
                    : "Save changes"}
              </SaveButton>
            </SaveReveal>
            <p>{current.note}</p>
          </header>
          <div
            className="db-settings-content"
            key={tab}
            onInputCapture={() => {
              if (formTabs.includes(tab)) setFormDirty(true);
            }}
            onClickCapture={(event) => {
              const control = (event.target as HTMLElement).closest(
                'button:not([type="submit"]), [role="switch"], [role="option"], input[type="checkbox"], input[type="radio"]',
              );
              if (control && formTabs.includes(tab)) setFormDirty(true);
            }}
            tabIndex={connections ? 0 : undefined}
          >
            {tab === "search" && <LiveSearch {...props} onSave={onSave} />}
            {tab === "sources" && (
              <LiveSources
                {...props}
                onSave={onSave}
                onManageApify={() => go("connections", "apify")}
              />
            )}
            {tab === "answers" && <LiveAnswers {...props} onSave={onSave} />}
            {tab === "documents" && <DocumentSettings />}
            {tab === "ai" && (
              <AiSettings
                form={aiDraft ?? data.settings}
                onSave={onSave}
                onChange={(next) =>
                  setAiDraft(
                    hasAiChanges(data.settings, next, data.providers)
                      ? next
                      : null,
                  )
                }
              />
            )}
            {tab === "browser" && <BrowserSettings />}
            {tab === "gmail" && <LiveInbox {...props} error={error} />}
            {tab === "apify" && <ApifySettings />}
            {tab === "jev" && <JevSettings />}
            {tab === "sites" && <SiteLogins />}
            {tab === "background" && <BackgroundSettings />}
          </div>
          <SaveReveal
            show={formTabs.includes(tab) && (formDirty || saving || saved)}
          >
            <SaveActions>
              <SaveButton
                type="submit"
                form={setupFormId}
                className="sp-primary sp-small"
                disabled={saving || (!formDirty && saved)}
                saving={saving}
              >
                {saving
                  ? "Saving…"
                  : saved && !formDirty
                    ? "Saved"
                    : "Save changes"}
              </SaveButton>
            </SaveActions>
          </SaveReveal>
        </section>
      </div>
    </div>
  );
}

function connectionState(
  id: SettingsTab,
  data: ReturnType<typeof useDash>["data"],
): "ok" | "problem" | "off" | null {
  if (id === "gmail") {
    const inboxes = data.connections.filter(({ kind }) => kind === "gmail");
    if (!inboxes.length) return "off";
    return inboxes.some(({ gmailReconnectReason }) => gmailReconnectReason)
      ? "problem"
      : "ok";
  }
  if (id === "ai") {
    const detection = data.providers[data.settings.provider];
    if (!detection) return null;
    return authState(detection) === "subscription" ? "ok" : "problem";
  }
  if (id === "browser")
    return data.browser === null
      ? null
      : data.browser === "ready"
        ? "ok"
        : "problem";
  if (id === "jev")
    return data.connections.some(({ kind }) => kind === "typesafe")
      ? "ok"
      : "off";
  if (id === "apify")
    return data.connections.some(({ kind }) => kind === "apify") ? "ok" : "off";
  return null;
}

const queueLimits = [
  { field: "concurrency", label: "Jobs sorted at once" },
  { field: "tailoringConcurrency", label: "Jobs tailored at once" },
  { field: "applyingConcurrency", label: "Applications at once" },
] as const;

function hasAiChanges(
  saved: Settings,
  draft: Settings,
  providers: Snapshot["providers"],
) {
  return (
    saved.provider !== draft.provider ||
    saved.contextChars !== draft.contextChars ||
    queueLimits.some(({ field }) => saved[field] !== draft[field]) ||
    (["codex", "claude"] as const).some((provider) => {
      const savedModels = modelChoices(
        { ...saved, provider },
        providers[provider],
      );
      const draftModels = modelChoices(
        { ...draft, provider },
        providers[provider],
      );
      return draftModels.some(
        ({ value }, index) => value !== savedModels[index].value,
      );
    })
  );
}

function AiSettings({
  form,
  onSave,
  onChange: change,
}: {
  form: Settings;
  onSave: (patch: Partial<Settings>) => Promise<void>;
  onChange: (form: Settings) => void;
}) {
  const { data, run } = useDash();
  const [checking, setChecking] = useState(false);
  const hints = useId();
  const provider = form.provider;
  const detection = data.providers[provider];
  const auth = authState(detection);
  const ready = auth === "subscription";
  const models = modelChoices(form, detection);
  const chosen = providers[provider];
  const total = queueLimits.reduce((sum, { field }) => sum + form[field], 0);
  async function recheck() {
    setChecking(true);
    try {
      await run({ type: "detect" });
    } finally {
      setChecking(false);
    }
  }
  return (
    <form
      id={aiFormId}
      className="sp-stack"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({
          provider,
          ...selectedModels(form, models),
          concurrency: form.concurrency,
          tailoringConcurrency: form.tailoringConcurrency,
          applyingConcurrency: form.applyingConcurrency,
          contextChars: form.contextChars,
        });
      }}
    >
      <Section
        title="Subscription"
        action={
          <button
            type="button"
            className="sp-ghost sp-compact-action"
            disabled={checking}
            onClick={() => void recheck()}
          >
            <RefreshCw
              size={13}
              className={checking ? "sp-spin" : undefined}
              aria-hidden="true"
            />
            {checking ? "Checking…" : "Check again"}
          </button>
        }
      >
        <div className="sp-tiles" role="radiogroup" aria-label="Subscription">
          {(["codex", "claude"] as const).map((key) => {
            const state = authState(data.providers[key]);
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={provider === key}
                className={cx(
                  "sp-tile",
                  state !== "subscription" && "is-unready",
                )}
                onClick={() => change({ ...form, provider: key })}
              >
                <span className="sp-tile-mark">
                  {provider === key && (
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  )}
                </span>
                <strong>{providers[key].name}</strong>
                <small>
                  <i
                    className={`sp-status is-${state === "other" ? "api-key" : state}`}
                  />
                  {checking
                    ? "Checking"
                    : state === "subscription"
                      ? `Signed in with ${providers[key].account}`
                      : authLabels[state]}
                </small>
              </button>
            );
          })}
        </div>
        {!ready && !checking && auth !== "pending" && (
          <Notice
            tone={auth === "missing" ? "warn" : "error"}
            title={`${chosen.name} · ${authLabels[auth]}`}
            action={
              auth === "missing" ? (
                <button
                  type="button"
                  className="sp-quiet"
                  onClick={() =>
                    void run({ type: "provider-install", provider })
                  }
                >
                  <ExternalLink size={14} aria-hidden="true" /> How to install
                </button>
              ) : undefined
            }
          >
            {auth === "missing" ? (
              "Install it, sign in with your subscription, then check again."
            ) : auth === "unknown" ? (
              "Check again to confirm your subscription sign-in."
            ) : (
              <>
                Run <code>{chosen.login}</code> in a terminal and sign in with{" "}
                {chosen.account}, then check again.
              </>
            )}
          </Notice>
        )}
      </Section>
      <Section
        title="Models"
        note="Each job uses a model per task. Smaller models are faster and use less of your limit."
      >
        <div className="sp-pair">
          {models.map(({ key, label, hint, value, options, placeholder }) => (
            <div className="sp-field" key={key}>
              <span className="sp-field-label">{label}</span>
              <Dropdown
                appearance="setup"
                label={`${label} model`}
                descriptionId={`${hints}-${key}`}
                value={value}
                options={ready && !checking ? options : []}
                placeholder={ready ? placeholder : "Choose a model"}
                onChange={(value) =>
                  change({
                    ...form,
                    [key]: { ...form[key], [provider]: value },
                  })
                }
              />
              <small id={`${hints}-${key}`}>
                {ready ? hint : "Sign in to choose a model."}
              </small>
            </div>
          ))}
        </div>
      </Section>
      <Section
        title="Limits"
        note={
          <span aria-live="polite">
            Up to <strong>{total} jobs at once</strong> across sorting,
            tailoring and applying.
          </span>
        }
      >
        <div className="db-ai-limits">
          {queueLimits.map(({ field, label }) => (
            <div className="sp-field" key={field}>
              <span className="sp-field-label">{label}</span>
              <Stepper
                value={form[field]}
                onChange={(value) => change({ ...form, [field]: value })}
                min={1}
                max={MAX_CONCURRENT_JOBS}
                unit={form[field] === 1 ? "job" : "jobs"}
                label={label}
              />
            </div>
          ))}
        </div>
        <div className="sp-field">
          <span className="sp-field-label">Maximum request length</span>
          <Stepper
            value={form.contextChars}
            onChange={(contextChars) => change({ ...form, contextChars })}
            min={10_000}
            max={2_000_000}
            step={10_000}
            unit="characters"
            label="Maximum request length"
          />
          <small>Falcon flags requests that exceed this limit.</small>
        </div>
      </Section>
    </form>
  );
}

/* Browser */
function BrowserSettings() {
  const { data, run } = useDash();
  const [checking, setChecking] = useState(false);
  return (
    <BrowserStatusView
      state={data.browser}
      checking={checking}
      recheck={async () => {
        setChecking(true);
        try {
          await run({ type: "detect-browser" });
        } finally {
          setChecking(false);
        }
      }}
      download={() => void run({ type: "browser-download" })}
    />
  );
}

/* A saved token shown as dots; the eye reads it from the secret store on demand. */
function SavedToken({
  id,
  label,
  trailing,
}: {
  id: string;
  label: string;
  trailing?: ReactNode;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const action = `${visible ? "Hide" : "Show"} ${label}`;
  return (
    <div className="sp-field db-saved-token">
      <span className="sp-field-label">{label}</span>
      <div className="db-saved-token-row">
        <div className="sp-credential-input">
          <input
            className="sp-input"
            type={visible ? "text" : "password"}
            value={visible && token !== null ? token : "••••••••••••••••••••"}
            readOnly
            aria-label={label}
            spellCheck={false}
          />
          <button
            type="button"
            className="sp-icon sp-credential-visibility"
            aria-label={action}
            title={action}
            onClick={async () => {
              if (visible) {
                setVisible(false);
                return;
              }
              if (token === null) {
                try {
                  setToken(await window.falcon.connectionSecret(id));
                  setFailed(false);
                } catch {
                  setFailed(true);
                  return;
                }
              }
              setVisible(true);
            }}
          >
            {visible ? (
              <EyeOff size={17} aria-hidden="true" />
            ) : (
              <Eye size={17} aria-hidden="true" />
            )}
          </button>
        </div>
        {trailing}
      </div>
      <small>
        {failed
          ? "The token could not be read from the system’s secret store."
          : "Saved in your system’s secret store."}
      </small>
    </div>
  );
}

/* A token or key that is not saved yet: the same layout as SavedToken. */
function TokenEntry({
  label,
  value,
  onChange,
  busy,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  busy: boolean;
}) {
  return (
    <div className="sp-field db-saved-token">
      <span className="sp-field-label">{label}</span>
      <div className="db-saved-token-row">
        <CredentialInput
          label={label}
          placeholder={`Paste your ${label}`}
          value={value}
          onChange={onChange}
        />
        <SaveButton
          type="submit"
          className="sp-primary sp-small"
          disabled={busy || !value.trim()}
          saving={busy}
        >
          Save
        </SaveButton>
      </div>
      <small>Falcon keeps it in your system’s secret store.</small>
    </div>
  );
}

function ApifySettings() {
  const { data, go, run } = useDash();
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const connection = data.connections.find(({ kind }) => kind === "apify");
  return (
    <div className="sp-stack">
      <Section title="API token">
        {connection ? (
          <SavedToken
            id={connection.id}
            label="Apify token"
            trailing={
              <button
                type="button"
                className="sp-ghost sp-compact-action"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await run({ type: "disconnect", id: connection.id });
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Remove token
              </button>
            }
          />
        ) : (
          <form
            className="sp-stack"
            onSubmit={async (event) => {
              event.preventDefault();
              const secret = token.trim();
              if (!secret || busy) return;
              setBusy(true);
              try {
                if (
                  await run({
                    type: "connection",
                    kind: "apify",
                    label: "Apify",
                    secret,
                  })
                )
                  setToken("");
              } finally {
                setBusy(false);
              }
            }}
          >
            <TokenEntry
              label="Apify token"
              value={token}
              onChange={setToken}
              busy={busy}
            />
          </form>
        )}
      </Section>
      <div className="sp-actions sp-actions-start">
        <button
          type="button"
          className="sp-ghost sp-compact-action"
          onClick={() => go("settings", "sources")}
        >
          Manage job sources and budgets
        </button>
      </div>
    </div>
  );
}

/* Jev */
function JevSettings() {
  const { data, run } = useDash();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const connected = data.connections.some(({ kind }) => kind === "typesafe");
  const enabled = data.settings.jev ?? { sorting: false, inbox: false };
  const subscription =
    data.settings.provider === "claude" ? "Claude Code" : "Codex";
  return (
    <div className="sp-stack">
      <Section
        title="API key"
        note="Sorting sends posting and CV details to TypeSafe. Inbox matching sends the emails that look like replies to an application."
      >
        {connected ? (
          <SavedToken
            id="typesafe"
            label="TypeSafe API key"
            trailing={
              <button
                type="button"
                className="sp-ghost sp-compact-action"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await run({ type: "disconnect", id: "typesafe" });
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Remove key
              </button>
            }
          />
        ) : (
          <form
            className="sp-stack"
            onSubmit={async (event) => {
              event.preventDefault();
              const secret = key.trim();
              if (!secret || busy) return;
              setBusy(true);
              if (
                await run({
                  type: "connection",
                  kind: "typesafe",
                  label: "TypeSafe",
                  secret,
                })
              )
                setKey("");
              setBusy(false);
            }}
          >
            <TokenEntry
              label="TypeSafe API key"
              value={key}
              onChange={setKey}
              busy={busy}
            />
          </form>
        )}
      </Section>
      <Section
        title="Use Jev instead of your subscription"
        note={`Each switch moves one task from your ${subscription} subscription to Jev. Turn it off to hand the task back.`}
      >
        <ul className="sp-list">
          {(
            [
              [
                "sorting",
                "Sorting jobs",
                `Jev decides how well each posting fits, instead of ${subscription}. Postings and your CV details go to TypeSafe.`,
              ],
              [
                "inbox",
                "Matching emails",
                `Jev links replies to the right application, instead of ${subscription}. Emails that look like replies go to TypeSafe.`,
              ],
            ] as const
          ).map(([task, label, hint]) => (
            <li key={task}>
              <span>
                <strong>{label}</strong>
                <small>{connected ? hint : "Save an API key first."}</small>
              </span>
              <Switch
                on={connected && enabled[task]}
                disabled={!connected || busy}
                label={label}
                onChange={async (on) => {
                  setBusy(true);
                  await run({
                    type: "settings",
                    patch: { jev: { ...enabled, [task]: on } },
                  });
                  setBusy(false);
                }}
              />
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

/* Career site logins: one row per email and password. A new row has Add;
   once saved it shows the email and dots, and Add becomes Remove. */
type LoginDraft = { id: number; email: string; password: string };
let nextLoginRow = 1;
const emptyLogin = (): LoginDraft => ({
  id: nextLoginRow++,
  email: "",
  password: "",
});

function SiteLogins() {
  const { data, run } = useDash();
  const logins = data.connections.filter(({ kind }) => kind === "site");
  const [drafts, setDrafts] = useState<LoginDraft[]>(() =>
    logins.length ? [] : [emptyLogin()],
  );
  const [busy, setBusy] = useState<string | number | null>(null);
  const edit = (id: number, change: Partial<LoginDraft>) =>
    setDrafts((rows) =>
      rows.map((row) => (row.id === id ? { ...row, ...change } : row)),
    );
  return (
    <div className="sp-stack">
      <ul className="db-logins">
        {logins.map((login) => (
          <li key={login.id} className="db-login">
            <input
              className="sp-input"
              value={login.identity ?? login.label}
              readOnly
              aria-label="Email"
            />
            <div className="sp-credential-input">
              <input
                className="sp-input"
                type="password"
                value="••••••••••••"
                readOnly
                aria-label="Password"
              />
            </div>
            <button
              type="button"
              className="db-login-remove"
              disabled={busy !== null}
              onClick={async () => {
                setBusy(login.id);
                try {
                  await run({ type: "disconnect", id: login.id });
                } finally {
                  setBusy(null);
                }
              }}
            >
              <Trash2 size={14} aria-hidden="true" /> Remove
            </button>
          </li>
        ))}
        {drafts.map((draft) => (
          <li key={draft.id} className="db-login">
            <input
              className="sp-input"
              type="email"
              placeholder="Email"
              aria-label="Email"
              autoComplete="off"
              value={draft.email}
              onChange={(event) =>
                edit(draft.id, { email: event.target.value })
              }
            />
            <CredentialInput
              label="Password"
              placeholder="Password"
              value={draft.password}
              onChange={(password) => edit(draft.id, { password })}
            />
            <SaveButton
              type="button"
              className="sp-primary sp-small db-login-add"
              disabled={
                busy !== null || !draft.email.trim() || !draft.password.trim()
              }
              saving={busy === draft.id}
              onClick={async () => {
                setBusy(draft.id);
                try {
                  if (
                    await run({
                      type: "save-portal-login",
                      label: "",
                      identity: draft.email.trim(),
                      secret: draft.password,
                    })
                  )
                    setDrafts((rows) =>
                      rows.filter(({ id }) => id !== draft.id),
                    );
                } finally {
                  setBusy(null);
                }
              }}
            >
              Add
            </SaveButton>
          </li>
        ))}
      </ul>
      <div className="db-logins-foot">
        <button
          type="button"
          className="sp-ghost sp-compact-action"
          onClick={() => setDrafts((rows) => [...rows, emptyLogin()])}
        >
          <Plus size={14} aria-hidden="true" /> Add login
        </button>
        <small>Passwords stay in your system’s secret store.</small>
      </div>
    </div>
  );
}

/* Background work */
function BackgroundSettings() {
  const { data, run } = useDash();
  return (
    <div className="sp-stack">
      <Section title="Running in the background">
        <ul className="sp-list">
          {(Object.keys(laneLabels) as (keyof typeof laneLabels)[]).map(
            (lane) => {
              const tasks = data.queues.filter(
                (task) => task.lane === lane && isActive(task),
              );
              const running = tasks.filter(
                (task) => task.state === "running",
              ).length;
              const paused = data.paused[lane];
              return (
                <li key={lane}>
                  <span>
                    <strong>{laneLabels[lane]}</strong>
                    <small>
                      {paused
                        ? "Paused"
                        : `${running} running · ${tasks.length - running} waiting`}
                    </small>
                  </span>
                  <Switch
                    on={!paused}
                    label={laneLabels[lane]}
                    onChange={(on) =>
                      void run({ type: "pause", lane, paused: !on })
                    }
                  />
                </li>
              );
            },
          )}
        </ul>
      </Section>
      {data.launchAtLogin !== undefined && (
        <Section title="Startup">
          <ul className="sp-list">
            <li>
              <span>
                <strong>Start with Windows</strong>
                <small>Open Falcon in the tray when you sign in.</small>
              </span>
              <Switch
                on={data.launchAtLogin}
                label="Start with Windows"
                onChange={(enabled) =>
                  void run({ type: "launch-at-login", enabled })
                }
              />
            </li>
          </ul>
        </Section>
      )}
    </div>
  );
}

/* CV and documents */
function DocumentSettings() {
  const { data, run } = useDash();
  const profile = data.settings.profile;
  const [kind, setKind] = useState<DocumentRecord["kind"]>("cv");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const original = profile.originalLanguage;
  const second = original === "en" ? "de" : "en";
  const resumes = [profile.masters[original], profile.masters[second]].filter(
    (resume) => resume !== undefined,
  );
  return (
    <div className="sp-stack">
      <Section
        title="Original files"
        note="Falcon attaches these when an employer asks for that kind of document."
      >
        {data.documents.length > 0 && (
          <ul className="sp-list">
            {data.documents.map((item) => (
              <li key={item.id}>
                <span className="db-doc-name">
                  <FileText size={16} aria-hidden="true" />
                  <span>
                    <strong>{item.filename}</strong>
                    <small>
                      {kindLabel(item.kind)} · {date(item.imported)}
                      {item.id === profile.source && " · Falcon uses this CV"}
                    </small>
                  </span>
                </span>
                <div className="sp-language-actions">
                  {item.kind === "cv" && item.id !== profile.source && (
                    <button
                      type="button"
                      className="sp-ghost sp-compact-action"
                      disabled={!!busy}
                      onClick={async () => {
                        setBusy("analyze");
                        await run({ type: "extract", id: item.id });
                        setBusy("");
                      }}
                    >
                      Use this CV
                    </button>
                  )}
                  <button
                    type="button"
                    className="sp-ghost sp-compact-action"
                    onClick={() =>
                      void run({
                        type: "open-file",
                        group: "originals",
                        id: item.id,
                      })
                    }
                  >
                    Open
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="db-doc-upload">
          <div className="sp-field">
            <span className="sp-field-label">Add a file</span>
            <Dropdown
              appearance="setup"
              label="Document type"
              value={kind}
              options={[...DOCUMENT_KINDS]}
              onChange={setKind}
            />
          </div>
          <button
            type="button"
            className="sp-primary sp-small"
            disabled={!!busy}
            onClick={async () => {
              setBusy("upload");
              const added = await run({ type: "import", kind });
              if (added && kind === "cv") {
                setBusy("analyze");
                await run({ type: "extract" });
              }
              setBusy("");
            }}
          >
            <Upload size={15} aria-hidden="true" /> Upload PDF
          </button>
        </div>
        {busy === "analyze" && <Working>Reading your CV…</Working>}
      </Section>
      <Section
        title="CV details"
        note="Falcon tailors every application from these. Saving confirms them."
      >
        {!resumes.length ? (
          <p className="sp-legend">
            Upload your CV as a PDF. Falcon reads it right away.
          </p>
        ) : (
          resumes.map((resume) => (
            <div key={resume.language + JSON.stringify(resume)}>
              <MasterEditor
                value={resume}
                approved={Boolean(profile.approved[resume.language])}
                reviewTitle={`${languageName[resume.language]} CV${
                  profile.approved[resume.language] ? " · confirmed" : ""
                }`}
                disabled={!!busy}
                onSave={async (value, approved) => {
                  setMessage("");
                  if (
                    await run({ type: "save-master", resume: value, approved })
                  ) {
                    setMessage(
                      `${languageName[value.language]} CV details saved.`,
                    );
                    if (approved && value.language === original) {
                      setBusy("translate");
                      await run({ type: "translate" });
                      setBusy("");
                    }
                  }
                }}
              />
            </div>
          ))
        )}
        {profile.approved[original] &&
          !profile.masters[second] &&
          busy !== "translate" && (
            <div className="sp-actions sp-actions-start">
              <button
                type="button"
                className="sp-ghost sp-compact-action"
                disabled={!!busy}
                onClick={async () => {
                  setBusy("translate");
                  await run({ type: "translate" });
                  setBusy("");
                }}
              >
                Translate to {languageName[second]}
              </button>
            </div>
          )}
        {busy === "translate" && (
          <Working>Translating your CV into {languageName[second]}…</Working>
        )}
        {message && busy !== "translate" && (
          <p className="sp-legend" role="status">
            <Check size={13} /> {message}
          </p>
        )}
      </Section>
    </div>
  );
}

function Working({ children }: { children: ReactNode }) {
  return (
    <p className="sp-legend" role="status">
      <RefreshCw size={13} className="sp-spin" aria-hidden="true" /> {children}
    </p>
  );
}
