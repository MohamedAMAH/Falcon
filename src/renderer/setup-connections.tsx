import { useId, useState, type ReactNode, type Ref } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  ExternalLink,
  Minus,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import logo from "../../assets/falcon.svg";
import { modelDefaults } from "../main/defaults";
import type {
  BrowserStatus,
  Detection,
  Settings,
  Snapshot,
} from "../shared/types";
import { Dropdown } from "./dropdown";
import { SetupDocuments } from "./setup-documents";
import { cvSetupIssue } from "../shared/setup-cv";
import type { Run } from "./ui";

const providers = {
  codex: { name: "Codex", account: "ChatGPT", login: "codex login" },
  claude: {
    name: "Claude Code",
    account: "Claude",
    login: "claude auth login",
  },
};

const modelFields = [
  {
    key: "models",
    label: "Sorting and tailoring",
    hint: "Reads postings and tailors documents.",
  },
  { key: "applyingModels", label: "Applying", hint: "Matches form questions." },
] as const;

export function SetupWelcome({
  main,
  content,
  headerAction,
  error,
  begin,
}: {
  main: Ref<HTMLElement>;
  content?: Ref<HTMLDivElement>;
  headerAction?: ReactNode;
  error: string;
  begin: () => void;
}) {
  return (
    <div className="sp-app sp-desktop" data-phase="welcome">
      <header className="sp-top">
        <div className="sp-brand">
          <img src={logo} alt="" />
          <strong>Falcon</strong>
          {headerAction}
        </div>
      </header>
      <main
        id="workspace"
        ref={main}
        tabIndex={-1}
        className="sp-main"
        aria-labelledby="sp-title"
      >
        <div className="sp-content" ref={content}>
          <div className="sp-moment sp-welcome">
            <div className="sp-mark">
              <img src={logo} alt="" />
            </div>
            <h1 id="sp-title" tabIndex={-1}>
              <span>Welcome</span> <span>to</span> <span>Falcon</span>
            </h1>
            <p>
              Nine short steps, about ten minutes. Every answer can be changed
              later.
            </p>
            {error && <small role="alert">{error}</small>}
            <button
              type="button"
              className="sp-primary sp-large"
              onClick={begin}
            >
              Get started <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

function Recheck({
  checking,
  onClick,
}: {
  checking: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="sp-ghost sp-recheck"
      disabled={checking}
      onClick={onClick}
    >
      <RefreshCw
        size={13}
        className={checking ? "sp-spin" : undefined}
        aria-hidden="true"
      />
      Check again
    </button>
  );
}

function Stepper({
  label,
  value,
  unit,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="sp-stepper" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Less ${label.toLowerCase()}`}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - step))}
      >
        <Minus size={15} aria-hidden="true" />
      </button>
      <output>
        <b>{value.toLocaleString("en-GB")}</b> {unit}
      </output>
      <button
        type="button"
        aria-label={`More ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
      >
        <Plus size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

function authState(detection?: Detection) {
  if (!detection) return "pending";
  if (!detection.installed) return "missing";
  return detection.signIn;
}

const authLabels = {
  subscription: "",
  other: "Subscription sign-in required",
  "signed-out": "Signed out",
  missing: "Not installed",
  unknown: "Sign-in status unavailable",
  pending: "Waiting for check",
};

function BrowserStatusView({
  state,
  checking,
  recheck,
  download,
}: {
  state: BrowserStatus | null;
  checking: boolean;
  recheck: () => void;
  download: () => void;
}) {
  const view =
    checking || state === null
      ? {
          tone: "checking",
          title: "Looking for BrowserOS Neo",
          text: "Checking the local connection.",
          Icon: RefreshCw,
        }
      : state === "ready"
        ? {
            tone: "ready",
            title: "BrowserOS Neo is connected",
            text: "Falcon can open application pages in BrowserOS Neo.",
            Icon: Check,
          }
        : state === "installed"
          ? {
              tone: "waiting",
              title: "BrowserOS Neo is not connected",
              text: "Open BrowserOS Neo, then check again.",
              Icon: AlertTriangle,
            }
          : {
              tone: "missing",
              title: "BrowserOS Neo was not detected",
              text: "You can skip this step and open application pages yourself.",
              Icon: X,
            };
  return (
    <div className="sp-stack sp-center">
      <div className={`sp-signal is-${view.tone}`} role="status">
        <span className="sp-signal-orb">
          <view.Icon
            size={22}
            className={view.tone === "checking" ? "sp-spin" : undefined}
            aria-hidden="true"
          />
        </span>
        <strong>{view.title}</strong>
        <small>{view.text}</small>
      </div>
      <div className="sp-actions">
        {view.tone === "missing" && (
          <button
            type="button"
            className="sp-primary sp-small"
            onClick={download}
          >
            <ExternalLink size={15} aria-hidden="true" /> Get BrowserOS
          </button>
        )}
        <Recheck checking={checking} onClick={recheck} />
      </div>
    </div>
  );
}

export function ConnectionSetup({
  data,
  run,
  dropCv,
  error,
  steps,
  main,
  content,
  headerAction,
  advance,
  back,
}: {
  data: Pick<Snapshot, "settings" | "providers" | "browser" | "documents">;
  run: Run;
  dropCv?: (file: File) => Promise<boolean>;
  error: string;
  steps: readonly string[];
  main: Ref<HTMLElement>;
  content?: Ref<HTMLDivElement>;
  headerAction?: ReactNode;
  advance: (patch?: Partial<Settings>) => Promise<void>;
  back: (target?: number) => void;
}) {
  const [draft, setDraft] = useState(data.settings);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [documentBusy, setDocumentBusy] = useState("");
  const hints = useId();
  const browser = data.settings.step === 1;
  const documents = data.settings.step === 2;
  const { profile } = data.settings;
  const step = data.settings.step + 1;
  const provider = draft.provider;
  const chosen = providers[provider];
  const detection = data.providers[provider];
  const auth = authState(detection);
  const ready = auth === "subscription";
  const modelOptions = (detection?.models ?? []).map(({ id, label }) => ({
    value: id,
    label,
  }));
  const models = modelFields.map((field) => {
    const preferred = modelDefaults[field.key][provider];
    const saved = draft[field.key][provider];
    const selected =
      modelOptions.find((option) => option.value === saved) ??
      modelOptions.find((option) => option.value === preferred.id) ??
      modelOptions[0];
    return { ...field, saved, selected, preferred };
  });
  const busy = checking || saving || !!documentBusy;
  const cvIssue = documents ? cvSetupIssue(data.documents, profile) : "";
  const blocked = documents
    ? Boolean(cvIssue || documentBusy)
    : !browser && (checking || !ready);
  const title = documents
    ? "Bring your CV"
    : browser
      ? "Connect the browser"
      : "Choose your AI";

  async function recheck() {
    setChecking(true);
    try {
      await run({ type: browser ? "detect-browser" : "detect" });
    } finally {
      setChecking(false);
    }
  }

  async function next() {
    if (saving || blocked) return;
    setSaving(true);
    try {
      if (browser || documents) await advance();
      else
        await advance({
          provider,
          models: {
            ...draft.models,
            [provider]: models[0].selected?.value ?? models[0].saved,
          },
          applyingModels: {
            ...draft.applyingModels,
            [provider]: models[1].selected?.value ?? models[1].saved,
          },
          concurrency: draft.concurrency,
          contextChars: draft.contextChars,
        });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="sp-app sp-desktop"
      onKeyDown={(event) => {
        if (event.defaultPrevented) return;
        if (event.altKey && event.key === "ArrowLeft" && !busy) {
          event.preventDefault();
          back();
        } else if (
          event.key === "Enter" &&
          !event.altKey &&
          event.target instanceof HTMLElement &&
          !event.target.closest(
            "button, a, input, textarea, select, [data-own-enter]",
          )
        ) {
          event.preventDefault();
          void next();
        }
      }}
    >
      <a className="sp-skip-link" href="#workspace">
        Skip to workspace
      </a>
      <header className="sp-top">
        <div className="sp-brand">
          <img src={logo} alt="" />
          <strong>Falcon</strong>
          {headerAction}
        </div>
        <div className="sp-progress">
          <span className="sp-count">
            Step <b>{step}</b> of {steps.length}
            <span className="sp-count-name">
              {documents ? "Documents" : browser ? "Browser" : "Assistant"}
            </span>
          </span>
          <ol className="sp-pips" aria-label="Setup progress">
            {steps.map((label, index) => (
              <li
                key={label}
                className={
                  index < step - 1
                    ? "is-done"
                    : index === step - 1
                      ? "is-current"
                      : undefined
                }
              >
                <button
                  type="button"
                  disabled={index >= step - 1 || busy}
                  aria-current={index === step - 1 ? "step" : undefined}
                  aria-label={label}
                  title={label}
                  onClick={() => back(index)}
                />
              </li>
            ))}
          </ol>
          {browser && (
            <button
              type="button"
              className="sp-ghost"
              disabled={saving}
              onClick={() => void next()}
            >
              Skip
            </button>
          )}
        </div>
      </header>
      <main id="workspace" ref={main} tabIndex={-1} className="sp-main">
        <div className="sp-content" key={step} ref={content}>
          <section className="sp-step" aria-labelledby="sp-title">
            <div className="sp-head">
              <h1 id="sp-title" tabIndex={-1}>
                {title}
              </h1>
              <p>
                {documents
                  ? "Upload your CV as a PDF and check the details Falcon will use in applications."
                  : browser
                    ? "Falcon opens application pages in BrowserOS Neo."
                    : "Falcon uses your own subscription to read postings and write documents."}
              </p>
            </div>
            {error && (
              <div className="sp-notice is-error" role="alert">
                <AlertTriangle size={17} />
                <span>{error}</span>
              </div>
            )}
            {documents ? (
              <SetupDocuments
                data={data}
                run={run}
                dropCv={dropCv}
                busy={documentBusy}
                setBusy={setDocumentBusy}
              />
            ) : browser ? (
              <BrowserStatusView
                state={data.browser}
                checking={checking}
                recheck={() => void recheck()}
                download={() => void run({ type: "browser-download" })}
              />
            ) : (
              <div className="sp-stack">
                <div
                  className="sp-tiles"
                  role="radiogroup"
                  aria-label="Subscription"
                  onKeyDown={(event) => {
                    if (
                      ![
                        "ArrowLeft",
                        "ArrowRight",
                        "ArrowUp",
                        "ArrowDown",
                      ].includes(event.key)
                    )
                      return;
                    const other = provider === "codex" ? "claude" : "codex";
                    event.preventDefault();
                    setDraft((current) => ({ ...current, provider: other }));
                    event.currentTarget
                      .querySelector<HTMLElement>(`[data-provider=${other}]`)
                      ?.focus();
                  }}
                >
                  {(["codex", "claude"] as const).map((key) => {
                    const status = authState(data.providers[key]);
                    return (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        data-provider={key}
                        tabIndex={provider === key ? 0 : -1}
                        aria-checked={provider === key}
                        className={`sp-tile${status === "subscription" ? "" : " is-unready"}`}
                        onClick={() =>
                          setDraft((current) => ({ ...current, provider: key }))
                        }
                      >
                        <span className="sp-tile-mark">
                          {provider === key && (
                            <Check
                              size={13}
                              strokeWidth={3}
                              aria-hidden="true"
                            />
                          )}
                        </span>
                        <strong>{providers[key].name}</strong>
                        <small>
                          <i
                            className={`sp-status is-${status === "other" ? "api-key" : status}`}
                          />
                          {checking
                            ? "Checking"
                            : status === "subscription"
                              ? `Signed in with ${providers[key].account}`
                              : authLabels[status]}
                        </small>
                      </button>
                    );
                  })}
                </div>
                {!ready && !checking && auth !== "pending" && (
                  <div
                    className={`sp-notice is-${auth === "missing" ? "warn" : "error"}`}
                    role="status"
                  >
                    <AlertTriangle size={17} aria-hidden="true" />
                    <span>
                      <strong>
                        {chosen.name} · {authLabels[auth]}
                      </strong>
                      <small>
                        {auth === "missing" ? (
                          "Install it, sign in with your subscription, then check again."
                        ) : auth === "unknown" ? (
                          "Check again to confirm your subscription sign-in."
                        ) : (
                          <>
                            Run <code>{chosen.login}</code> and sign in with{" "}
                            {chosen.account}, then check again.
                          </>
                        )}
                      </small>
                    </span>
                    {auth === "missing" && (
                      <button
                        type="button"
                        className="sp-quiet"
                        onClick={() =>
                          void run({ type: "provider-install", provider })
                        }
                      >
                        <ExternalLink size={14} aria-hidden="true" /> How to
                        install
                      </button>
                    )}
                  </div>
                )}
                <div className="sp-meta">
                  <small aria-live="polite">
                    {checking || auth === "pending"
                      ? "Looking up your accounts"
                      : "Subscription status"}
                  </small>
                  <Recheck checking={checking} onClick={() => void recheck()} />
                </div>
                <div className="sp-pair">
                  {models.map(
                    ({ key, label, hint, saved, selected, preferred }) => (
                      <div className="sp-field" key={key}>
                        <span className="sp-field-label">{label}</span>
                        <Dropdown
                          appearance="setup"
                          label={`${label} model`}
                          descriptionId={`${hints}-${key}`}
                          value={selected?.value ?? saved}
                          options={ready && !checking ? modelOptions : []}
                          placeholder={
                            ready
                              ? (selected?.label ??
                                (saved === preferred.id
                                  ? preferred.label
                                  : saved))
                              : "Choose a model"
                          }
                          onChange={(value) =>
                            setDraft((current) => ({
                              ...current,
                              [key]: { ...current[key], [provider]: value },
                            }))
                          }
                        />
                        <small id={`${hints}-${key}`}>
                          {ready ? hint : "Sign in to choose a model."}
                        </small>
                      </div>
                    ),
                  )}
                </div>
                {ready && !checking && !modelOptions.length && (
                  <div className="sp-notice is-info" role="status">
                    <AlertTriangle size={17} aria-hidden="true" />
                    <span>
                      <strong>The model list could not be loaded</strong>
                      <small>
                        Falcon keeps your configured models. Check again to load
                        the list.
                      </small>
                    </span>
                  </div>
                )}
                <div className="sp-pair">
                  <div className="sp-field">
                    <span className="sp-field-label">Sessions at once</span>
                    <Stepper
                      value={draft.concurrency}
                      onChange={(concurrency) =>
                        setDraft((current) => ({ ...current, concurrency }))
                      }
                      min={1}
                      max={8}
                      unit={draft.concurrency === 1 ? "session" : "sessions"}
                      label="Sessions"
                    />
                    <small>Lower this if you reach your plan’s limit.</small>
                  </div>
                  <div className="sp-field">
                    <span className="sp-field-label">Request capacity</span>
                    <Stepper
                      value={draft.contextChars}
                      onChange={(contextChars) =>
                        setDraft((current) => ({ ...current, contextChars }))
                      }
                      min={1000}
                      max={2_000_000}
                      step={10_000}
                      unit="characters"
                      label="Capacity"
                    />
                    <small>Longer requests are flagged for review.</small>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
      <footer className="sp-foot">
        <button
          type="button"
          className="sp-back"
          disabled={busy}
          onClick={() => back()}
        >
          <ArrowLeft size={16} aria-hidden="true" /> Back
        </button>
        {documents && blocked ? (
          <span className="sp-hint sp-cv-status" role="status">
            {documentBusy ? `${documentBusy}…` : cvIssue}
          </span>
        ) : blocked ? (
          <span className="sp-blocked" role="status">
            <AlertTriangle size={15} aria-hidden="true" />
            {checking || auth === "pending"
              ? "Checking subscription sign-in"
              : `Sign in with ${chosen.name} to continue`}
          </span>
        ) : (
          <span className="sp-hint" aria-hidden="true">
            <kbd>Enter</kbd> to continue
          </span>
        )}
        <button
          type="button"
          className="sp-primary"
          disabled={blocked || saving}
          onClick={() => void next()}
        >
          Continue <ChevronRight size={16} aria-hidden="true" />
        </button>
      </footer>
      <p className="sp-live" aria-live="polite">
        Step {step} of {steps.length}, {title}
      </p>
    </div>
  );
}
