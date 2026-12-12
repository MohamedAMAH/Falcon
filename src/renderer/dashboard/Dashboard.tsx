import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { m, useReducedMotion } from "framer-motion";
import { useStore } from "zustand";
import {
  Activity as ActivityIcon,
  Briefcase,
  ClipboardList,
  ListChecks,
  FileUser,
  Pause,
  Play,
  Plug,
  Rss,
  RefreshCw,
  Search,
  Sun,
  MapPinned,
  Workflow,
  Route,
  FileSearch,
} from "lucide-react";
import logo from "../../../assets/falcon.svg";
import { ErrorMessage, stamp, type ScreenProps } from "../ui";
import { fromSnapshot, laneLabels, workflowStages } from "./live";
import {
  cx,
  createDashboardNavigation,
  DashContext,
  type Dash,
  type Screen,
  type ConnectionTab,
} from "./state";
import { easeOut } from "../navigation-motion";
import { Today } from "./today";
import { AutomationPreview, ProfilePreview, SearchPreview } from "./previews";
import { Jobs } from "./jobs";
import { Applications } from "./applications";
import { Activity, Sources } from "./system";
import { ConnectionsScreen } from "./connections";
import { ProfileScreen } from "./profile";
import { AnswersScreen, SearchScreen } from "./you";
import { WorkflowScreen } from "./workflow";

const nav = [
  { id: "today", label: "Today", icon: Sun, group: "WORK" },
  { id: "jobs", label: "Jobs", icon: Briefcase, group: "WORK" },
  {
    id: "applications",
    label: "Applications",
    icon: ClipboardList,
    group: "WORK",
  },
  { id: "profile", label: "Profile", icon: FileUser, group: "YOU" },
  { id: "search", label: "Search", icon: Search, group: "YOU" },
  { id: "answers", label: "Answers", icon: ListChecks, group: "YOU" },
  { id: "workflow", label: "Workflow", icon: Route, group: "SYSTEM" },
  { id: "connections", label: "Connections", icon: Plug, group: "SYSTEM" },
  { id: "sources", label: "Sources", icon: Rss, group: "SYSTEM" },
  { id: "activity", label: "Activity", icon: ActivityIcon, group: "SYSTEM" },
  {
    id: "profile-preview",
    label: "Profile preview",
    icon: FileSearch,
    group: "PREVIEW",
  },
  {
    id: "search-preview",
    label: "Search preview",
    icon: MapPinned,
    group: "PREVIEW",
  },
  {
    id: "automation-preview",
    label: "Automation preview",
    icon: Workflow,
    group: "PREVIEW",
  },
] as const;

const order = (screen: Screen) => nav.findIndex((item) => item.id === screen);
const groups = ["WORK", "YOU", "SYSTEM", "PREVIEW"] as const;

function useVisibleClock(interval: number | null) {
  const [time, setTime] = useState(Date.now);
  useEffect(() => {
    if (interval === null) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const update = () => setTime(Date.now());
    const resume = () => {
      clearInterval(timer);
      if (document.hidden) return;
      update();
      timer = setInterval(update, interval);
    };
    resume();
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [interval]);
  return time;
}

function SearchCountdown({
  at,
  interval,
}: {
  at?: string | null;
  interval?: number;
}) {
  const time = useVisibleClock(at ? 1000 : null);
  if (!at) return interval === undefined ? "No search scheduled" : null;
  const remaining = Date.parse(at) - time;
  if (interval === undefined)
    return remaining <= 0
      ? "Next search due"
      : `Next search in ${Math.ceil(remaining / 60_000)} min`;
  if (interval <= 0) return null;
  const waited = Math.min(1, Math.max(0, 1 - remaining / interval));
  return (
    <span
      className="db-progress is-countdown"
      role="progressbar"
      aria-label="Time until the next search"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(waited * 100)}
    >
      <span style={{ width: `${waited * 100}%` }} />
    </span>
  );
}

export function Dashboard({
  data,
  run,
  error,
}: ScreenProps & { error: string }) {
  const [navigation] = useState(createDashboardNavigation);
  const {
    screen,
    selected,
    sourceFilter,
    jobSection,
    connectionTab,
    route,
    direction,
  } = useStore(navigation);
  const reduceMotion = useReducedMotion();
  const navRef = useRef<HTMLElement>(null);
  const main = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ top: number; height: number }>();
  useLayoutEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const measure = () => {
      const { height, top } = active.getBoundingClientRect();
      const offset = top - nav.getBoundingClientRect().top;
      setPill((old) =>
        old?.top === offset && old.height === height
          ? old
          : { top: offset, height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    observer.observe(active);
    return () => observer.disconnect();
  }, [screen]);
  useLayoutEffect(() => {
    if (route) main.current?.focus({ preventScroll: true });
  }, [route]);

  const time = useVisibleClock(60_000);
  const view = useMemo(() => fromSnapshot(data, time), [data, time]);
  const { preferredJobs, sources, attention } = view;
  const latest = data.searches[0];
  const searching = latest?.finished === null;
  const stages = workflowStages(data);
  const enabledStages = Object.values(stages).filter((stage) => stage.on);
  const paused =
    enabledStages.length > 0 && enabledStages.every((stage) => stage.paused);
  const active = sources.filter((source) => source.state !== "off");
  const healthy = active.filter(
    (source) => source.state === "ok" || source.state === "limited",
  ).length;
  const failed = active.filter((source) => source.state === "failed").length;
  const completed =
    latest?.results.filter(
      (result) => result.state !== "pending" && result.state !== "running",
    ).length ?? 0;
  const interval = data.settings.preferences.intervalMinutes * 60_000;
  const searchStatus = searching ? (
    `${completed} of ${latest.results.length} sources complete`
  ) : !stages.search.on ? (
    "Search off"
  ) : stages.search.paused ? (
    "Search paused"
  ) : (
    <SearchCountdown at={data.nextSearchAt} />
  );
  const search = () => void run({ type: "search" });
  const markSeen = () => {
    const through = preferredJobs.reduce(
      (last, job) => Math.max(last, job.id),
      0,
    );
    if (through > (data.jobsSeenThrough ?? 0))
      void run({ type: "mark-jobs-seen", through });
  };

  function navigate(
    nextScreen: Screen,
    job: number | null = null,
    source: string | null = null,
    section?: Dash["jobSection"],
    tab: ConnectionTab = "ai",
  ) {
    navigation.setState((current) => ({
      direction: order(nextScreen) >= order(current.screen) ? 1 : -1,
      screen: nextScreen,
      selected: job,
      jobSection: section,
      sourceFilter: source,
      connectionTab: tab,
      route: current.route + 1,
    }));
  }

  const dash: Dash = {
    ...view,
    data,
    run,
    go: (nextScreen, tab) => navigate(nextScreen, null, null, undefined, tab),
    openJob: (id, section) => navigate("jobs", id, null, section),
    selected,
    select: (id) => {
      navigation.setState({ selected: id, jobSection: undefined });
    },
    jobSection,
    searching,
    search,
    markSeen,
    browseSource: (source) => navigate("jobs", null, source),
    sourceFilter,
    connectionTab,
    error,
  };

  const badge: Partial<Record<Screen, string | number>> = {
    today: attention.length || "",
    jobs: preferredJobs.filter((job) => job.isNew).length || "",
    sources: failed ? "!" : "",
  };

  return (
    <DashContext.Provider value={dash}>
      <div className="db-app">
        <a className="skip" href="#workspace">
          Skip to workspace
        </a>
        <aside className="db-side">
          <div className="db-brand">
            <img src={logo} alt="" />
            <span>
              <strong>Falcon</strong>
              <small>Job search studio</small>
            </span>
          </div>
          <nav aria-label="Workspace" ref={navRef} className="db-navlist">
            {pill && (
              <span
                className="db-nav-pill"
                aria-hidden
                style={{
                  transform: `translateY(${pill.top}px)`,
                  height: pill.height,
                }}
              />
            )}
            {groups.map((group) => (
              <div key={group} className="db-nav-group">
                <h2>{group}</h2>
                {nav
                  .filter((item) => item.group === group)
                  .map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      className="db-nav"
                      aria-current={screen === id ? "page" : undefined}
                      onClick={() => navigate(id)}
                    >
                      <Icon size={17} />
                      <span>{label}</span>
                      {badge[id] &&
                        (id === "sources" ? (
                          <b
                            className="db-badge-fail"
                            role="img"
                            aria-label={`${failed} ${failed === 1 ? "source" : "sources"} failed`}
                          >
                            <svg
                              width="10"
                              height="10"
                              viewBox="0 0 10 10"
                              aria-hidden="true"
                            >
                              <path
                                d="M5 1.6v4"
                                stroke="currentColor"
                                strokeWidth="1.9"
                                strokeLinecap="round"
                              />
                              <circle
                                cx="5"
                                cy="8.2"
                                r="1.05"
                                fill="currentColor"
                              />
                            </svg>
                          </b>
                        ) : (
                          <b className="db-badge">{badge[id]}</b>
                        ))}
                    </button>
                  ))}
              </div>
            ))}
          </nav>
          {latest && (
            <div className="db-searchcard">
              <p>
                <i
                  className={cx(
                    "db-live",
                    searching
                      ? "is-running"
                      : (!stages.search.on || stages.search.paused) &&
                          "is-paused",
                  )}
                />
                <span>
                  {searching
                    ? "Searching"
                    : !stages.search.on
                      ? "Off"
                      : stages.search.paused
                        ? "Paused"
                        : "Live"}
                </span>
                <small>{searchStatus}</small>
              </p>
              {searching ? (
                <span className="db-progress">
                  <span
                    style={{
                      width: `${(completed / Math.max(1, latest.results.length)) * 100}%`,
                    }}
                  />
                </span>
              ) : (
                stages.search.on &&
                !stages.search.paused && (
                  <SearchCountdown at={data.nextSearchAt} interval={interval} />
                )
              )}
              <button
                type="button"
                className="db-primary w-full"
                onClick={search}
                disabled={
                  searching || !stages.search.on || stages.search.paused
                }
              >
                {searching ? (
                  <RefreshCw size={15} className="db-spin" />
                ) : (
                  <RefreshCw size={15} />
                )}
                <span>{searching ? "Searching…" : "Search now"}</span>
              </button>
              <small className="db-searchcard-foot">
                Last search {stamp(latest.started)}
              </small>
            </div>
          )}
        </aside>
        <m.main
          id="workspace"
          tabIndex={-1}
          ref={main}
          className="db-main"
          key={route}
          initial={reduceMotion ? false : { opacity: 0, y: direction * 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: easeOut }}
        >
          {error && <ErrorMessage message={error} />}
          {screen === "today" && <Today />}
          {screen === "jobs" && <Jobs />}
          {screen === "applications" && <Applications />}
          {screen === "sources" && <Sources />}
          {screen === "connections" && <ConnectionsScreen />}
          {screen === "activity" && <Activity />}
          {screen === "profile-preview" && <ProfilePreview />}
          {screen === "search-preview" && <SearchPreview />}
          {screen === "automation-preview" && <AutomationPreview />}
          {screen === "profile" && <ProfileScreen />}
          {screen === "search" && <SearchScreen />}
          {screen === "answers" && <AnswersScreen />}
          {screen === "workflow" && <WorkflowScreen />}
        </m.main>
        <footer className="db-statusbar">
          <span className="db-status-item">
            <i
              className={cx(
                "db-live",
                searching ? "is-running" : paused && "is-paused",
              )}
            />
            {paused && !searching ? "Background work paused" : searchStatus}
          </span>
          <span className={cx("db-status-item", failed > 0 && "is-alert")}>
            {failed
              ? `${failed} of ${active.length} sources failed`
              : latest
                ? `${healthy} of ${active.length} sources working`
                : `${active.length} sources enabled`}
          </span>
          <span className="db-status-item">
            {Object.entries(laneLabels)
              .map(
                ([lane, label]) =>
                  `${label} ${data.queues.filter((task) => task.lane === lane && task.state === "running").length}`,
              )
              .join(" · ")}
          </span>
          <button
            type="button"
            className="db-status-button"
            disabled={!enabledStages.length}
            onClick={() => void run({ type: "pause-all", paused: !paused })}
          >
            {paused ? <Play size={13} /> : <Pause size={13} />}
            {paused ? "Resume all" : "Pause all"}
          </button>
          {data.providerPause && (
            <span className="db-status-item db-status-end is-alert">
              Subscription paused until {stamp(data.providerPause)}
            </span>
          )}
        </footer>
      </div>
    </DashContext.Provider>
  );
}
