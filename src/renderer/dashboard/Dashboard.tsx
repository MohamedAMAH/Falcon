import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  Activity as ActivityIcon,
  Briefcase,
  ClipboardList,
  FileUser,
  Pause,
  Play,
  Plug,
  Radio,
  RefreshCw,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Sun,
  WandSparkles,
} from "lucide-react";
import logo from "../../../assets/falcon.svg";
import { ErrorMessage, stamp, type ScreenProps } from "../ui";
import { fromSnapshot, laneLabels } from "./live";
import {
  cx,
  DashContext,
  type Dash,
  type Screen,
  type SettingsTab,
} from "./state";
import { Today } from "./today";
import { Jobs } from "./jobs";
import { Applications } from "./applications";
import { Activity, Sources } from "./system";
import { SettingsScreen } from "./settings";
import { PreferencesScreen, ProfileScreen, TailoringScreen } from "./you";

const nav = [
  { id: "today", label: "Today", icon: Sun, group: "WORK" },
  { id: "jobs", label: "Jobs", icon: Briefcase, group: "WORK" },
  {
    id: "applications",
    label: "Applications",
    icon: ClipboardList,
    group: "WORK",
  },
  { id: "profile", label: "Profile and CV", icon: FileUser, group: "YOU" },
  {
    id: "tailoring",
    label: "Tailoring rules",
    icon: WandSparkles,
    group: "YOU",
  },
  {
    id: "preferences",
    label: "Preferences",
    icon: SlidersHorizontal,
    group: "YOU",
  },
  { id: "sources", label: "Sources", icon: Radio, group: "SYSTEM" },
  { id: "connections", label: "Connections", icon: Plug, group: "SYSTEM" },
  { id: "activity", label: "Activity", icon: ActivityIcon, group: "SYSTEM" },
  { id: "settings", label: "Settings", icon: SettingsIcon, group: "SYSTEM" },
] as const;

const order = (screen: Screen) => nav.findIndex((item) => item.id === screen);
const groups = [...new Set(nav.map((item) => item.group))];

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
  const [screen, setScreen] = useState<Screen>("today");
  const [selected, setSelected] = useState<number | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [jobSection, setJobSection] = useState<Dash["jobSection"]>();
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("search");
  const [route, setRoute] = useState(0);
  const [direction, setDirection] = useState(1);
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
  const { jobs, sources, attention } = view;
  const latest = data.searches[0];
  const searching = latest?.finished === null;
  const paused = Object.values(data.paused).every(Boolean);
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
  ) : data.paused.sorting ? (
    "Search paused"
  ) : (
    <SearchCountdown at={data.nextSearchAt} />
  );
  const search = () => void run({ type: "search" });
  const markSeen = () => {
    const through = jobs.reduce((last, job) => Math.max(last, job.id), 0);
    if (through > (data.jobsSeenThrough ?? 0))
      void run({ type: "mark-jobs-seen", through });
  };

  function navigate(
    nextScreen: Screen,
    job: number | null = null,
    source: string | null = null,
    section?: Dash["jobSection"],
    tab: SettingsTab = nextScreen === "connections" ? "ai" : "search",
  ) {
    setDirection(order(nextScreen) >= order(screen) ? 1 : -1);
    setScreen(nextScreen);
    setSelected(job);
    setJobSection(section);
    setSourceFilter(source);
    setSettingsTab(tab);
    setRoute((value) => value + 1);
  }

  const dash: Dash = {
    ...view,
    data,
    run,
    go: (nextScreen, tab) => navigate(nextScreen, null, null, undefined, tab),
    openJob: (id, section) => navigate("jobs", id, null, section),
    selected,
    select: (id) => {
      setSelected(id);
      setJobSection(undefined);
    },
    jobSection,
    searching,
    search,
    markSeen,
    browseSource: (source) => navigate("jobs", null, source),
    sourceFilter,
    settingsTab,
    error,
  };

  const badge: Partial<Record<Screen, string | number>> = {
    today: attention.length || "",
    jobs: jobs.filter((job) => job.isNew).length || "",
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
                      {badge[id] && (
                        <b
                          className={cx(
                            "db-badge",
                            id === "sources" && "is-alert",
                          )}
                        >
                          {badge[id]}
                        </b>
                      )}
                    </button>
                  ))}
              </div>
            ))}
          </nav>
          <div className="db-searchcard">
            <p>
              <i
                className={cx(
                  "db-live",
                  searching ? "is-running" : data.paused.sorting && "is-paused",
                )}
              />
              <span>
                {searching
                  ? "Searching"
                  : data.paused.sorting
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
              !data.paused.sorting && (
                <SearchCountdown at={data.nextSearchAt} interval={interval} />
              )
            )}
            <button
              type="button"
              className="db-primary db-wide"
              onClick={search}
              disabled={searching || data.paused.sorting}
            >
              {searching ? (
                <RefreshCw size={15} className="db-spin" />
              ) : (
                <RefreshCw size={15} />
              )}
              <span>{searching ? "Searching…" : "Search now"}</span>
            </button>
            <small className="db-searchcard-foot">
              {latest
                ? `Last search ${stamp(latest.started)}`
                : "No search yet"}
            </small>
          </div>
        </aside>
        <main
          id="workspace"
          tabIndex={-1}
          ref={main}
          className="db-main"
          key={route}
          style={{ "--enter-y": `${direction * 14}px` } as CSSProperties}
        >
          {error && <ErrorMessage message={error} />}
          {screen === "today" && <Today />}
          {screen === "jobs" && <Jobs />}
          {screen === "applications" && <Applications />}
          {screen === "sources" && <Sources />}
          {screen === "connections" && <SettingsScreen connections />}
          {screen === "activity" && <Activity />}
          {screen === "profile" && <ProfileScreen />}
          {screen === "tailoring" && <TailoringScreen />}
          {screen === "preferences" && <PreferencesScreen />}
          {screen === "settings" && <SettingsScreen />}
        </main>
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
