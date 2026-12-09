import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Check,
  RefreshCw,
} from "lucide-react";
import logo from "../../../assets/falcon.svg";
import { gmailApiDisabledMessage } from "../../shared/gmail-activity";
import { SETUP_STEP } from "../../shared/types";
import type { Settings, Snapshot } from "../../shared/types";
import type { Run } from "../ui";
import { STEPS, type StepDef } from "./steps";
import {
  LiveAnswers,
  LiveInbox,
  LiveSearch,
  LiveSources,
  setupFormId,
} from "./live-forms";
import { Complete } from "./moments";

const [answers, search, sources, inbox] = STEPS;
const forms: Partial<Record<number, StepDef>> = {
  [SETUP_STEP.answers]: answers,
  [SETUP_STEP.search]: search,
  [SETUP_STEP.sources]: sources,
  [SETUP_STEP.inbox]: inbox,
};

export const setupStepNames = [
  "Approach",
  "AI",
  "Documents",
  answers.short,
  search.short,
  sources.short,
  "Browser",
  inbox.short,
];

const COUNT = setupStepNames.length;
const DONE = COUNT + 1;
const FIRST_FORM = SETUP_STEP.answers + 1;

interface SetupProps {
  data: Snapshot;
  main: Ref<HTMLElement>;
  error: string;
  run: Run;
  move: (position: number, patch?: Partial<Settings>) => Promise<boolean>;
}

export function Setup({ data, main, error, run, move }: SetupProps) {
  const step = data.setupDrafts?.ready ? DONE : data.settings.step + 1;
  const [saving, setSaving] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const moving = useRef(false);
  const mounted = useRef(false);
  const formId =
    step >= FIRST_FORM && step <= SETUP_STEP.sources + 1
      ? setupFormId
      : undefined;
  const props = { data, run };

  const changeStep = useCallback(
    async (next: number, patch?: Partial<Settings>) => {
      if (moving.current) return;
      moving.current = true;
      setSaving(true);
      try {
        await move(next, patch);
      } finally {
        moving.current = false;
        setSaving(false);
      }
    },
    [move],
  );

  const go = useCallback(
    (next: number) => {
      if (moving.current || next === step || next < 1 || next > DONE) return;
      if (formId && next > step) {
        (
          document.getElementById(formId) as HTMLFormElement | null
        )?.requestSubmit();
        return;
      }
      void changeStep(next);
    },
    [changeStep, formId, step],
  );

  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    content.current
      ?.querySelector<HTMLElement>("h1")
      ?.focus({ preventScroll: true });
    content.current?.parentElement?.scrollTo(0, 0);
  }, [step]);

  useEffect(() => {
    function key(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.defaultPrevented) return;
      if (event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        go(step - 1);
      }
      if (
        event.key === "Enter" &&
        !event.altKey &&
        !target.closest("button, a, textarea, select, [data-own-enter]") &&
        step < DONE
      ) {
        event.preventDefault();
        go(step + 1);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [go, step]);

  const current = forms[step - 1];
  const onSave = (patch: Partial<Settings>) => changeStep(step + 1, patch);

  return (
    <div className="sp-app sp-desktop" data-phase={current ? "step" : "done"}>
      <header className="sp-top">
        <div className="sp-brand">
          <img src={logo} alt="" />
          <strong>Falcon</strong>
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
                      disabled={position >= step || saving}
                      onClick={() => go(position)}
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
                disabled={saving}
                onClick={() => go(step + 1)}
              >
                Skip
              </button>
            )}
          </div>
        )}
      </header>
      <main id="workspace" className="sp-main" ref={main} tabIndex={-1}>
        <div className="sp-content" key={step} ref={content}>
          {error &&
            !(
              step === SETUP_STEP.inbox + 1 && error === gmailApiDisabledMessage
            ) && (
              <div className="sp-notice is-error" role="alert">
                <AlertTriangle size={17} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          {current ? (
            <section className="sp-step" aria-labelledby="sp-title">
              <div className="sp-head">
                <h1 id="sp-title" tabIndex={-1}>
                  {current.title}
                </h1>
                <p>{current.note}</p>
              </div>
              {step === SETUP_STEP.answers + 1 && (
                <LiveAnswers {...props} onSave={onSave} />
              )}
              {step === SETUP_STEP.search + 1 && (
                <LiveSearch {...props} onSave={onSave} />
              )}
              {step === SETUP_STEP.sources + 1 && (
                <LiveSources {...props} onSave={onSave} />
              )}
              {step === SETUP_STEP.inbox + 1 && (
                <LiveInbox {...props} error={error} />
              )}
            </section>
          ) : (
            <Complete
              browser={data.browser}
              settings={data.settings}
              catalog={data.modelApiCatalog}
              gmailConnected={data.connections.some(
                ({ kind, gmailReconnectReason }) =>
                  kind === "gmail" && !gmailReconnectReason,
              )}
              onReview={() => go(COUNT)}
              onFinish={() => void changeStep(DONE)}
            />
          )}
        </div>
      </main>
      {current && (
        <footer className="sp-foot">
          <button
            className="sp-back"
            disabled={saving}
            onClick={() => go(step - 1)}
          >
            <ChevronLeft size={16} aria-hidden="true" /> Back
          </button>
          <button
            className="sp-primary"
            type={formId ? "submit" : "button"}
            form={formId}
            disabled={saving}
            onClick={formId ? undefined : () => go(step + 1)}
          >
            {saving ? (
              <>
                <RefreshCw size={16} className="sp-spin" aria-hidden="true" />{" "}
                Saving…
              </>
            ) : step === COUNT ? (
              <>
                Finish setup <Check size={16} />
              </>
            ) : (
              <>
                Continue <ChevronRight size={16} aria-hidden="true" />
              </>
            )}
          </button>
        </footer>
      )}
      <p className="sp-live" aria-live="polite">
        {current ? `Step ${step} of ${COUNT}, ${current.title}` : ""}
      </p>
    </div>
  );
}
