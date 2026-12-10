import { Fragment, useEffect, useRef, useState, type Ref } from "react";
import { m, useReducedMotion } from "framer-motion";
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
import { DEFAULT_CONCURRENCY, ONBOARDING_COMPLETE, SETUP_STEP } from "../shared/types";
import type {
  AttachmentChanges,
  BrowserStatus,
  CvProgress,
  Detection,
  Settings,
  Snapshot,
} from "../shared/types";
import {
  modelChoices,
  selectedModels,
  subscriptionModelChoices,
} from "./model-choices";
import {
  initialAttachmentRows,
  SetupDocuments,
} from "./setup-documents";
import {
  cvSetupIssue,
  setupApplying,
  setupCvDocuments,
} from "../shared/setup-cv";
import type { Run } from "./ui";
import { animateNavigation, easeOut, type Slide } from "./navigation-motion";
import { useSetupDraft, useTestedSetupKey } from "./setup-draft";
import { screenIndex, setupScreens, SetupPips } from "./setup/progress";
import { ApplyingChoice, applyingChosen } from "./setup-applying";
import {
  ApiKeyFields,
  choiceReady,
  connectReady,
  EngineChoice,
  JevChoice,
  jevReady,
  keyed,
  routesReady,
  TaskModels,
  withDefaultRoutes,
} from "./setup-engine";
import {
  apiProviderNames,
  apiProviders,
  apiTasks,
  subscriptionProviders,
  type ApiModelCatalog,
  type ApiProvider,
} from "../shared/model-api";
import { Section } from "./setup/steps";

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
  const reduced = useReducedMotion();
  const rise = reduced ? false : { opacity: 0, y: 12 };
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
              <m.img
                src={logo}
                alt=""
                initial={reduced ? false : {
                  opacity: 0, scale: 0.7, rotate: -10, filter: "blur(6px)",
                }}
                animate={{ opacity: 1, scale: 1, rotate: 0, filter: "blur(0px)" }}
                transition={{ duration: 0.9, ease: easeOut }}
              />
            </div>
            <h1 id="sp-title" tabIndex={-1}>
              {["Welcome", "to", "Falcon"].map((word, index) => (
                <Fragment key={word}>
                  {index > 0 && " "}
                  <m.span
                    className={index === 2 ? "inline-block text-forest" : "inline-block"}
                    initial={reduced ? false : { opacity: 0, y: 22, filter: "blur(8px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    transition={{ duration: 0.8, delay: reduced ? 0 : 0.28 + index * 0.08, ease: easeOut }}
                  >
                    {word}
                  </m.span>
                </Fragment>
              ))}
            </h1>
            <m.p
              initial={rise}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: reduced ? 0 : 0.62, ease: easeOut }}
            >
              {ONBOARDING_COMPLETE} short steps, about ten minutes. You can
              change <strong>everything</strong> later.
            </m.p>
            {error && <small role="alert">{error}</small>}
            <m.button
              type="button"
              className="sp-primary sp-large"
              onClick={begin}
              initial={rise}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: reduced ? 0 : 0.76, ease: easeOut }}
            >
              Get started <ChevronRight size={16} aria-hidden="true" />
            </m.button>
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
  finishBrowser,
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
    | "modelApiCatalog"
  >;
  run: Run;
  dropCv?: (file: File) => Promise<boolean>;
  onCvProgress?: (listener: (stage: CvProgress) => void) => () => void;
  error: string;
  steps: readonly string[];
  main: Ref<HTMLElement>;
  advance: (patch?: Partial<Settings>) => Promise<void>;
  finishBrowser: (skip: boolean) => Promise<void>;
  finishDocuments: (changes: AttachmentChanges) => Promise<void>;
  back: (target?: number) => void;
}) {
  const {
    provider: savedProvider,
    models: sortingModels,
    tailoringModels,
    applyingModels,
    inboxModels,
    cvModels,
  } = data.settings;
  const [providerDraft, setDraft] = useSetupDraft(
    "provider",
    data.setupDrafts?.provider ?? {
      provider: savedProvider,
      models: sortingModels,
      tailoringModels,
      applyingModels,
      inboxModels,
      cvModels,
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
  const [engine, setEngine] = useSetupDraft(
    "engine",
    data.setupDrafts?.engine ?? {},
    run,
  );
  const keys = {
    openai: useTestedSetupKey("openai", run),
    anthropic: useTestedSetupKey("anthropic", run),
  };
  const jevKey = useTestedSetupKey("typesafe", run);
  const enteredKeys = {
    openai: keys.openai.value,
    anthropic: keys.anthropic.value,
  };
  const setApiKey = (provider: ApiProvider, value: string) =>
    keys[provider].update(value);
  const testApiKey = (provider: ApiProvider, key: string) =>
    keys[provider].test(key);
  const usesApi = engine.heavy === "api" || engine.heavy === "both";
  const apiKeys = {
    openai: usesApi && keys.openai.verified ? keys.openai.value : "",
    anthropic: usesApi && keys.anthropic.verified ? keys.anthropic.value : "",
  };
  const hasUntestedKey =
    usesApi &&
    apiProviders.some(
      (provider) => keys[provider].value.trim() && !keys[provider].verified,
    );
  const phase = engine.screen ?? (engine.routes ? "routes" : "choose");
  const draft = {
    ...data.settings,
    ...providerDraft,
    cvModels: providerDraft.cvModels ?? cvModels,
    tailoringConcurrency:
      providerDraft.tailoringConcurrency ?? DEFAULT_CONCURRENCY.tailoringConcurrency,
    applyingConcurrency:
      providerDraft.applyingConcurrency ?? DEFAULT_CONCURRENCY.applyingConcurrency,
  };
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const browserSkipDialog = useRef<HTMLDialogElement>(null);
  const [loadedCatalog, setLoadedCatalog] = useState<ApiModelCatalog>();
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const catalog = loadedCatalog ?? data.modelApiCatalog ?? {};
  const keyedProviders = apiProviders.filter((provider) =>
    apiKeys[provider].trim(),
  );
  const unavailableCatalogs = keyedProviders.filter(
    (provider) => !catalog[provider],
  );
  const [documentBusy, setDocumentBusy] = useState("");
  const [editedAttachments, setEditedAttachments] =
    useState<AttachmentChanges>();
  const restoredRows = initialAttachmentRows(data);
  const draftAttachments = editedAttachments ?? data.attachmentChanges;
  const rows = draftAttachments?.rows ?? [];
  const removed = draftAttachments?.removed ?? [];
  const knownRows = new Set([...removed, ...rows.map(({ id }) => id)]);
  const attachmentChanges = {
    rows: [...rows, ...restoredRows.filter(({ id }) => !knownRows.has(id))],
    removed,
  };
  const choosing = data.settings.step === SETUP_STEP.approach;
  const aiStep = data.settings.step === SETUP_STEP.ai;
  const choosingEngine = aiStep && phase === "choose";
  const connecting = aiStep && phase === "connect";
  const routing = aiStep && phase === "routes";
  const jevScreen = aiStep && phase === "jev";
  const needsCatalog = (connecting || routing) && keyedProviders.length > 0;
  useEffect(() => {
    if (!needsCatalog) return;
    let active = true;
    setLoadingCatalog(true);
    void window.falcon
      .refreshApiModelCatalog()
      .then((models) => {
        if (active) setLoadedCatalog(models);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, [needsCatalog]);
  const browser = data.settings.step === SETUP_STEP.browser;
  const documents = data.settings.step === SETUP_STEP.documents;
  const { profile } = data.settings;
  const step = data.settings.step + 1;
  const signedIn = subscriptionModelChoices(draft, data.providers);
  const selectedSubscriptions = engine.subscriptions ?? [];
  const chosenSubscriptions = signedIn.filter(({ provider }) =>
    selectedSubscriptions.includes(provider),
  );
  const subscriptions = engine.heavy === "api" ? [] : chosenSubscriptions;
  const provider = subscriptions.some(
    ({ provider }) => provider === draft.provider,
  )
    ? draft.provider
    : (subscriptions[0]?.provider ?? draft.provider);
  const ready = chosenSubscriptions.length > 0;
  const { mode } = setupApplying(profile, applying);
  const tailored = mode === "tailored";
  const { concurrency, tailoringConcurrency, applyingConcurrency } = draft;
  const routeTasks = apiTasks.filter(
    ({ task }) => tailored || task !== "tailoring",
  );
  const cvModelUnavailable =
    routing &&
    !loadingCatalog &&
    unavailableCatalogs.length === 0 &&
    !routesReady(engine, [{ task: "cv" }], subscriptions, apiKeys, provider, catalog);
  const busy = checking || saving || !!documentBusy;
  const cvIssue = documents
    ? cvSetupIssue(data.documents, profile, cvDraft, mode)
    : "";
  const showCvIssue =
    cvIssue &&
    !documentBusy &&
    setupCvDocuments(data.documents, profile, mode).length > 0;
  const blocked = choosing
    ? !applyingChosen(applying)
    : choosingEngine
      ? !choiceReady(engine)
      : connecting
        ? checking || hasUntestedKey || !connectReady(engine, apiKeys, ready)
        : jevScreen
          ? !jevReady(engine, jevKey.verified ? jevKey.value : "")
          : routing
            ? !routesReady(
                engine,
                routeTasks,
                subscriptions,
                apiKeys,
                provider,
                catalog,
              )
            : documents
              ? Boolean(cvIssue || documentBusy)
              : checking || (browser ? data.browser !== "ready" : !ready);
  const title = choosing
    ? "About your applications"
    : choosingEngine
      ? "The AI behind Falcon"
      : connecting
        ? engine.heavy === "api"
          ? "Add your API keys"
          : engine.heavy === "both"
            ? "Connect your subscription and API key"
            : "Connect your subscription"
        : jevScreen
          ? "A helper for the bulk work"
          : routing
            ? "Who does each task"
            : documents
              ? "Your CV and documents"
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

  // Moving between AI screens focuses the new heading.
  const phaseShown = useRef(phase);
  useEffect(() => {
    if (phaseShown.current === phase) return;
    phaseShown.current = phase;
    document.getElementById("sp-title")?.focus({ preventScroll: true });
  }, [phase]);

  /* The AI step's screens slide like the setup steps: forward to the
     left, back to the right. */
  function slideTo(
    change: (current: typeof engine) => typeof engine,
    direction: Slide,
  ) {
    void animateNavigation(() => setEngine(change), direction);
  }

  function previous() {
    if (routing) slideTo((current) => ({ ...current, screen: "jev" }), "back");
    else if (jevScreen)
      slideTo((current) => ({ ...current, screen: "connect" }), "back");
    else if (connecting)
      slideTo((current) => ({ ...current, screen: "choose" }), "back");
    else back();
  }

  async function next(skipBrowser = false) {
    if (saving || (blocked && !skipBrowser)) return;
    if (choosingEngine) {
      slideTo((current) => ({ ...current, screen: "connect" }), "forward");
      return;
    }
    if (connecting) {
      setSaving(true);
      try {
        const models = keyedProviders.length
          ? await window.falcon.refreshApiModelCatalog().catch(() => catalog)
          : catalog;
        setLoadedCatalog(models);
        slideTo(
          (current) => ({
            ...withDefaultRoutes(
              current,
              subscriptions,
              apiKeys,
              provider,
              models,
            ),
            screen: "jev",
          }),
          "forward",
        );
      } finally {
        setSaving(false);
      }
      return;
    }
    if (jevScreen) {
      slideTo((current) => ({ ...current, screen: "routes" }), "forward");
      return;
    }
    setSaving(true);
    try {
      if (documents) await finishDocuments(attachmentChanges);
      else if (choosing)
        // The CV language is asked here with tailoring; save it with the step.
        await advance(
          applying.mode === "tailored" && applying.cvLanguage
            ? {
                profile: {
                  ...data.settings.profile,
                  preferredLanguage: applying.cvLanguage,
                },
              }
            : undefined,
        );
      else if (browser) await finishBrowser(skipBrowser);
      else
        await advance({
          provider,
          ...(data.providers[provider]?.models?.length &&
            selectedModels(
              { ...draft, provider },
              modelChoices({ ...draft, provider }, data.providers[provider]),
            )),
          concurrency,
          ...(tailored && { tailoringConcurrency }),
          applyingConcurrency,
        });
    } finally {
      setSaving(false);
    }
  }

  const subscriptionAccount = (
    <div className="sp-stack">
      <div className="sp-tiles" role="group" aria-label="Subscriptions">
        {subscriptionProviders.map((key) => {
          const account = providers[key];
          const status = authState(data.providers[key]);
          const connected = status === "subscription";
          const selected = selectedSubscriptions.includes(key);
          if (connected)
            return (
              <button
                className="sp-tile"
                key={key}
                type="button"
                role="checkbox"
                aria-checked={selected}
                disabled={checking || saving}
                onClick={() =>
                  setEngine((current) => {
                    const selected =
                      current.subscriptions ?? selectedSubscriptions;
                    return {
                      ...current,
                      subscriptions: selected.includes(key)
                        ? selected.filter((item) => item !== key)
                        : [...selected, key],
                    };
                  })
                }
              >
                <span className="sp-tile-mark">
                  {selected && (
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  )}
                </span>
                <strong>{account.name}</strong>
                <small>
                  <i className="sp-status is-subscription" />
                  {checking ? "Checking" : `Signed in with ${account.account}`}
                </small>
              </button>
            );
          return (
            <div className="sp-tile sp-account-tile" key={key}>
              <strong>{account.name}</strong>
              <small>
                <i
                  className={`sp-status is-${status === "other" ? "api-key" : status}`}
                />
                {checking ? "Checking" : authLabels[status]}
              </small>
              {!checking && (status === "signed-out" || status === "other") && (
                <small className="sp-account-hint">
                  Run <code>{account.login}</code> to sign in, then check again.
                </small>
              )}
              {/* Only accounts that are not ready yet need a recheck. */}
              <span className="sp-account-actions">
                {!checking && status === "missing" && (
                  <button
                    type="button"
                    className="sp-quiet"
                    onClick={() =>
                      void run({ type: "provider-install", provider: key })
                    }
                  >
                    <ExternalLink size={14} aria-hidden="true" /> Install{" "}
                    {account.name}
                  </button>
                )}
                <Recheck checking={checking} onClick={() => void recheck()} />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      className="sp-app sp-desktop"
      onKeyDown={(event) => {
        if (event.defaultPrevented || browserSkipDialog.current?.open) return;
        if (event.altKey && event.key === "ArrowLeft" && !busy) {
          event.preventDefault();
          previous();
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
      </header>
      <main id="workspace" ref={main} tabIndex={-1} className="sp-main">
        <div className="sp-content" key={`${step}-${phase}`}>
          <section className="sp-step" aria-labelledby="sp-title">
            <div className="sp-head">
              <h1 id="sp-title" tabIndex={-1}>
                {title}
              </h1>
              <p>
                {choosing
                  ? "Falcon shapes the rest of setup around these answers."
                  : choosingEngine
                    ? "Everything that uses AI runs on it, from sorting jobs to applying."
                    : connecting
                      ? engine.heavy === "api"
                        ? "Paste a key from OpenAI, Anthropic, or both. Falcon keeps them in your system’s secret store."
                        : engine.heavy === "both"
                          ? "Select a subscription and add at least one API key."
                          : "Falcon found these on your computer. Pick the ones it should use."
                      : jevScreen
                        ? "Jev is a small, fast model that can take the bulk work off your AI."
                        : routing
                          ? "Review your models. Falcon sends your CV to your AI provider for analysis."
                          : documents
                            ? mode === "as-is"
                              ? "The documents Falcon sends with your applications."
                              : "Falcon tailors your CV to each job and attaches the rest when asked."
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
            {routing && unavailableCatalogs.length > 0 && (
              <p className="sp-cv-status" role="status">
                {loadingCatalog
                  ? "Loading the API model catalog…"
                  : `Falcon couldn’t load the model catalog for ${unavailableCatalogs.map((provider) => apiProviderNames[provider]).join(" and ")}. Go back to Connect to try again.`}
              </p>
            )}
            {cvModelUnavailable && (
              <p className="sp-cv-status" role="status">
                Falcon couldn’t find a model to read your CV. Go back to Connect to check your AI connection.
              </p>
            )}
            {choosing ? (
              <ApplyingChoice
                value={applying}
                onChange={setApplying}
                cvLanguage={profile.preferredLanguage}
              />
            ) : choosingEngine ? (
              <EngineChoice value={engine} onChange={setEngine} />
            ) : jevScreen ? (
              <JevChoice
                value={engine}
                onChange={setEngine}
                typesafe={jevKey.value}
                setTypesafe={jevKey.update}
                onTestKey={jevKey.test}
                verified={jevKey.verified}
              />
            ) : routing ? (
              <TaskModels
                value={engine}
                onChange={setEngine}
                tasks={routeTasks}
                providers={keyed(apiKeys)}
                catalog={catalog}
                subscriptions={subscriptions}
                defaultProvider={provider}
                backup={engine.heavy === "both"}
                detections={data.providers}
                limits={{
                  concurrency,
                  tailoringConcurrency,
                  applyingConcurrency,
                }}
                onLimit={(field, value) =>
                  setDraft((current) => ({ ...current, [field]: value }))
                }
              />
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
                {engine.heavy === "api" ? (
                  <ApiKeyFields
                    keys={enteredKeys}
                    setKey={setApiKey}
                    onTest={testApiKey}
                    verifiedKeys={apiKeys}
                  />
                ) : engine.heavy === "both" ? (
                  <>
                    {subscriptionAccount}
                    <Section
                      title="API keys"
                      note="They take over when your plan runs out. Add at least one."
                    >
                      <ApiKeyFields
                        keys={enteredKeys}
                        setKey={setApiKey}
                        onTest={testApiKey}
                        verifiedKeys={apiKeys}
                      />
                    </Section>
                  </>
                ) : (
                  subscriptionAccount
                )}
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
          onClick={previous}
        >
          <ChevronLeft size={16} aria-hidden="true" /> Back
        </button>
        <div className="sp-foot-steps">
          <SetupPips
            current={screenIndex(data.settings.step, aiStep ? phase : undefined)}
            busy={busy}
            onPick={(index) => {
              const target = setupScreens[index];
              // Another AI screen while on the AI step: slide back to it.
              if (aiStep && target.screen) {
                slideTo(
                  (current) => ({ ...current, screen: target.screen }),
                  "back",
                );
                return;
              }
              // An AI screen from a later step: open the AI step on it.
              if (target.screen)
                void run({
                  type: "setup-draft",
                  patch: { engine: { ...engine, screen: target.screen } },
                }).then(() => back(target.step));
              else back(target.step);
            }}
          />
          <small>Everything can be changed later.</small>
        </div>
        <div className="sp-foot-next">
          {browser && (
            <button
              type="button"
              className="sp-ghost"
              disabled={saving}
              onClick={() => browserSkipDialog.current?.showModal()}
            >
              Skip
            </button>
          )}
          <button
            type="button"
            className="sp-primary"
            disabled={blocked || saving}
            onClick={() => void next()}
          >
            {connecting && saving ? (
              <>
                <RefreshCw className="sp-spin" size={16} aria-hidden="true" />{" "}
                Loading models…
              </>
            ) : (
              <>
                Continue <ChevronRight size={16} aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </footer>
      {browser && (
        <dialog
          ref={browserSkipDialog}
          className="sp-confirm-dialog"
          aria-labelledby="sp-browser-skip-title"
          aria-describedby="sp-browser-skip-note"
        >
          <h2 id="sp-browser-skip-title">Skip browser setup?</h2>
          <p id="sp-browser-skip-note">
            Automatic applying will be paused. You can connect BrowserOS Neo in
            Connections and turn Applying back on in Workflow.
          </p>
          <div className="sp-dialog-actions">
            <button
              type="button"
              className="sp-ghost"
              onClick={() => browserSkipDialog.current?.close()}
            >
              Cancel
            </button>
            <button
              type="button"
              className="sp-primary"
              onClick={() => {
                browserSkipDialog.current?.close();
                void next(true);
              }}
            >
              Continue
            </button>
          </div>
        </dialog>
      )}
      <p className="sp-live" aria-live="polite">
        Step {step} of {steps.length}, {title}
      </p>
    </div>
  );
}
