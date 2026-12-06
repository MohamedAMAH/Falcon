import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import workspaceCss from "./styles.css?url";
import setupCss from "./setup/setup.css?url";
import "./setup-connections.css";
import "./dashboard/dashboard.css";
import { Dashboard } from "./dashboard/Dashboard";
import { TitleBar } from "./title-bar";
import type { Command, Settings, Snapshot } from "../shared/types";
import { ONBOARDING_COMPLETE, SETUP_STEP } from "../shared/types";
import { ErrorMessage, Loading } from "./ui";
import { ConnectionSetup, SetupWelcome } from "./setup-connections";
import { Setup, setupStepNames } from "./setup/Setup";
import { animateNavigation, type Slide } from "./navigation-motion";

function stylesheet(href: string, media: string) {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.media = media;
  document.head.append(link);
  return link;
}

const workspaceStyles = stylesheet(workspaceCss, "all");
stylesheet(setupCss, "all");

function App() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const current = useRef<Snapshot | null>(null);
  const flushChanges = useRef<(() => void) | null>(null);
  const main = useRef<HTMLElement>(null);
  const movingStep = useRef(false);
  const connectionSetup =
    data !== null &&
    (data.settings.step <= SETUP_STEP.documents ||
      data.settings.step === SETUP_STEP.browser);
  const onboarding = data !== null && data.settings.step < ONBOARDING_COMPLETE;
  useLayoutEffect(() => {
    workspaceStyles.media = onboarding ? "not all" : "all";
  }, [onboarding]);
  const readSnapshot = useCallback(async (): Promise<Snapshot> => {
    const previous = current.current;
    if (!previous) return window.falcon.snapshot();
    const update = await window.falcon.snapshotUpdate(previous.jobsVersion);
    return {
      ...update,
      jobs: update.jobs ?? previous.jobs,
      jobSources: update.jobs ? update.jobSources : previous.jobSources,
    };
  }, []);
  const applySnapshot = useCallback((snapshot: Snapshot) => {
    if (current.current && current.current.revision > snapshot.revision) return;
    current.current = snapshot;
    setData(snapshot);
  }, []);
  const refresh = useCallback(async () => {
    applySnapshot(await readSnapshot());
  }, [applySnapshot, readSnapshot]);
  useEffect(() => {
    if (!window.falcon) {
      setError("Launch Falcon through the desktop app.");
      return;
    }
    let active = true;
    let inFlight = false;
    let notifiedRevision = -1;
    async function tick() {
      if (!active || inFlight || movingStep.current) return;
      if (
        current.current &&
        (document.hidden || current.current.revision >= notifiedRevision)
      )
        return;
      const requestedRevision = notifiedRevision;
      inFlight = true;
      try {
        const snapshot = await readSnapshot();
        if (
          active &&
          !movingStep.current &&
          (!current.current ||
            (!document.hidden && snapshot.revision > current.current.revision))
        )
          applySnapshot(snapshot);
      } catch {
        if (active) setError("Falcon could not load its local workspace.");
      } finally {
        inFlight = false;
        if (notifiedRevision > requestedRevision) void tick();
      }
    }
    const resume = () => void tick();
    flushChanges.current = resume;
    const unsubscribe = window.falcon.onSnapshotChanged((revision) => {
      notifiedRevision = Math.max(notifiedRevision, revision);
      resume();
    });
    document.addEventListener("visibilitychange", resume);
    void tick();
    return () => {
      active = false;
      unsubscribe();
      document.removeEventListener("visibilitychange", resume);
      flushChanges.current = null;
    };
  }, [applySnapshot, readSnapshot]);
  const run = useCallback(
    async (command: Command, direction?: Slide) => {
      if (direction && movingStep.current) return false;
      if (direction) movingStep.current = true;
      if (command.type !== "open-gmail-setup") setError("");
      try {
        if ((await window.falcon.run(command)) === false) return false;
        if (direction) {
          const snapshot = await readSnapshot();
          await animateNavigation(() => {
            applySnapshot(snapshot);
            main.current?.scrollTo(0, 0);
            window.scrollTo(0, 0);
          }, direction);
          main.current?.focus({ preventScroll: true });
        } else if (
          command.type !== "setup-draft" &&
          command.type !== "setup-secret"
        ) {
          await refresh();
        }
        return true;
      } catch (error) {
        setError(
          error instanceof Error
            ? error.message.replace(
                /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/,
                "",
              )
            : "Falcon could not complete this action.",
        );
        return false;
      } finally {
        if (direction) {
          movingStep.current = false;
          flushChanges.current?.();
        }
      }
    },
    [applySnapshot, readSnapshot, refresh],
  );
  if (!data)
    return (
      <main className="startup">
        {error ? (
          <ErrorMessage message={error} />
        ) : (
          <Loading>Opening Falcon…</Loading>
        )}
      </main>
    );
  const props = { data, run };
  const index = data.settings.step;
  async function advance(patch?: Partial<Settings>) {
    if (!data) return;
    const settings = { ...data.settings, ...patch };
    const { providers } = data;
    if (
      index === SETUP_STEP.ai &&
      providers[settings.provider]?.signIn !== "subscription"
    ) {
      setError(
        "Check the sign-in for the selected subscription before continuing.",
      );
      return;
    }
    await run(
      { type: "settings", patch: { ...patch, step: index + 1 } },
      "forward",
    );
  }
  if (connectionSetup) {
    if (index === SETUP_STEP.approach && !data.settings.setupStarted) {
      return (
        <SetupWelcome
          main={main}
          error={error}
          begin={() =>
            void run(
              { type: "settings", patch: { setupStarted: true } },
              "forward",
            )
          }
        />
      );
    }
    return (
      <ConnectionSetup
        {...props}
        onCvProgress={window.falcon.onCvProgress}
        dropCv={async (file) => {
          setError("");
          try {
            await window.falcon.dropCv(file);
            await refresh();
            return true;
          } catch (error) {
            setError(
              error instanceof Error
                ? error.message.replace(
                    /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/,
                    "",
                  )
                : "Falcon could not import the PDF.",
            );
            return false;
          }
        }}
        steps={setupStepNames}
        main={main}
        error={error}
        advance={advance}
        finishDocuments={async (changes) => {
          await run({ type: "finish-documents", changes }, "forward");
        }}
        back={(target) => {
          const patch =
            index > 0 ? { step: target ?? index - 1 } : { setupStarted: false };
          void run({ type: "settings", patch }, "back");
        }}
      />
    );
  }
  if (onboarding) {
    return (
      <Setup
        data={data}
        main={main}
        error={error}
        run={run}
        move={async (position, patch) => {
          if (patch?.preferences && !patch.preferences.occupations.length) {
            setError("Choose at least one field before continuing.");
            return false;
          }
          if (
            patch?.sources &&
            !patch.sources.some((source) => source.enabled)
          ) {
            setError("Enable at least one source before continuing.");
            return false;
          }
          if (position - 1 === ONBOARDING_COMPLETE && !data.setupDrafts?.ready)
            return run(
              { type: "setup-draft", patch: { ready: true } },
              "forward",
            );
          return run(
            { type: "settings", patch: { ...patch, step: position - 1 } },
            position - 1 <= index ? "back" : "forward",
          );
        }}
      />
    );
  }
  return <Dashboard {...props} error={error} />;
}

createRoot(document.getElementById("root")!).render(
  <>
    <TitleBar />
    <App />
  </>,
);
