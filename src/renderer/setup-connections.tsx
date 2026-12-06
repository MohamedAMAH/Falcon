import { useId, useState, type Ref } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  Check,
  ChevronRight,
  ExternalLink,
  RefreshCw,
  X,
} from "lucide-react";
import logo from "../../assets/falcon.svg";
import {
  MAX_CONCURRENT_JOBS,
  ONBOARDING_COMPLETE,
  SETUP_STEP,
} from "../shared/types";
import type {
  AttachmentChanges,
  BrowserStatus,
  CvProgress,
  Detection,
  Settings,
  Snapshot,
} from "../shared/types";
import { Dropdown } from "./dropdown";
import { modelChoices, queueLimits, selectedModels } from "./model-choices";
import {
  emptyAttachmentRow,
  initialAttachmentRows,
  SetupDocuments,
} from "./setup-documents";
import {
  cvSetupIssue,
  setupApplying,
  setupCvDocuments,
} from "../shared/setup-cv";
import type { Run } from "./ui";
import { useSetupDraft } from "./setup-draft";
import { ApplyingChoice, applyingChosen } from "./setup-applying";
import { Section, Stepper } from "./setup/steps";

export const providers = {
  codex: { name: "Codex", account: "ChatGPT", login: "codex login" },
  claude: {
    name: "Claude Code",
    account: "Claude",
    login: "claude auth login",
  },
};

export function SetupWelcome({
  main,
  error,
  begin,
}: {
  main: Ref<HTMLElement>;
  error: string;
  begin: () => void;
}) {
  return (
    <div className="sp-app sp-desktop" data-phase="welcome">
      <header className="sp-top">
        <div className="sp-brand">
          <img src={logo} alt="" />
          <strong>Falcon</strong>
        </div>
      </header>
      <main
        id="workspace"
        ref={main}
        tabIndex={-1}
        className="sp-main"
        aria-labelledby="sp-title"
      >
        <div className="sp-content">
          <div className="sp-moment sp-welcome">
            <div className="sp-mark">
              <img src={logo} alt="" />
            </div>
            <h1 id="sp-title" tabIndex={-1}>
              <span>Welcome</span> <span>to</span> <span>Falcon</span>
            </h1>
            <p>{ONBOARDING_COMPLETE} short steps, about ten minutes.</p>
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
      className="sp-ghost sp-compact-action"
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

export function authState(detection?: Detection) {
  if (!detection) return "pending";
  if (!detection.installed) return "missing";
  return detection.signIn;
}

export const authLabels = {
  subscription: "",
  other: "Subscription sign-in required",
  "signed-out": "Signed out",
  missing: "Not installed",
  unknown: "Sign-in status unavailable",
  pending: "Waiting for check",
};

export function BrowserStatusView({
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
  onCvProgress,
  error,
  steps,
  main,
  advance,
  finishDocuments,
  back,
}: {
  data: Pick<
    Snapshot,
    | "settings"
    | "setupDrafts"
    | "providers"
    | "browser"
    | "documents"
    | "stagedAttachments"
    | "attachmentChanges"
  >;
  run: Run;
  dropCv?: (file: File) => Promise<boolean>;
  onCvProgress?: (listener: (stage: CvProgress) => void) => () => void;
  error: string;
  steps: readonly string[];
  main: Ref<HTMLElement>;
  advance: (patch?: Partial<Settings>) => Promise<void>;
  finishDocuments: (changes: AttachmentChanges) => Promise<void>;
  back: (target?: number) => void;
}) {
  const {
    provider: savedProvider,
    models: sortingModels,
    tailoringModels,
    applyingModels,
    inboxModels,
  } = data.settings;
  const [providerDraft, setDraft] = useSetupDraft(
    "provider",
    data.setupDrafts?.provider ?? {
      provider: savedProvider,
      models: sortingModels,
      tailoringModels,
      applyingModels,
      inboxModels,
    },
    run,
  );
  const [cvDraft, setCvDraft] = useSetupDraft(
    "cv",
    data.setupDrafts?.cv ?? {},
    run,
  );
  const [applying, setApplying] = useSetupDraft(
    "applying",
    data.setupDrafts?.applying ?? {},
    run,
  );
  const draft = { ...data.settings, ...providerDraft };
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [documentBusy, setDocumentBusy] = useState("");
  const [emptyAttachment] = useState(emptyAttachmentRow);
  const [editedAttachments, setEditedAttachments] =
    useState<AttachmentChanges>();
  const restoredRows = initialAttachmentRows(data);
  const draftAttachments = editedAttachments ?? data.attachmentChanges;
  const rows = draftAttachments?.rows ?? [];
  const removed = draftAttachments?.removed ?? [];
  const knownRows = new Set([...removed, ...rows.map(({ id }) => id)]);
  const attachmentChanges = {
    rows:
      draftAttachments || restoredRows.length
        ? [...rows, ...restoredRows.filter(({ id }) => !knownRows.has(id))]
        : [emptyAttachment],
    removed,
  };
  const hints = useId();
  const choosing = data.settings.step === SETUP_STEP.approach;
  const browser = data.settings.step === SETUP_STEP.browser;
  const documents = data.settings.step === SETUP_STEP.documents;
  const { profile } = data.settings;
  const step = data.settings.step + 1;
  const provider = draft.provider;
  const chosen = providers[provider];
  const detection = data.providers[provider];
  const auth = authState(detection);
  const ready = auth === "subscription";
  const models = modelChoices(draft, detection);
  // Without tailoring, its model and queue limit are left out of setup.
  const { mode } = setupApplying(profile, applying);
  const tailored = mode === "tailored";
  const shownModels = models.filter(
    ({ key }) => tailored || key !== "tailoringModels",
  );
  const shownLimits = queueLimits.filter(
    ({ field }) => tailored || field !== "tailoringConcurrency",
  );
  const { concurrency, tailoringConcurrency, applyingConcurrency } = draft;
  const total = shownLimits.reduce((sum, { field }) => sum + draft[field], 0);
  const busy = checking || saving || !!documentBusy;
  const cvIssue = documents
    ? cvSetupIssue(data.documents, profile, cvDraft, mode)
    : "";
  const showCvIssue =
    cvIssue &&
    !documentBusy &&
    (tailored || setupCvDocuments(data.documents, profile, mode).length > 0);
  const blocked = choosing
    ? !applyingChosen(applying)
    : documents
      ? Boolean(cvIssue || documentBusy)
      : !browser && (checking || !ready);
  const title = choosing
    ? "How should Falcon apply?"
    : documents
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

  function editAttachments(changes: AttachmentChanges) {
    setEditedAttachments(changes);
    void run({ type: "edit-attachments", changes });
  }

  async function next() {
    if (saving || blocked) return;
    setSaving(true);
    try {
      if (documents) await finishDocuments(attachmentChanges);
      else if (choosing || browser) await advance();
      else
        await advance({
          provider,
          ...selectedModels(draft, shownModels),
          concurrency,
          ...(tailored && { tailoringConcurrency }),
          applyingConcurrency,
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
        </div>
        <div className="sp-progress">
          <span className="sp-count">
            Step <b>{step}</b> of {steps.length}
            <span className="sp-count-name">
              {choosing
                ? "Approach"
                : documents
                  ? "Documents"
                  : browser
                    ? "Browser"
                    : "Assistant"}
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
        <div className="sp-content" key={step}>
          <section className="sp-step" aria-labelledby="sp-title">
            <div className="sp-head">
              <h1 id="sp-title" tabIndex={-1}>
                {title}
              </h1>
              <p>
                {choosing
                  ? "Choose once. Falcon sets up the rest around your choice."
                  : documents
                    ? mode === "as-is"
                      ? "Upload the PDF Falcon sends with every application."
                      : "Upload your LaTeX CV and approve how it looks in English and German."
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
            {showCvIssue && (
              <p className="sp-cv-status" role="status">
                {cvIssue}
              </p>
            )}
            {choosing ? (
              <ApplyingChoice value={applying} onChange={setApplying} />
            ) : documents ? (
              <SetupDocuments
                data={data}
                run={run}
                mode={mode}
                dropCv={dropCv}
                onCvProgress={onCvProgress}
                busy={saving ? "Saving documents" : documentBusy}
                setBusy={setDocumentBusy}
                cvDraft={cvDraft}
                setCvDraft={setCvDraft}
                attachmentRows={attachmentChanges.rows}
                setAttachmentRows={(update) =>
                  editAttachments({
                    ...attachmentChanges,
                    rows: update(attachmentChanges.rows),
                  })
                }
                removeAttachments={(ids, replacement) => {
                  editAttachments({
                    rows: attachmentChanges.rows.flatMap((row) =>
                      ids.includes(row.id)
                        ? replacement
                          ? [replacement]
                          : []
                        : [row],
                    ),
                    removed: [...attachmentChanges.removed, ...ids],
                  });
                }}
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
                  {shownModels.map(
                    ({ key, label, hint, value, options, placeholder }) => (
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
                {ready && !checking && !detection?.models?.length && (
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
                <Section
                  title="Jobs at once"
                  note={
                    <span aria-live="polite">
                      Up to <strong>{total} jobs at once</strong> across{" "}
                      {tailored
                        ? "sorting, tailoring and applying"
                        : "sorting and applying"}
                      .
                    </span>
                  }
                >
                  <div className="sp-ai-limits">
                    {shownLimits.map(({ field, label }) => (
                      <div className="sp-field" key={field}>
                        <span className="sp-field-label">{label}</span>
                        <Stepper
                          label={label}
                          value={draft[field]}
                          min={1}
                          max={MAX_CONCURRENT_JOBS}
                          unit={draft[field] === 1 ? "job" : "jobs"}
                          onChange={(value) =>
                            setDraft((current) => ({
                              ...current,
                              [field]: value,
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </Section>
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
          <ChevronLeft size={16} aria-hidden="true" /> Back
        </button>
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
