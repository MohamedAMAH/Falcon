import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check } from "lucide-react";
import logo from "../../../assets/falcon.svg";
import { defaultSettings } from "../../main/defaults";
import { tailoringChanged } from "../../shared/tailoring";
import type { Command, Settings, Snapshot } from "../../shared/types";
import { ConnectionSetup, SetupWelcome } from "../setup-connections";
import type { Run } from "../ui";
import {
  Connections,
  PreferenceSettings,
  ProfileSettings,
  SourceSettings,
} from "../settings";
import { STEPS } from "./steps";
import { Complete } from "./moments";
import {
  LiveRulesChat,
  LiveTailoring,
  SavingSetup,
  tailoringFormId,
} from "./live-steps";
import {
  blocked,
  FIRST_PREVIEW_STEP,
  StatesPanel,
  usePreview,
} from "./PreviewStates";

declare global {
  interface Window {
    falconSetupPreview?: {
      run(command: { type: "detect" }): Promise<Snapshot["providers"]>;
      run(command: { type: "detect-browser" }): Promise<Snapshot["browser"]>;
      run(command: {
        type: "document-snapshot";
      }): Promise<
        Pick<
          Snapshot,
          "settings" | "documents" | "stagedAttachments" | "attachmentChanges"
        >
      >;
      run(
        command: Extract<
          Command,
          {
            type:
              | "provider-install"
              | "browser-download"
              | "settings"
              | "import"
              | "stage-attachment"
              | "open-staged-attachment"
              | "edit-attachments"
              | "finish-documents"
              | "extract"
              | "refresh-cv-format"
              | "translate"
              | "save-master"
              | "open-file";
          }
        >,
      ): Promise<void | boolean>;
      onCvSelected(listener: () => void): () => void;
      dropCv(file: File): Promise<void>;
    };
  }
}

export const setupStepNames = [
  "AI provider",
  "BrowserOS Neo",
  "Documents",
  ...STEPS.map((item) => item.short),
];
const COUNT = setupStepNames.length;
const DONE = COUNT + 1;
const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

interface ConnectedSetup {
  data: Snapshot;
  main: Ref<HTMLElement>;
  error: string;
  run: Run;
  move: (position: number, patch?: Partial<Settings>) => Promise<boolean>;
  finishTailoring: (
    command: Extract<Command, { type: "finish-tailoring" }>,
  ) => Promise<boolean>;
}

export function SetupPreview({ connected }: { connected?: ConnectedSetup }) {
  const { state } = usePreview();
  const [previewStep, setStep] = useState(0);
  const step =
    connected && previewStep !== DONE
      ? connected.data.settings.step + 1
      : previewStep;
  const [direction, setDirection] = useState<1 | -1>(1);
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [chatting, setChatting] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const moving = useRef(false);
  const mounted = useRef(false);
  const [settings, setSettings] = useState(defaultSettings);
  const [providers, setProviders] = useState<Snapshot["providers"]>({});
  const [browser, setBrowser] = useState<Snapshot["browser"]>(null);
  const [documents, setDocuments] = useState<Snapshot["documents"]>([]);
  const [stagedAttachments, setStagedAttachments] =
    useState<Snapshot["stagedAttachments"]>();
  const [attachmentChanges, setAttachmentChanges] =
    useState<Snapshot["attachmentChanges"]>();
  const [error, setError] = useState("");
  const moveInSetup = connected?.move;
  const formId = !connected
    ? undefined
    : step === 4
      ? tailoringFormId
      : step >= 6 && step <= 8
        ? "setup-form"
        : undefined;

  const refreshDocuments = useCallback(async () => {
    const snapshot = await window.falconSetupPreview?.run({
      type: "document-snapshot",
    });
    if (snapshot) {
      setSettings(snapshot.settings);
      setDocuments(snapshot.documents);
      setStagedAttachments(snapshot.stagedAttachments);
      setAttachmentChanges(snapshot.attachmentChanges);
    }
  }, []);

  const fail = (error: unknown) =>
    error instanceof Error
      ? error.message.replace(
          /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/,
          "",
        )
      : "Falcon could not complete this action.";

  const run = useCallback<Run>(
    async (command) => {
      const device = window.falconSetupPreview;
      if (!device) {
        setError(
          "Open the desktop setup preview to use local subscriptions and documents.",
        );
        return false;
      }
      setError("");
      try {
        switch (command.type) {
          case "detect":
            setProviders(await device.run(command));
            return true;
          case "detect-browser":
            setBrowser(await device.run(command));
            return true;
          case "provider-install":
          case "browser-download":
          case "open-file":
          case "open-staged-attachment":
            await device.run(command);
            return true;
          case "settings":
          case "import":
          case "stage-attachment":
          case "edit-attachments":
          case "finish-documents":
          case "extract":
          case "refresh-cv-format":
          case "translate":
          case "save-master":
            if ((await device.run(command)) === false) return false;
            await refreshDocuments();
            return true;
          default:
            return false;
        }
      } catch (error) {
        setError(fail(error));
        return false;
      }
    },
    [refreshDocuments],
  );

  useEffect(() => {
    if (moveInSetup || !window.falconSetupPreview) return;
    void run({ type: "detect" });
    void run({ type: "detect-browser" });
    void refreshDocuments().catch((error) => setError(fail(error)));
  }, [moveInSetup, run, refreshDocuments]);

  const go = useCallback(
    async (next: number, force = false) => {
      if (
        moving.current ||
        saving ||
        chatting ||
        next === step ||
        next < 0 ||
        next > DONE
      )
        return;
      if (
        !moveInSetup &&
        !force &&
        next > step &&
        step <= COUNT &&
        blocked(step, state)
      )
        return;
      if (moveInSetup) {
        if (formId && next > step) {
          (
            document.getElementById(formId) as HTMLFormElement | null
          )?.requestSubmit();
          return;
        }
        if (next === DONE || (step === DONE && next === COUNT)) {
          setStep(next === DONE ? DONE : 0);
          return;
        }
        moving.current = true;
        try {
          if (await moveInSetup(next)) setStep(0);
        } finally {
          moving.current = false;
        }
        return;
      }
      moving.current = true;
      const forward = next > step ? 1 : -1;
      const current = content.current;
      if (current && !quiet())
        await current.animate(
          [
            { opacity: 1, transform: "translateX(0)" },
            { opacity: 0, transform: `translateX(${-48 * forward}px)` },
          ],
          { duration: 180, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" },
        ).finished;
      setDirection(forward);
      setStep(next);
      moving.current = false;
    },
    [moveInSetup, step, state, saving, chatting, formId],
  );

  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    const entering = content.current;
    entering?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    entering?.scrollTo?.(0, 0);
    if (!entering || quiet() || moveInSetup) return;
    entering.animate(
      [
        { opacity: 0, transform: `translateX(${64 * direction}px)` },
        { opacity: 1, transform: "translateX(0)" },
      ],
      { duration: 420, easing: "cubic-bezier(.16,1,.3,1)" },
    );
  }, [step, direction, moveInSetup]);

  useEffect(() => {
    if (step < FIRST_PREVIEW_STEP) return;
    function key(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.defaultPrevented) return;
      if (event.altKey && event.key === "ArrowLeft" && step > 0) {
        event.preventDefault();
        void go(step - 1);
      }
      if (
        event.key === "Enter" &&
        !event.altKey &&
        !target.closest("button, a, textarea, select, [data-own-enter]") &&
        step < DONE
      ) {
        event.preventDefault();
        void go(step + 1);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [go, step]);

  const statesPanel = (
    <StatesPanel
      step={step}
      count={COUNT}
      onJump={(index) => void go(index, true)}
    />
  );
  async function saveSettings(patch: Partial<Settings>) {
    if (!connected || saving) return;
    setSaving(true);
    try {
      await connected.move(step + 1, patch);
    } finally {
      setSaving(false);
    }
  }
  if (step === 0) {
    return (
      <SetupWelcome
        main={main}
        content={content}
        headerAction={statesPanel}
        error=""
        begin={() => void go(1)}
      />
    );
  }
  if (step < FIRST_PREVIEW_STEP) {
    const connectionError =
      error ||
      (!window.falconSetupPreview && step === 1
        ? "Open the desktop setup preview to load your subscription models."
        : "");
    return (
      <ConnectionSetup
        main={main}
        content={content}
        headerAction={statesPanel}
        data={{
          settings: { ...settings, step: step - 1 },
          providers,
          browser,
          documents,
          stagedAttachments,
          attachmentChanges,
        }}
        steps={setupStepNames}
        error={connectionError}
        run={run}
        onCvSelected={window.falconSetupPreview?.onCvSelected}
        dropCv={
          window.falconSetupPreview
            ? async (file) => {
                setError("");
                try {
                  await window.falconSetupPreview!.dropCv(file);
                  await refreshDocuments();
                  return true;
                } catch (error) {
                  setError(fail(error));
                  return false;
                }
              }
            : undefined
        }
        back={(target) => void go(target === undefined ? step - 1 : target + 1)}
        advance={async (patch) => {
          if (patch && !(await run({ type: "settings", patch }))) return;
          await go(step + 1);
        }}
        finishDocuments={async (changes) => {
          if (await run({ type: "finish-documents", changes }))
            await go(step + 1);
        }}
      />
    );
  }

  const inStep = step <= COUNT;
  const current = inStep ? STEPS[step - FIRST_PREVIEW_STEP] : null;
  const block = inStep && !connected ? blocked(step, state) : null;
  const phase = step === DONE ? "done" : "step";

  return (
    <div
      className="sp-app sp-desktop"
      data-phase={phase}
      data-leaving={leaving || undefined}
    >
      <header className="sp-top">
        <div className="sp-brand">
          <img src={logo} alt="" />
          <strong>Falcon</strong>
          {!connected && statesPanel}
        </div>
        {current && (
          <div className="sp-progress">
            <span className="sp-count">
              Step <b>{step}</b> of {COUNT}
              <span className="sp-count-name">{current.short}</span>
            </span>
            <ol className="sp-pips" aria-label="Setup progress">
              {setupStepNames.map((label, index) => {
                const position = index + 1;
                return (
                  <li
                    key={label}
                    className={
                      position < step
                        ? "is-done"
                        : position === step
                          ? "is-current"
                          : undefined
                    }
                  >
                    <button
                      disabled={position >= step || saving || chatting}
                      onClick={() => void go(position)}
                      aria-label={`${label}${position < step ? ", done. Return to this step" : position === step ? ", current step" : ""}`}
                      title={label}
                    />
                  </li>
                );
              })}
            </ol>
            {current.optional && (
              <button
                className="sp-ghost"
                disabled={saving || chatting}
                onClick={() => void go(step + 1)}
              >
                Skip
              </button>
            )}
          </div>
        )}
      </header>

      <main
        id="workspace"
        className="sp-main"
        ref={connected?.main}
        tabIndex={-1}
      >
        <div className="sp-content" key={step} ref={content}>
          {step === DONE ? (
            <Complete
              provider={
                connected?.data.settings.provider ??
                (settings.setupStarted ? settings.provider : undefined)
              }
              browser={connected ? connected.data.browser : browser}
              settings={connected?.data.settings}
              gmailConnected={connected?.data.connections.some(
                ({ kind }) => kind === "gmail",
              )}
              onReview={() => void go(COUNT)}
              onFinish={() =>
                connected ? void connected.move(DONE) : setLeaving(true)
              }
            />
          ) : (
            current && (
              <section className="sp-step" aria-labelledby="sp-title">
                <div className="sp-head">
                  <h1 id="sp-title" tabIndex={-1}>
                    {current.title}
                  </h1>
                  <p>{current.note}</p>
                </div>
                {connected?.error && (
                  <div className="sp-notice is-error" role="alert">
                    <AlertTriangle size={17} aria-hidden="true" />
                    <span>{connected.error}</span>
                  </div>
                )}
                {block && (
                  <span className="sp-blocked" role="status">
                    <AlertTriangle size={15} aria-hidden="true" />
                    {block}
                  </span>
                )}
                {connected ? (
                  step === 4 ? (
                    <LiveTailoring
                      data={connected.data}
                      busy={saving}
                      onSave={async (command) => {
                        const changed = tailoringChanged(
                          connected.data.settings.profile,
                          command,
                        );
                        if (changed) setSaving(true);
                        try {
                          await connected.finishTailoring(command);
                        } finally {
                          if (changed) setSaving(false);
                        }
                      }}
                    />
                  ) : step === 5 ? (
                    <LiveRulesChat
                      profile={connected.data.settings.profile}
                      run={connected.run}
                      busy={chatting}
                      onBusy={setChatting}
                    />
                  ) : (
                    <div className="sp-connected-form">
                      {step === 6 && (
                        <ProfileSettings
                          data={connected.data}
                          run={connected.run}
                          section="answers"
                          onContinue={saveSettings}
                        />
                      )}
                      {step === 7 && (
                        <PreferenceSettings
                          data={connected.data}
                          run={connected.run}
                          onContinue={saveSettings}
                        />
                      )}
                      {step === 8 && (
                        <SourceSettings
                          data={connected.data}
                          run={connected.run}
                          onContinue={saveSettings}
                        />
                      )}
                      {step === 9 && (
                        <Connections
                          data={connected.data}
                          run={connected.run}
                          inboxOnly
                        />
                      )}
                    </div>
                  )
                ) : (
                  <current.Body />
                )}
              </section>
            )
          )}
        </div>
      </main>

      {inStep && (
        <footer className="sp-foot">
          <button
            className="sp-back"
            disabled={saving || chatting}
            onClick={() => void go(step - 1)}
          >
            <ArrowLeft size={16} />
            Back
          </button>
          <button
            className="sp-primary"
            type={formId ? "submit" : "button"}
            form={formId}
            disabled={Boolean(block) || saving || chatting}
            onClick={formId ? undefined : () => void go(step + 1)}
          >
            {saving ? (
              <SavingSetup />
            ) : step === COUNT ? (
              <>
                Finish setup
                <Check size={16} />
              </>
            ) : (
              <>
                Continue
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </footer>
      )}

      {leaving && (
        <div className="sp-exit" role="status">
          <img src={logo} alt="" />
          <span>Opening your dashboard</span>
          <button className="sp-ghost" onClick={() => setLeaving(false)}>
            Back to the preview
          </button>
        </div>
      )}

      <p className="sp-live" aria-live="polite">
        {current ? `Step ${step} of ${COUNT}, ${current.title}` : ""}
      </p>
    </div>
  );
}
