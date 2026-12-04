import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { MAX_CONCURRENT_JOBS } from "../../shared/types";
import type { Settings, Snapshot } from "../../shared/types";
import { Dropdown } from "../dropdown";
import { modelChoices, selectedModels } from "../model-choices";
import {
  authLabels,
  authState,
  BrowserStatusView,
  providers,
} from "../setup-connections";
import { LiveInbox } from "../setup/live-forms";
import {
  CredentialInput,
  Notice,
  Section,
  Stepper,
  Switch,
} from "../setup/steps";
import { SaveButton, SaveReveal } from "../ui";
import { cx, useDash, type ConnectionTab } from "./state";

const tabs: {
  id: ConnectionTab;
  label: string;
  title: string;
  note: string;
}[] = [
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
];
const aiFormId = "ai-integration-form";

export function ConnectionsScreen() {
  const { data, run, connectionTab, error } = useDash();
  const [selected, setSelected] = useState(connectionTab);
  const [aiDraft, setAiDraft] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const timeout = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timeout.current), []);
  const current = tabs.find((item) => item.id === selected) ?? tabs[0];
  const tab = current.id;
  const aiChanged =
    aiDraft !== null && hasAiChanges(data.settings, aiDraft, data.providers);

  async function onSave(patch: Partial<Settings>) {
    if (saving || !aiChanged) return;
    setSaving(true);
    window.clearTimeout(timeout.current);
    try {
      if (await run({ type: "settings", patch })) {
        setAiDraft((draft) => (draft === aiDraft ? null : draft));
        setSaved(true);
        timeout.current = window.setTimeout(() => setSaved(false), 1100);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="db-page db-connections">
      <header className="db-head">
        <div>
          <h1>Connections</h1>
          <p>
            Manage the services Falcon uses to search, apply and follow replies.
          </p>
        </div>
      </header>
      <div className="db-settings">
        <nav className="db-subnav" aria-label="Connections">
          {tabs.map((item) => {
            const state = connectionState(item.id, data);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={tab === item.id ? "page" : undefined}
                onClick={() => {
                  if (item.id === tab) return;
                  setAiDraft(null);
                  setSaved(false);
                  setSelected(item.id);
                }}
              >
                <span>{item.label}</span>
                {state && (
                  <i
                    className={cx("db-subnav-dot", "is-" + state)}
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
        </nav>
        <section
          className="db-panel db-settings-body"
          aria-labelledby="connection-title"
        >
          <header
            className={cx("db-settings-head", tab === "ai" && "db-ai-head")}
          >
            <h2 id="connection-title">{current.title}</h2>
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
          <div className="db-settings-content" key={tab} tabIndex={0}>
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
            {tab === "gmail" && (
              <LiveInbox data={data} run={run} error={error} />
            )}
            {tab === "apify" && <ApifySettings />}
            {tab === "jev" && <JevSettings />}
            {tab === "sites" && <SiteLogins />}
          </div>
        </section>
      </div>
    </div>
  );
}

function connectionState(
  id: ConnectionTab,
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
          onClick={() => go("sources")}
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
