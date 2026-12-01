import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ExternalLink,
  FileText,
  KeyRound,
  RefreshCw,
  Upload,
} from "lucide-react";
import { DOCUMENT_KINDS, kindLabel } from "../../shared/documents";
import type { DocumentRecord, Settings } from "../../shared/types";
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
  Field,
  Notice,
  Section,
  Stepper,
  Switch,
} from "../setup/steps";
import { date, languageName } from "../ui";
import { isActive, laneLabels } from "./live";
import { cx, useDash, type SettingsTab } from "./state";

const groups: {
  label: string;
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
    tabs: [
      {
        id: "ai",
        label: "AI subscription",
        title: "AI subscription",
        note: "Falcon uses your own Codex or Claude subscription to sort, tailor and apply.",
      },
      {
        id: "browser",
        label: "Browser",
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
        id: "jev",
        label: "Jev",
        title: "Jev by TypeSafe",
        note: "An optional fast model for sorting jobs and matching emails.",
      },
      {
        id: "sites",
        label: "Career site logins",
        title: "Career site logins",
        note: "Accounts Falcon uses on employer portals that ask you to sign in.",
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
const allTabs = groups.flatMap((group) => group.tabs);
const formTabs: SettingsTab[] = ["search", "sources", "answers"];

export function SettingsScreen() {
  const { data, run, settingsTab, error } = useDash();
  const [tab, setTab] = useState(settingsTab);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const timeout = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timeout.current), []);
  async function onSave(patch: Partial<Settings>) {
    if (saving) return;
    setSaving(true);
    window.clearTimeout(timeout.current);
    try {
      if (await run({ type: "settings", patch })) {
        setSaved(true);
        timeout.current = window.setTimeout(() => setSaved(false), 1600);
      }
    } finally {
      setSaving(false);
    }
  }
  const current = allTabs.find((item) => item.id === tab) ?? allTabs[0];
  const props = { data, run };
  const status = (id: SettingsTab) => connectionState(id, data);
  return (
    <div className="db-page">
      <header className="db-head">
        <div>
          <h1>Settings</h1>
          <p>Your search, documents and connected accounts.</p>
        </div>
      </header>
      <div className="db-settings">
        <nav className="db-subnav" aria-label="Settings">
          {groups.map((group) => (
            <div key={group.label} className="db-subnav-group">
              <h2>{group.label}</h2>
              {group.tabs.map((item) => {
                const state = status(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={tab === item.id ? "page" : undefined}
                    onClick={() => {
                      setSaved(false);
                      setTab(item.id);
                    }}
                  >
                    <span>{item.label}</span>
                    {state && (
                      <i
                        className={cx("db-subnav-dot", `is-${state}`)}
                        aria-hidden="true"
                        title={
                          state === "ok"
                            ? "Connected"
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
          <header className="db-settings-head">
            <div>
              <h2 id="settings-title">{current.title}</h2>
              <p>{current.note}</p>
            </div>
            {formTabs.includes(tab) && (
              <button
                type="submit"
                form={setupFormId}
                className="db-primary"
                disabled={saving}
              >
                <Check size={15} />
                {saving ? "Saving…" : saved ? "Saved" : "Save changes"}
              </button>
            )}
          </header>
          <div className="db-settings-content" key={tab}>
            {tab === "search" && <LiveSearch {...props} onSave={onSave} />}
            {tab === "sources" && <LiveSources {...props} onSave={onSave} />}
            {tab === "answers" && <LiveAnswers {...props} onSave={onSave} />}
            {tab === "documents" && <DocumentSettings />}
            {tab === "ai" && <AiSettings />}
            {tab === "browser" && <BrowserSettings />}
            {tab === "gmail" && <LiveInbox {...props} error={error} />}
            {tab === "jev" && <JevSettings />}
            {tab === "sites" && <SiteLogins />}
            {tab === "background" && <BackgroundSettings />}
          </div>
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
  return null;
}

function SaveRow({
  saving,
  saved,
  disabled,
  label = "Save changes",
}: {
  saving: boolean;
  saved: boolean;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <div className="sp-actions sp-actions-start">
      <button
        type="submit"
        className="sp-primary sp-small"
        disabled={saving || disabled}
      >
        {saving ? (
          <RefreshCw size={15} className="sp-spin" aria-hidden="true" />
        ) : (
          <Check size={15} aria-hidden="true" />
        )}
        {saving ? "Saving…" : saved ? "Saved" : label}
      </button>
    </div>
  );
}

/* AI subscription */
function AiSettings() {
  const { data, run } = useDash();
  const [form, setForm] = useState(data.settings);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const hints = useId();
  const provider = form.provider;
  const detection = data.providers[provider];
  const auth = authState(detection);
  const ready = auth === "subscription";
  const models = modelChoices(form, detection);
  const chosen = providers[provider];
  function change(next: Settings) {
    setSaved(false);
    setForm(next);
  }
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
      className="sp-stack"
      onSubmit={async (event) => {
        event.preventDefault();
        setSaving(true);
        setSaved(
          await run({
            type: "settings",
            patch: {
              provider,
              ...selectedModels(form, models),
              concurrency: form.concurrency,
              contextChars: form.contextChars,
            },
          }),
        );
        setSaving(false);
      }}
    >
      <Section title="Subscription">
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
        <div className="sp-meta">
          <small>{detection?.detail ?? "Subscription status"}</small>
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
            Check again
          </button>
        </div>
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
        note="Lower these if you reach your subscription limits."
      >
        <div className="sp-pair">
          <div className="sp-field">
            <span className="sp-field-label">Jobs sorted at once</span>
            <Stepper
              value={form.concurrency}
              onChange={(concurrency) => change({ ...form, concurrency })}
              min={1}
              max={8}
              unit={form.concurrency === 1 ? "job" : "jobs"}
              label="Jobs sorted at once"
            />
          </div>
          <div className="sp-field">
            <span className="sp-field-label">Largest request</span>
            <Stepper
              value={form.contextChars}
              onChange={(contextChars) => change({ ...form, contextChars })}
              min={10_000}
              max={2_000_000}
              step={10_000}
              unit="characters"
              label="Largest request"
            />
            <small>Falcon asks you before sending anything larger.</small>
          </div>
        </div>
      </Section>
      <SaveRow saving={saving} saved={saved} />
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

/* Jev */
function JevSettings() {
  const { data, run } = useDash();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const connected = data.connections.some(({ kind }) => kind === "typesafe");
  const enabled = data.settings.jev ?? { sorting: false, inbox: false };
  return (
    <div className="sp-stack">
      <Section
        title="API key"
        note="Sorting sends posting and CV details to TypeSafe. Inbox matching sends the emails that look like replies to an application."
      >
        {connected ? (
          <div className="db-key-saved">
            <span className="sp-legend">
              <Check size={13} /> API key saved in your system’s secret store.
            </span>
            <button
              type="button"
              className="sp-ghost sp-compact-action"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await run({ type: "disconnect", id: "typesafe" });
                setBusy(false);
              }}
            >
              Remove key
            </button>
          </div>
        ) : (
          <form
            className="sp-token-row db-key-row"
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
            <KeyRound size={16} aria-hidden="true" />
            <CredentialInput
              label="TypeSafe API key"
              placeholder="TypeSafe API key"
              value={key}
              onChange={setKey}
            />
            <button
              type="submit"
              className="sp-primary sp-small"
              disabled={busy || !key.trim()}
            >
              Save key
            </button>
          </form>
        )}
      </Section>
      <Section title="Use Jev for">
        <ul className="sp-list">
          {(
            [
              [
                "sorting",
                "Sorting jobs",
                "Decides how well each posting fits.",
              ],
              [
                "inbox",
                "Matching emails",
                "Links replies to the right application.",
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

/* Career site logins */
function SiteLogins() {
  const { data, run } = useDash();
  const [site, setSite] = useState("");
  const [identity, setIdentity] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const logins = data.connections.filter(({ kind }) => kind === "site");
  return (
    <div className="sp-stack">
      {logins.length > 0 ? (
        <ul className="sp-list">
          {logins.map((login) => (
            <li key={login.id}>
              <span>
                <strong>{login.label}</strong>
                <small>{login.identity ?? "Saved login"}</small>
              </span>
              <button
                type="button"
                className="sp-ghost sp-compact-action"
                onClick={() => void run({ type: "disconnect", id: login.id })}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sp-legend">
          No logins saved. Falcon asks you when a portal needs one.
        </p>
      )}
      <Section
        title="Add a login"
        note="The password stays in your system’s secret store."
      >
        <form
          className="sp-stack"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            if (
              await run({
                type: "connection",
                kind: "site",
                label: site.trim(),
                identity: identity.trim(),
                secret: password,
              })
            ) {
              setSite("");
              setIdentity("");
              setPassword("");
            }
            setBusy(false);
          }}
        >
          <div className="sp-pair">
            <Field label="Career site" hint="For example jobs.siemens.com">
              <input
                className="sp-input"
                value={site}
                onChange={(event) => setSite(event.target.value)}
                required
              />
            </Field>
            <Field label="Email or username">
              <input
                className="sp-input"
                value={identity}
                autoComplete="off"
                onChange={(event) => setIdentity(event.target.value)}
                required
              />
            </Field>
          </div>
          <CredentialInput
            label="Password"
            showLabel
            value={password}
            onChange={setPassword}
          />
          <SaveRow
            saving={busy}
            saved={false}
            disabled={!site.trim() || !identity.trim() || !password}
            label="Save login"
          />
        </form>
      </Section>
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
