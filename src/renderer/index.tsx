import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import {
  Activity as ActivityIcon,
  BriefcaseBusiness,
  ClipboardList,
  ContactRound,
  LayoutGrid,
  Plug,
  Radio,
  Settings2,
  SlidersHorizontal,
} from "lucide-react";
import "@fontsource-variable/geist";
import workspaceCss from "./styles.css?url";
import setupCss from "./setup-preview/setup.css?url";
import "./setup-connections.css";
import logo from "../../assets/falcon.svg";
import type { Command, Settings, Snapshot } from "../shared/types";
import { ONBOARDING_COMPLETE } from "../shared/types";
import {
  Activity,
  Applications,
  Jobs,
  Overview,
  type JobsFilter,
} from "./workspace";
import {
  Connections,
  BrowserSetup,
  PreferenceSettings,
  ProfileSettings,
  ProviderSettings,
  SourceSettings,
} from "./settings";
import { ErrorMessage, Loading, Panel, stamp } from "./ui";
import { ConnectionSetup, SetupWelcome } from "./setup-connections";
import { SetupPreview, setupStepNames } from "./setup-preview/SetupPreview";
import { PreviewProvider } from "./setup-preview/PreviewStates";

function stylesheet(href: string, media: string) {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.media = media;
  document.head.append(link);
  return link;
}

const workspaceStyles = stylesheet(workspaceCss, "all");
const setupStyles = stylesheet(setupCss, "not all");

const nav = [
  { title: "Overview", icon: LayoutGrid },
  { title: "Jobs", icon: BriefcaseBusiness },
  { title: "Applications", icon: ClipboardList },
  { title: "Sources", icon: Radio },
  { title: "Activity", icon: ActivityIcon },
  { title: "Documents & profile", icon: ContactRound },
  { title: "Search preferences", icon: SlidersHorizontal },
  { title: "Connections", icon: Plug },
  { title: "Settings", icon: Settings2 },
] as const;
type View = (typeof nav)[number]["title"];
type Slide = "forward" | "back";
let activeTransition: ViewTransition | undefined;

async function animateNavigation(update: () => void, direction?: Slide) {
  if (
    !document.startViewTransition ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    flushSync(update);
    return;
  }
  const root = document.documentElement;
  if (direction) root.dataset.setupMotion = direction;
  else delete root.dataset.setupMotion;
  const transition = document.startViewTransition(() => flushSync(update));
  activeTransition = transition;
  void transition.finished
    .catch(() => {})
    .finally(() => {
      if (activeTransition === transition) {
        delete root.dataset.setupMotion;
        activeTransition = undefined;
      }
    });
  await transition.updateCallbackDone;
}

function App() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("Overview");
  const [job, setJob] = useState<number>();
  const [filter, setFilter] = useState<JobsFilter>();
  const [route, setRoute] = useState(0);
  const main = useRef<HTMLElement>(null);
  const movingStep = useRef(false);
  const connectionSetup = data !== null && data.settings.step < 3;
  const onboarding = data !== null && data.settings.step < ONBOARDING_COMPLETE;
  const useSettingsForms = data !== null && data.settings.step >= 5;
  useLayoutEffect(() => {
    workspaceStyles.media = onboarding && !useSettingsForms ? "not all" : "all";
    setupStyles.media = onboarding ? "all" : "not all";
  }, [onboarding, useSettingsForms]);
  const refresh = useCallback(async () => {
    setData(await window.falcon.snapshot());
  }, []);
  useEffect(() => {
    if (!window.falcon) {
      setError("Launch Falcon through the desktop app.");
      return;
    }
    let active = true;
    let inFlight = false;
    async function tick() {
      if (inFlight || movingStep.current) return;
      inFlight = true;
      try {
        const snapshot = await window.falcon.snapshot();
        if (active && !movingStep.current) setData(snapshot);
      } catch {
        if (active) setError("Falcon could not load its local workspace.");
      } finally {
        inFlight = false;
      }
    }
    void tick();
    const timer = setInterval(() => void tick(), 1400);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const run = useCallback(
    async (command: Command, direction?: Slide) => {
      if (direction && movingStep.current) return false;
      if (direction) movingStep.current = true;
      setError("");
      try {
        if ((await window.falcon.run(command)) === false) return false;
        if (direction) {
          const snapshot = await window.falcon.snapshot();
          await animateNavigation(() => {
            setData(snapshot);
            window.scrollTo(0, 0);
          }, direction);
          main.current?.focus({ preventScroll: true });
        } else await refresh();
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
        if (direction) movingStep.current = false;
      }
    },
    [refresh],
  );
  function navigate(
    destination: View,
    selected?: number,
    selectedFilter?: JobsFilter,
  ) {
    void animateNavigation(() => {
      setView(destination);
      setJob(selected);
      setFilter(selectedFilter);
      setRoute((value) => value + 1);
      setError("");
      window.scrollTo(0, 0);
    }).then(() => main.current?.focus({ preventScroll: true }));
  }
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
  const searching = data.searches[0]?.finished === null;
  const active = data.queues.filter((item) => item.state === "running").length;
  const needsAttention = new Set([
    ...data.reminders,
    ...data.applications
      .filter((item) => ["needs-input", "uncertain"].includes(item.state))
      .map((item) => item.jobId),
  ]).size;
  async function advance(patch?: Partial<Settings>) {
    if (!data) return;
    const settings = { ...data.settings, ...patch };
    const { providers } = data;
    if (
      index === 0 &&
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
    if (index === 0 && !data.settings.setupStarted) {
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
        onCvSelected={window.falcon.onCvSelected}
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
      <PreviewProvider>
        <SetupPreview
          connected={{
            data,
            main,
            error,
            run,
            finishTailoring: (command) => run(command, "forward"),
            move: async (position, patch) => {
              if (patch?.preferences && !patch.preferences.occupations.length) {
                setError("Add at least one occupation before continuing.");
                return false;
              }
              if (
                patch?.sources &&
                !patch.sources.some((source) => source.enabled)
              ) {
                setError("Enable at least one source before continuing.");
                return false;
              }
              return run(
                { type: "settings", patch: { ...patch, step: position - 1 } },
                position - 1 < index ? "back" : "forward",
              );
            },
          }}
        />
      </PreviewProvider>
    );
  }
  return (
    <div className="shell">
      <a className="skip" href="#workspace">
        Skip to workspace
      </a>
      <aside className="sidebar">
        <div className="brand">
          <img src={logo} alt="" />
          <div>
            <strong>Falcon</strong>
            <small>Job search studio</small>
          </div>
        </div>
        <nav className="nav" aria-label="Workspace">
          {nav.map(({ title, icon: Icon }, i) => (
            <button
              key={title}
              className={i === 5 ? "nav-break" : ""}
              aria-current={view === title ? "page" : undefined}
              onClick={() => navigate(title)}
            >
              <span className="nav-icon">
                <Icon size={18} strokeWidth={1.7} />
              </span>
              <span>{title}</span>
              {title === "Applications" && needsAttention > 0 && (
                <span className="nav-count">{needsAttention}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-status" role="status">
          <span className={`dot ${searching || active ? "working" : ""}`} />
          <span>
            {searching
              ? "Searching sources"
              : active
                ? `${active} background ${active === 1 ? "task" : "tasks"}`
                : "Falcon is running"}
          </span>
        </div>
      </aside>
      <main id="workspace" ref={main} tabIndex={-1} className="workspace">
        {error && <ErrorMessage message={error} />}
        <div className="screen" key={route}>
          {view === "Overview" && <Overview {...props} navigate={navigate} />}
          {view === "Jobs" && (
            <Jobs {...props} selected={job} initialFilter={filter} />
          )}
          {view === "Applications" && (
            <Applications {...props} selected={job} />
          )}
          {view === "Activity" && <Activity {...props} />}
          {view === "Sources" && (
            <>
              <div className="page-header">
                <div>
                  <h1>Sources</h1>
                  <p>
                    Choose where Falcon collects postings and review each run.
                  </p>
                </div>
              </div>
              <SourceSettings {...props} />
              <Panel title="Search history">
                {data.searches.length ? (
                  <ul className="rows">
                    {data.searches.map((item) => (
                      <li className="list-row" key={item.id}>
                        <details>
                          <summary>
                            {stamp(item.started)} ·{" "}
                            {item.finished ? "Finished" : "Running"}
                          </summary>
                          <p>
                            {item.criteria.occupations.join(", ") ||
                              "All configured occupations"}
                            {item.criteria.places.length
                              ? " · " +
                                item.criteria.places
                                  .map(
                                    (place) =>
                                      place.name +
                                      " (" +
                                      place.modes.join(", ") +
                                      ")",
                                  )
                                  .join(", ")
                              : ""}
                          </p>
                          <ul>
                            {item.results.map((result) => (
                              <li key={result.source}>
                                {data.settings.sources.find(
                                  (source) => source.id === result.source,
                                )?.label ?? result.source}{" "}
                                · {result.state} · {result.count}
                              </li>
                            ))}
                          </ul>
                        </details>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">
                    Searches and the criteria used will appear here.
                  </p>
                )}
              </Panel>
            </>
          )}
          {view === "Documents & profile" && (
            <>
              <div className="page-header">
                <div>
                  <h1>Documents &amp; profile</h1>
                  <p>
                    Keep your original PDFs, CV details and application answers
                    together.
                  </p>
                </div>
              </div>
              <ProfileSettings {...props} />
            </>
          )}
          {view === "Search preferences" && (
            <>
              <div className="page-header">
                <div>
                  <h1>Search preferences</h1>
                  <p>
                    These criteria apply to your next scheduled or manual
                    search.
                  </p>
                </div>
              </div>
              <PreferenceSettings {...props} />
            </>
          )}
          {view === "Connections" && (
            <>
              <div className="page-header">
                <div>
                  <h1>Connections</h1>
                  <p>
                    Manage job-source credentials, inboxes and career-site
                    identities.
                  </p>
                </div>
              </div>
              <Connections {...props} />
              <BrowserSetup {...props} />
            </>
          )}
          {view === "Settings" && (
            <>
              <div className="page-header">
                <div>
                  <h1>Settings</h1>
                  <p>Manage the subscription and background session limits.</p>
                </div>
              </div>
              <ProviderSettings {...props} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
