import { useEffect, useRef, useState } from "react";
import { m, useReducedMotion } from "framer-motion";
import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import {
  apiModelIdentity,
  apiModelInfo,
  apiProviders,
  apiTasks,
  modelRoute,
  routedSubscriptions,
  supportsApiTask,
} from "../../../shared/model-api";
import type { Settings } from "../../../shared/types";
import { subscriptionModelChoices } from "../../ui/model-choices";
import { AiRoutes } from "../../setup/setup-engine";
import { authState, BrowserStatusView } from "../../setup/setup-connections";
import { LiveInbox } from "../../setup/live-forms";
import {
  CredentialInput,
  KeyWithTest,
  Section,
  Stepper,
  Switch,
} from "../../setup/steps";
import { SaveButton, SaveReveal } from "../../ui";
import { cx, useDash, type ConnectionTab } from "../state";
import { AiAccounts, modelApiChanged } from "../model-api";
import { easeOut } from "../../navigation-motion";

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
    note: "Choose a subscription or an API for each AI task.",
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
    title: "Jev",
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
  const reduced = useReducedMotion();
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
    aiDraft !== null && hasAiChanges(data.settings, aiDraft);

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
          <m.div
            className="db-settings-content"
            key={tab}
            tabIndex={0}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26, ease: easeOut }}
          >
            {tab === "ai" && (
              <AiSettings
                form={aiDraft ?? data.settings}
                onSave={onSave}
                onChange={(next) =>
                  setAiDraft(
                    hasAiChanges(data.settings, next)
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
          </m.div>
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
    const config = data.settings.modelApi;
    if (
      apiTasks.some(({ task }) =>
        [
          modelRoute(config, task).primary,
          modelRoute(config, task).fallback,
        ].some((target) => {
          const identity = apiModelIdentity(target);
          if (!identity) return false;
          const model = apiModelInfo(target, data.modelApiCatalog);
          return (
            !model || !supportsApiTask(model, task) ||
            !data.connections.some(({ kind }) => kind === identity.provider)
          );
        }),
      )
    )
      return "problem";
    const accounts = [...routedSubscriptions(config, data.settings.provider)];
    if (accounts.some((provider) => !data.providers[provider])) return null;
    return accounts.every((provider) => authState(data.providers[provider]) === "subscription")
      ? "ok"
      : "problem";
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

function hasAiChanges(saved: Settings, draft: Settings) {
  return (
    saved.provider !== draft.provider ||
    saved.contextChars !== draft.contextChars ||
    modelApiChanged(saved.modelApi, draft.modelApi)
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
  const { data } = useDash();
  const [advanced, setAdvanced] = useState(false);
  useEffect(() => {
    void window.falcon.refreshApiModelCatalog().catch(() => {});
  }, []);
  const subscriptions = subscriptionModelChoices(form, data.providers);
  const connected = apiProviders.filter((provider) =>
    data.connections.some(({ kind }) => kind === provider),
  );
  const jev = data.connections.some(({ kind }) => kind === "typesafe")
    ? form.jev
    : undefined;
  const tasks = apiTasks.filter(
    ({ task }) => form.profile.cvMode !== "original-pdf" || task !== "tailoring",
  );
  return (
    <form
      id={aiFormId}
      className="sp-stack db-ai"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({
          provider: form.provider,
          contextChars: form.contextChars,
          ...(modelApiChanged(data.settings.modelApi, form.modelApi) && {
            modelApi: form.modelApi ?? {},
          }),
        });
      }}
    >
      <AiAccounts
        provider={form.provider}
        config={form.modelApi}
        onDefault={(provider) => change({ ...form, provider })}
      />
      <Section
        title="Tasks"
        note="Pick the model for each task, and a fallback for when it reaches a limit."
      >
        <AiRoutes
          value={{ routes: form.modelApi?.routes, jev }}
          onChange={(update) =>
            change({
              ...form,
              modelApi: {
                ...form.modelApi,
                routes: update({ routes: form.modelApi?.routes, jev }).routes,
              },
            })
          }
          tasks={tasks}
          providers={connected}
          catalog={data.modelApiCatalog ?? {}}
          detections={data.providers}
          subscriptions={subscriptions}
          defaultProvider={form.provider}
        />
      </Section>
      <Section
        title="Advanced"
        action={
          <button
            type="button"
            className="sp-ghost sp-compact-action"
            aria-expanded={advanced}
            onClick={() => setAdvanced((open) => !open)}
          >
            {advanced ? "Hide" : "Show"}
          </button>
        }
      >
        <div className={cx("sp-collapse", advanced && "is-open")} inert={!advanced}>
          <div className="sp-collapse-body">
            <div className="sp-field db-ai-context">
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
          </div>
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
  busy,
  animateRemove,
  onRemove,
}: {
  id: string;
  label: string;
  busy: boolean;
  animateRemove: boolean;
  onRemove: () => Promise<void>;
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
        <m.button
          type="button"
          className="db-saved-token-remove"
          disabled={busy}
          onClick={onRemove}
          initial={animateRemove ? { opacity: 0, scale: 0.96 } : false}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2, ease: easeOut }}
        >
          <Trash2 size={15} aria-hidden="true" />
          Remove
        </m.button>
      </div>
      {failed && (
        <small role="alert">
          The credential could not be read from the system’s secret store.
        </small>
      )}
    </div>
  );
}

function ConnectionCredential({
  kind,
  busy,
  setBusy,
}: {
  kind: "apify" | "typesafe";
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const { data, run } = useDash();
  const reduced = useReducedMotion();
  const [value, setValue] = useState("");
  const [phase, setPhase] = useState<"ready" | "testing" | "passed" | "saved">(
    "ready",
  );
  const connection = data.connections.find((item) => item.kind === kind);
  const label = kind === "apify" ? "Apify token" : "Jev API key";

  useEffect(() => {
    if (phase !== "passed") return;
    const timer = window.setTimeout(() => {
      setValue("");
      setPhase("saved");
    }, 650);
    return () => window.clearTimeout(timer);
  }, [phase]);

  return (
    <div className="db-connection-credential">
      {connection && phase !== "testing" && phase !== "passed" ? (
        <SavedToken
          id={connection.id}
          label={label}
          busy={busy}
          animateRemove={phase === "saved" && !reduced}
          onRemove={async () => {
            setBusy(true);
            try {
              await run({ type: "disconnect", id: connection.id });
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : (
        <KeyWithTest
          label={label}
          placeholder={`Paste your ${label}`}
          value={value}
          onChange={setValue}
          testPassed={phase === "passed"}
          onTest={async (secret) => {
            setPhase("testing");
            const accepted = await run(
              kind === "apify"
                ? { type: "test-apify-token", secret }
                : { type: "connection", kind, label: "Jev", secret },
            );
            setPhase(accepted ? "passed" : "ready");
            return accepted;
          }}
        />
      )}
    </div>
  );
}

function ApifySettings() {
  const { go } = useDash();
  const [busy, setBusy] = useState(false);
  return (
    <div className="sp-stack">
      <Section title="API token">
        <ConnectionCredential kind="apify" busy={busy} setBusy={setBusy} />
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
  const [busy, setBusy] = useState(false);
  const connected = data.connections.some(({ kind }) => kind === "typesafe");
  const enabled = data.settings.jev ?? { sorting: false, inbox: false };
  return (
    <div className="sp-stack">
      <Section
        title="API key"
        note="Role comparison sends job titles, descriptions and role preferences to Jev. Inbox matching sends excerpts from new messages to check for application replies."
      >
        <ConnectionCredential kind="typesafe" busy={busy} setBusy={setBusy} />
      </Section>
      <Section title="Tasks">
        <ul className="sp-list">
          {(
            [
              [
                "sorting",
                "Sorting jobs",
                "Jev classifies ambiguous roles for comparison. Your sorting model makes the decision and checks German and experience requirements.",
              ],
              [
                "inbox",
                "Matching emails",
                "Jev links replies to the right application. Your inbox model checks uncertain replies.",
              ],
            ] as const
          ).map(([task, label, hint]) => (
            <li key={task}>
              <span>
                <strong>{label}</strong>
                <small>{connected ? hint : "Test your Jev API key first."}</small>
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
