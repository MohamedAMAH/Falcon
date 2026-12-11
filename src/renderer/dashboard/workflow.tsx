import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  FilePen,
  Inbox,
  ListFilter,
  Pause,
  Play,
  Power,
  Search,
  Send,
  type LucideIcon,
} from "lucide-react";
import {
  DEFAULT_CONCURRENCY,
  MAX_CONCURRENCY,
  type ConcurrencyField,
  type Lane,
  type QueueItem,
  type SwitchableStage,
} from "../../shared/types";
import { JobsField } from "../setup-engine";
import { Switch } from "../setup/steps";
import { matchingCvPageCounts, uploadedCvLayout } from "../../shared/setup-cv";
import { Panel, SegPill } from "./ui";
import { isActive, workflowStages } from "./live";
import { cx, useDash } from "./state";
import { ApplicationAnswers } from "./you";

type Status = "running" | "idle" | "paused" | "off" | "blocked";
type StationId = "search" | Lane | "inbox";

const statusLabel: Record<Status, string> = {
  running: "Running",
  idle: "Idle",
  paused: "Paused",
  off: "Off",
  blocked: "Waiting",
};

interface Station {
  id: StationId;
  name: string;
  icon: LucideIcon;
  status: Status;
  /** One or two words under the station. */
  short: string;
  /** Queued work, shown as a small count on the station. */
  waiting: number;
  about: string;
  tasks: QueueItem[];
  /** Part of the pipeline. Off steps are skipped and Resume all leaves them off. */
  on: boolean;
  paused: boolean;
  /** Why the switch cannot be flipped, if it cannot. */
  locked?: string;
  setOn: (on: boolean) => void;
  setPaused: (paused: boolean) => void;
}

function useNow(interval: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), interval);
    return () => window.clearInterval(timer);
  }, [interval]);
  return now;
}

function until(at: string, now: number) {
  const minutes = Math.ceil((Date.parse(at) - now) / 60_000);
  if (minutes <= 0) return "Soon";
  if (minutes < 60) return `In ${minutes} min`;
  if (minutes < 1440) return `In ${Math.round(minutes / 60)} h`;
  return `In ${Math.round(minutes / 1440)} d`;
}

const listJoin = (parts: string[]) =>
  parts.length < 2
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

function Track({ flowing }: { flowing: boolean }) {
  return (
    <span
      className={cx("wf-track", flowing && "is-flowing")}
      aria-hidden="true"
    >
      <i />
      <i />
      <i />
    </span>
  );
}

function RunningJobs({ tasks }: { tasks: QueueItem[] }) {
  const { data, openJob } = useDash();
  const jobs = useMemo(
    () => new Map(data.jobs.map((job) => [job.id, job])),
    [data.jobs],
  );
  const running = tasks.filter((task) => task.state === "running");
  if (!running.length) return null;
  return (
    <ul className="wf-jobs">
      {running.slice(0, 3).map((task) => {
        const job = jobs.get(task.jobId);
        return (
          <li key={task.id}>
            <button type="button" onClick={() => openJob(task.jobId)}>
              <strong>{job?.title ?? "Posting"}</strong>
              {job?.company && <small>{job.company}</small>}
            </button>
          </li>
        );
      })}
      {running.length > 3 && (
        <li className="wf-jobs-more">and {running.length - 3} more</li>
      )}
    </ul>
  );
}

function Ring({ share, children }: { share: number; children: ReactNode }) {
  const size = 96;
  const stroke = 7;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <div className="wf-ring">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          className="wf-ring-track"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          className="wf-ring-fill"
          strokeWidth={stroke}
          strokeDasharray={length}
          strokeDashoffset={length * (1 - Math.min(1, Math.max(0, share)))}
        />
      </svg>
      <span>{children}</span>
    </div>
  );
}

const DAY = 1440;
const presets = [
  { minutes: 30, label: "30 min" },
  { minutes: 60, label: "1 hour" },
  { minutes: 120, label: "2 hours" },
  { minutes: DAY, label: "1 day" },
];

/* The dashboard's segmented control. Other opens a number with hours or days. */
function IntervalSeg({
  value,
  onChange,
}: {
  value: number;
  onChange: (minutes: number) => void;
}) {
  const preset = presets.some((option) => option.minutes === value);
  const [other, setOther] = useState(!preset);
  const [unit, setUnit] = useState<"hours" | "days">(
    value % DAY === 0 && value > DAY ? "days" : "hours",
  );
  const size = unit === "days" ? DAY : 60;
  const [typed, setTyped] = useState<string | null>(null);
  const max = unit === "days" ? 30 : 72;
  const suggested = preset
    ? 3
    : Math.min(max, Math.max(1, Math.round(value / size)));
  return (
    <div className="wf-interval">
      <div className="db-seg" role="group" aria-label="Search interval">
        <SegPill />
        {presets.map((option) => (
          <button
            key={option.minutes}
            type="button"
            aria-pressed={!other && value === option.minutes}
            onClick={() => {
              setOther(false);
              setTyped(null);
              onChange(option.minutes);
            }}
          >
            {option.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={other}
          onClick={() => setOther(true)}
        >
          Other
        </button>
      </div>
      <div
        className={cx("sp-collapse wf-every", other && "is-open")}
        aria-hidden={!other}
      >
        <div className="sp-collapse-body">
          <div className="wf-every-row">
            <span>Every</span>
            <input
              className="wf-num"
              type="text"
              inputMode="numeric"
              maxLength={2}
              aria-label={`Number of ${unit}`}
              tabIndex={other ? 0 : -1}
              value={typed ?? String(suggested)}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, "");
                setTyped(digits);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              onBlur={(event) => {
                if (typed === null) return;
                if (
                  event.relatedTarget instanceof HTMLButtonElement &&
                  event.relatedTarget.closest(".wf-interval") ===
                    event.currentTarget.closest(".wf-interval")
                )
                  return;
                if (!typed) {
                  setTyped(null);
                  return;
                }
                const count = Math.min(max, Math.max(1, Number(typed)));
                const minutes = count * size;
                if (minutes !== value) onChange(minutes);
                setTyped(String(count));
              }}
            />
            <div className="db-seg" role="group" aria-label="Unit">
              <SegPill />
              {(["hours", "days"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  tabIndex={other ? 0 : -1}
                  aria-pressed={unit === option}
                  onClick={() => {
                    setUnit(option);
                    const count = Math.min(
                      option === "days" ? 30 : 72,
                      Number(typed ?? suggested) || 1,
                    );
                    setTyped(String(count));
                    const minutes = count * (option === "days" ? DAY : 60);
                    if (minutes !== value) onChange(minutes);
                  }}
                >
                  {option === "hours" ? "Hours" : "Days"}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ScheduleCard({ now }: { now: number }) {
  const { data, run, searching } = useDash();
  const { preferences } = data.settings;
  const interval = preferences.intervalMinutes;
  const latest = data.searches[0];
  const off = !!data.stagesOff?.search;
  const paused = !!data.searchPaused;
  const total = latest?.results.length ?? 0;
  const done = searching
    ? latest!.results.filter(
        (result) => result.state !== "pending" && result.state !== "running",
      ).length
    : 0;
  const span = interval * 60_000;
  const lastRun = data.searches.find((item) => item.finished);
  const remaining = data.nextSearchAt
    ? Date.parse(data.nextSearchAt) - now
    : null;
  const share = searching
    ? total
      ? done / total
      : 0
    : remaining === null || off || paused
      ? 0
      : 1 - remaining / span;
  const minutes =
    remaining === null ? null : Math.max(0, Math.ceil(remaining / 60_000));
  const big = searching
    ? `${done}/${total}`
    : off
      ? "Off"
      : paused
        ? "Paused"
        : minutes === null
          ? "–"
          : minutes >= 120
            ? `${Math.round(minutes / 60)} h`
            : `${minutes} min`;
  const label = searching
    ? "Searching now"
    : off
      ? "Search is off"
      : paused
        ? "Search is paused"
        : minutes === null
          ? "No search scheduled"
          : "Until the next search";
  const gmail = data.connections.filter(({ kind }) => kind === "gmail");
  return (
    <Panel
      title="Schedule"
      note="When Falcon searches and checks your inbox"
      className="wf-card"
    >
      <div className="wf-next">
        <Ring share={share}>
          <strong>{big}</strong>
        </Ring>
        <div className="wf-next-text">
          <strong>{label}</strong>
          <small>
            {data.inboxChecking
              ? "Checking Gmail."
              : !gmail.length
                ? "Connect Gmail to check replies."
                : data.stagesOff?.inbox
                  ? "Gmail checks are off."
                  : data.inboxPaused
                    ? "Gmail checks are paused."
                    : gmail.every(
                          ({ gmailReconnectReason }) => gmailReconnectReason,
                        )
                      ? "Reconnect Gmail to check replies."
                      : data.nextInboxAt
                        ? `Next Gmail check at ${new Intl.DateTimeFormat("en-GB", { timeStyle: "short" }).format(new Date(data.nextInboxAt))}.`
                        : "Gmail is checked every hour."}
          </small>
        </div>
      </div>
      <div className="wf-field">
        <strong>How often Falcon searches</strong>
        <IntervalSeg
          value={interval}
          onChange={(minutes) => {
            if (minutes !== interval)
              void run({ type: "search-interval", minutes });
          }}
        />
      </div>
      <p className="wf-card-foot">
        {lastRun
          ? `Last search finished ${new Intl.DateTimeFormat("en-GB", {
              dateStyle: "medium",
              timeStyle: "short",
            }).format(
              new Date(lastRun.finished!),
            )} and found ${lastRun.results.reduce((sum, result) => sum + result.count, 0)} postings.`
          : "Falcon has not finished a search yet."}
      </p>
      {data.launchAtLogin !== undefined && (
        <div className="pv-row">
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
        </div>
      )}
    </Panel>
  );
}

const phases: {
  lane: Lane;
  field: ConcurrencyField;
  name: string;
  icon: LucideIcon;
}[] = [
  { lane: "sorting", field: "concurrency", name: "Sorting", icon: ListFilter },
  {
    lane: "tailoring",
    field: "tailoringConcurrency",
    name: "Tailoring",
    icon: FilePen,
  },
  {
    lane: "applying",
    field: "applyingConcurrency",
    name: "Applying",
    icon: Send,
  },
];

function CapacityCard() {
  const { data, run } = useDash();
  return (
    <Panel
      title="Jobs at once"
      note="How many jobs each step works on side by side"
      className="wf-card"
    >
      <ul className="wf-capacity">
        {phases.map(({ lane, field, name, icon: Icon }) => {
          const limit = data.settings[field];
          const running = data.queues.filter(
            (task) => task.lane === lane && task.state === "running",
          ).length;
          return (
            <li key={lane}>
              <span className="wf-capacity-icon" aria-hidden="true">
                <Icon size={16} />
              </span>
              <span className="wf-capacity-text">
                <strong>{name}</strong>
                <small>
                  Recommended {DEFAULT_CONCURRENCY[field]}, up to{" "}
                  {MAX_CONCURRENCY[field]}.
                  {limit !== DEFAULT_CONCURRENCY[field] && (
                    <button
                      type="button"
                      onClick={() =>
                        void run({
                          type: "settings",
                          patch: { [field]: DEFAULT_CONCURRENCY[field] },
                        })
                      }
                    >
                      Use {DEFAULT_CONCURRENCY[field]}
                    </button>
                  )}
                </small>
                <span className="wf-capacity-meter" aria-hidden="true">
                  <span
                    style={{
                      width: `${Math.min(100, (running / limit) * 100)}%`,
                    }}
                  />
                </span>
              </span>
              <span className="wf-capacity-now">{running} running</span>
              <JobsField
                label={`${name}: jobs at once`}
                value={limit}
                max={MAX_CONCURRENCY[field]}
                disabled={false}
                commitOnBlur
                onChange={(value) =>
                  void run({ type: "settings", patch: { [field]: value } })
                }
              />
            </li>
          );
        })}
      </ul>
      <p className="wf-card-foot">
        Higher finishes sooner but uses more of your AI limits.
      </p>
    </Panel>
  );
}

export function WorkflowScreen() {
  const { data, run, go, searching } = useDash();
  const now = useNow(30_000);
  const { settings } = data;
  const profile = settings.profile;
  const controls = workflowStages(data);
  const latest = data.searches[0];
  const sources = settings.sources.filter((source) => source.enabled).length;
  const done = searching
    ? latest!.results.filter(
        (result) => result.state !== "pending" && result.state !== "running",
      ).length
    : 0;
  const tailors = controls.tailoring.on;
  const layout = uploadedCvLayout(profile);
  const canTailor =
    layout &&
    matchingCvPageCounts(layout) &&
    profile.approved.en &&
    profile.approved.de;
  const hasCv = data.documents.some(
    (item) => item.kind === "cv" && item.id === profile.source,
  );
  const gmail = data.connections.filter((item) => item.kind === "gmail");
  const reconnect = gmail.some((item) => item.gmailReconnectReason);

  const switchStage = (stage: SwitchableStage) => (on: boolean) =>
    void run({ type: "stage-off", stage, off: !on });
  const pauseLane = (lane: Lane) => (paused: boolean) =>
    void run({ type: "pause", lane, paused });
  const pauseStage = (stage: "search" | "inbox") => (paused: boolean) =>
    void run({ type: "pause-stage", stage, paused });

  const status = (
    on: boolean,
    paused: boolean,
    running: boolean,
    blocked = false,
  ): Status =>
    running
      ? "running"
      : !on
        ? "off"
        : paused
          ? "paused"
          : blocked
            ? "blocked"
            : "idle";

  const lane = (
    id: Lane,
    name: string,
    icon: LucideIcon,
    about: string,
    on: boolean,
    setOn: (on: boolean) => void,
    locked?: string,
  ): Station => {
    const tasks = data.queues.filter(
      (task) => task.lane === id && isActive(task),
    );
    const running = tasks.filter((task) => task.state === "running").length;
    const waiting = tasks.length - running;
    const paused = controls[id].paused;
    const state = status(
      on,
      paused,
      running > 0,
      tasks.some((task) => task.state === "waiting"),
    );
    return {
      id,
      name,
      icon,
      status: state,
      short:
        state === "running"
          ? `${running} running`
          : state === "blocked"
            ? "Waiting"
            : state === "idle"
              ? waiting
                ? `${waiting} queued`
                : "Idle"
              : state === "off"
                ? "Off"
                : "Paused",
      waiting,
      about,
      tasks,
      on,
      paused,
      locked,
      setOn,
      setPaused: pauseLane(id),
    };
  };

  const searchState = status(
    controls.search.on,
    controls.search.paused,
    searching,
  );
  const inboxState = status(
    controls.inbox.on,
    controls.inbox.paused,
    !!data.inboxChecking,
    gmail.length > 0 && gmail.every((item) => item.gmailReconnectReason),
  );

  const stations: Station[] = [
    {
      id: "search",
      name: "Search",
      icon: Search,
      status: searchState,
      short:
        searchState === "running"
          ? `${done} of ${latest!.results.length}`
          : searchState === "idle"
            ? !sources
              ? "No sources"
              : data.nextSearchAt
                ? until(data.nextSearchAt, now)
                : "Idle"
            : statusLabel[searchState],
      waiting: 0,
      about: `Looks for new postings on ${sources} sources.`,
      tasks: [],
      ...controls.search,
      setOn: switchStage("search"),
      setPaused: pauseStage("search"),
    },
    lane(
      "sorting",
      "Sorting",
      ListFilter,
      "Reads each posting and decides whether it fits you.",
      controls.sorting.on,
      switchStage("sorting"),
    ),
    lane(
      "tailoring",
      "Tailoring",
      FilePen,
      tailors
        ? "Writes a CV for each job you choose."
        : "Off: Falcon sends your original CV as it is.",
      tailors,
      (on) => void run({ type: "tailoring-mode", enabled: on }),
      tailors
        ? hasCv
          ? undefined
          : "Upload your original CV in Profile first."
        : canTailor
          ? undefined
          : "Tailoring needs an approved LaTeX CV.",
    ),
    lane(
      "applying",
      "Applying",
      Send,
      "Sends the applications you approve.",
      controls.applying.on,
      switchStage("applying"),
    ),
    {
      id: "inbox",
      name: "Inbox",
      icon: Inbox,
      status: inboxState,
      short: !gmail.length
        ? "Not connected"
        : inboxState === "blocked"
          ? "Reconnect"
          : inboxState === "idle"
            ? data.nextInboxAt
              ? until(data.nextInboxAt, now)
              : "Hourly"
            : statusLabel[inboxState],
      waiting: 0,
      about: "Matches replies in Gmail to your applications.",
      tasks: [],
      ...controls.inbox,
      locked: gmail.length ? undefined : "Connect Gmail first.",
      setOn: switchStage("inbox"),
      setPaused: pauseStage("inbox"),
    },
  ];

  const busy = stations.filter((station) => station.status === "running");

  // Pause all covers the steps that are on; off steps stay as they are.
  const live = stations.filter((station) => station.on);
  const allPaused = live.length > 0 && live.every((station) => station.paused);

  const count = (station: Station) =>
    station.tasks.filter((task) => task.state === "running").length;
  const doing: Record<StationId, (n: number) => string> = {
    search: () => "searching",
    sorting: (n) => `sorting ${n} ${n === 1 ? "job" : "jobs"}`,
    tailoring: (n) => `tailoring ${n} ${n === 1 ? "CV" : "CVs"}`,
    applying: (n) => `applying to ${n} ${n === 1 ? "job" : "jobs"}`,
    inbox: () => "checking Gmail",
  };
  const headline = busy.length
    ? `Falcon is ${listJoin(busy.map((station) => doing[station.id](count(station))))}.`
    : allPaused
      ? "Everything is paused."
      : "All quiet right now.";
  const waiting = stations.reduce(
    (sum, station) => sum + (station.on ? station.waiting : 0),
    0,
  );
  const overview = [
    `${live.length} of ${stations.length} steps are on`,
    waiting > 0 &&
      `${waiting} ${waiting === 1 ? "job is" : "jobs are"} waiting`,
  ]
    .filter(Boolean)
    .join(", and ");

  return (
    <div className="db-page wf-page">
      <header className="db-head">
        <div>
          <h1>Workflow</h1>
          <p>
            Follow each job from search to inbox. Click a step to switch it on
            or off, and pause one when you need a break.
          </p>
        </div>
      </header>

      <section className="db-panel wf-line-panel">
        <ol className="wf-line">
          {stations.map((station, index) => {
            const Icon = station.icon;
            const previous = stations[index - 1];
            const hint = station.locked
              ? station.locked
              : `${station.about} Click to switch it ${station.on ? "off" : "on"}.`;
            return (
              <Fragment key={station.id}>
                {previous && (
                  <li className="wf-gap" aria-hidden="true">
                    <Track
                      flowing={
                        previous.status === "running" ||
                        station.status === "running"
                      }
                    />
                  </li>
                )}
                <li className={cx("wf-station", `is-${station.status}`)}>
                  <button
                    type="button"
                    className="wf-pick"
                    role="switch"
                    aria-checked={station.on}
                    aria-label={`${station.name}: ${station.short}`}
                    aria-description={hint}
                    title={hint}
                    disabled={!!station.locked}
                    onClick={() => station.setOn(!station.on)}
                  >
                    <span className="wf-dot">
                      <Icon size={22} strokeWidth={1.8} />
                      <span className="wf-overlay" aria-hidden="true">
                        <Power size={24} strokeWidth={2.4} />
                      </span>
                      {station.waiting > 0 && station.on && (
                        <span className="wf-count">{station.waiting}</span>
                      )}
                    </span>
                    <strong>{station.name}</strong>
                    <small>{station.short}</small>
                  </button>
                  <div className="wf-controls">
                    {station.id === "inbox" && (!gmail.length || reconnect) ? (
                      <button
                        type="button"
                        className="wf-pause"
                        onClick={() => go("connections", "gmail")}
                      >
                        {reconnect ? "Reconnect" : "Connect"}
                      </button>
                    ) : (
                      station.on && (
                        <button
                          type="button"
                          className="wf-pause"
                          aria-pressed={station.paused}
                          aria-label={`${station.paused ? "Resume" : "Pause"} ${station.name.toLowerCase()}`}
                          onClick={() => station.setPaused(!station.paused)}
                        >
                          {station.paused ? (
                            <Play size={12} />
                          ) : (
                            <Pause size={12} />
                          )}
                          {station.paused ? "Resume" : "Pause"}
                        </button>
                      )
                    )}
                  </div>
                </li>
              </Fragment>
            );
          })}
        </ol>

        <div className="wf-detail">
          <div className="wf-detail-text">
            <h2 aria-live="polite">{headline}</h2>
            <p>{overview}.</p>
          </div>
          <RunningJobs tasks={stations.flatMap((station) => station.tasks)} />
          <div className="wf-detail-actions">
            <button
              type="button"
              className="db-primary"
              disabled={!live.length}
              onClick={() =>
                void run({ type: "pause-all", paused: !allPaused })
              }
            >
              {allPaused ? <Play size={14} /> : <Pause size={14} />}
              {allPaused ? "Resume all" : "Pause all"}
            </button>
          </div>
        </div>
      </section>

      <div className="wf-cards">
        <ScheduleCard now={now} />
        <CapacityCard />
      </div>
      <ApplicationAnswers />
    </div>
  );
}
