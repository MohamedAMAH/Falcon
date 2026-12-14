import { Fragment, useEffect, useMemo, useRef, useState } from "react";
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
} from "../../../shared/types";
import { JobsField } from "../../setup/setup-engine";
import { Switch } from "../../setup/steps";
import { matchingCvPageCounts, uploadedCvLayout } from "../../../shared/setup-cv";
import {
  customIntervalMinutes,
  searchSchedule,
  SEARCH_INTERVAL_PRESETS,
  type CustomSearchInterval,
  type SearchScheduleChange,
} from "../../../shared/search-schedule";
import { stamp } from "../../ui";
import { Panel, SegPill } from "../ui";
import { isActive, workflowStages } from "../live";
import { cx, useDash } from "../state";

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

const HOUR = 60;
const DAY = 1440;
const stops = SEARCH_INTERVAL_PRESETS;
const otherStop = stops.length + 1;

function every(minutes: number) {
  if (minutes % DAY === 0)
    return minutes === DAY ? "Once a day" : `Every ${minutes / DAY} days`;
  if (minutes % HOUR === 0)
    return minutes === HOUR ? "Every hour" : `Every ${minutes / HOUR} hours`;
  return `Every ${minutes} minutes`;
}

const short = (minutes: number) =>
  minutes % DAY === 0
    ? `${minutes / DAY}d`
    : minutes % HOUR === 0
      ? `${minutes / HOUR}h`
      : `${minutes}m`;

const shortTime = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
});
const datedTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const clock = (time: number, withDay: boolean) =>
  (withDay ? datedTime : shortTime).format(time);

/* Keep the first marker and thin out the rest when the view spans many checks. */
function ahead(first: number | null, step: number, end: number) {
  if (first === null || first > end) return [];
  const stride = step * Math.max(1, Math.ceil((end - first) / (39 * step)));
  const times: number[] = [];
  for (let time = first; time <= end; time += stride) times.push(time);
  return times;
}

type IntervalInput = { count: string; unit: CustomSearchInterval["unit"] };

function customInterval(input: IntervalInput): CustomSearchInterval | undefined {
  const count = Number(input.count);
  if (!Number.isInteger(count) || count < 1) return;
  return {
    count: Math.min(input.unit === "days" ? 30 : 72, count),
    unit: input.unit,
  };
}

function IntervalEditor({
  value,
  onChange,
  onCommit,
  onCancel,
}: {
  value: IntervalInput;
  onChange: (value: IntervalInput) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const { count, unit } = value;
  const max = unit === "days" ? 30 : 72;
  return (
    <span
      className="wf-every-edit"
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (!event.currentTarget.contains(next) && !next?.classList.contains("wf-slider"))
          onCommit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement)
          onCommit();
        if (event.key === "Escape") onCancel();
      }}
    >
      Every
      <input
        className="sp-input wf-every-num"
        type="text"
        inputMode="numeric"
        maxLength={2}
        aria-label={`Number of ${unit}, 1 to ${max}`}
        value={count}
        onChange={(event) =>
          onChange({ ...value, count: event.target.value.replace(/\D/g, "") })
        }
      />
      <span className="db-seg" role="group" aria-label="Unit">
        <SegPill />
        {(["hours", "days"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={unit === option}
            onClick={() => onChange({ ...value, unit: option })}
          >
            {option === "hours" ? "Hours" : "Days"}
          </button>
        ))}
      </span>
    </span>
  );
}

function ScheduleCard({ now }: { now: number }) {
  const { data, run, searching } = useDash();
  const saved = searchSchedule(data.settings);
  const savedMinutes = data.settings.preferences.intervalMinutes;
  const [saving, setSaving] = useState<SearchScheduleChange | null>(null);
  const [dragStop, setDragStop] = useState<number | null>(null);
  const dragging = useRef(false);
  const [draft, setDraft] = useState<IntervalInput | null>(null);
  const pending = useRef<{ custom: CustomSearchInterval; timer: number } | null>(null);
  const mode = saving?.mode ?? saved.mode;
  const minutes = saving?.mode === "preset" ? saving.minutes : savedMinutes;
  const custom = saving?.mode === "custom" ? saving.custom ?? saved.custom : saved.custom;
  const position = dragStop ?? (
    mode === "manual" ? 0 : mode === "custom" ? otherStop : stops.indexOf(minutes) + 1
  );
  const manual = position === 0;
  const onOther = position === otherStop;
  const editor = draft ?? { count: custom ? String(custom.count) : "", unit: custom?.unit ?? "hours" };
  const previewCustom = (draft && customInterval(draft)) || custom;
  const interval = manual ? null : onOther
    ? previewCustom ? customIntervalMinutes(previewCustom) : null
    : stops[position - 1];

  const save = async (change: SearchScheduleChange) => {
    setSaving(change);
    await run({ type: "search-schedule", change });
    setSaving((current) => (current === change ? null : current));
  };
  const cancelEdit = () => {
    window.clearTimeout(pending.current?.timer);
    pending.current = null;
    setDraft(null);
  };
  const commitEdit = () => {
    const change = pending.current?.custom;
    cancelEdit();
    if (change) void save({ mode: "custom", custom: change });
  };
  const edit = (value: IntervalInput) => {
    setDraft(value);
    window.clearTimeout(pending.current?.timer);
    const change = customInterval(value);
    pending.current = change
      ? { custom: change, timer: window.setTimeout(commitEdit, 650) }
      : null;
  };
  useEffect(() => () => {
    const change = pending.current;
    if (!change) return;
    window.clearTimeout(change.timer);
    pending.current = null;
    void run({ type: "search-schedule", change: { mode: "custom", custom: change.custom } });
  }, [run]);
  const choose = (index: number) => {
    cancelEdit();
    if (index === 0) void save({ mode: "manual" });
    else if (index === otherStop) void save({ mode: "custom" });
    else void save({ mode: "preset", minutes: stops[index - 1] });
  };

  const latest = data.searches[0];
  const total = latest?.results.length ?? 0;
  const done = searching
    ? (latest?.results.filter(
        (result) => result.state !== "pending" && result.state !== "running",
      ).length ?? 0)
    : 0;
  const lastRun = data.searches.find((item) => item.finished && !item.retry);
  const searchOff = !!data.stagesOff?.search;
  const searchPaused = !!data.searchPaused;
  const gmail = data.connections.filter(({ kind }) => kind === "gmail");
  const inboxNote = data.inboxChecking
    ? "Checking now"
    : data.stagesOff?.inbox
      ? "Off"
      : !gmail.length
        ? "Not connected"
        : data.inboxPaused
          ? "Paused"
          : gmail.every(({ gmailReconnectReason }) => gmailReconnectReason)
            ? "Reconnect Gmail"
            : null;

  // Preview regular interval changes from the current anchor. Leaving Manual
  // starts a fresh wait, even if an earlier run finished long ago.
  const anchor = saved.mode === "manual" ? now : Math.max(
    Date.parse(lastRun?.finished ?? "") || 0,
    Date.parse(saved.startFrom ?? "") || 0,
  );
  const nextSearch =
    interval !== null && !searching && !searchOff && !searchPaused &&
      data.settings.sources.some(({ enabled }) => enabled)
      ? data.nextSearchAt
        ? Date.parse(data.nextSearchAt) + (interval - savedMinutes) * 60_000
        : anchor ? anchor + interval * 60_000 : null
      : null;
  const nextCheck =
    !inboxNote && data.nextInboxAt ? Date.parse(data.nextInboxAt) : null;

  /* Keep the next run in view even for a long custom wait. */
  const span = Math.max(
    Math.min(8 * DAY, Math.max(6 * HOUR, (interval ?? HOUR) * 4)) * 60_000,
    nextSearch === null ? 0 : (nextSearch - now) * 1.65,
  );
  const start = now - span / 3;
  const end = start + span;
  const at = (time: number) =>
    `${Math.min(100, Math.max(0, ((time - start) / span) * 100))}%`;
  const withDay = span > DAY * 60_000;

  const upcoming = ahead(
    nextSearch === null ? null : Math.max(now, nextSearch),
    (interval ?? HOUR) * 60_000,
    end,
  );
  const runs = data.searches
    .filter(
      (item) =>
        Date.parse(item.finished ?? new Date(now).toISOString()) >= start,
    )
    .map((item) => ({
      id: item.id,
      from: Math.max(start, Date.parse(item.started)),
      to: item.finished ? Date.parse(item.finished) : now,
      live: !item.finished,
      retry: item.retry,
    }));
  const checkTime = nextCheck === null ? null : Math.max(now, nextCheck);
  const checks = ahead(checkTime, HOUR * 60_000, end);
  const gmailStatus =
    inboxNote ??
    (checkTime === null ? "Waiting for the next check" : `Next check at ${clock(checkTime, false)}`);

  const headline = searching
    ? "Searching now"
    : searchOff
      ? "Search is off"
      : searchPaused
        ? "Search is paused"
        : manual
          ? "Manual search"
          : interval === null
            ? "Enter a custom interval"
            : nextSearch
              ? nextSearch <= now
                ? "Next search soon"
                : until(new Date(nextSearch).toISOString(), now).replace(
                    /^In/,
                    "Next search in",
                  )
              : "No search scheduled";
  const sub = searching
    ? total
      ? `${done} of ${total} sources finished.`
      : "Starting collection."
    : manual && !searchOff && !searchPaused
      ? "Use Search now to start a search."
      : nextSearch && interval !== null
        ? nextSearch <= now
          ? `${every(interval)} after collection finishes.`
          : `At ${clock(nextSearch, new Date(nextSearch).toDateString() !== new Date(now).toDateString())}.`
        : lastRun?.finished
          ? `Last search ended ${stamp(lastRun.finished)}.`
          : "No search has finished yet.";

  return (
    <Panel title="Schedule" className="wf-card">
      <div className="wf-when">
        <strong aria-live="polite">{headline}</strong>
        <small>{sub}</small>
      </div>

      <div
        className="wf-timeline"
        role="img"
        aria-label={`Search and Gmail timeline. ${headline}. Gmail. ${gmailStatus}.`}
      >
        <div className="wf-lane">
          <span className="wf-lane-name">
            <Search size={14} /> Search
          </span>
          <div className="wf-lane-track">
            {runs.map((item) => (
              <i
                key={item.id}
                className={cx("wf-run", item.live && "is-live")}
                style={{
                  left: at(item.from),
                  width: `max(6px, calc(${at(item.to)} - ${at(item.from)}))`,
                }}
                title={`${item.retry ? "Source retry" : "Search"} · ${item.live ? "In progress" : `Ended at ${clock(item.to, withDay)}`}`}
              />
            ))}
            {upcoming.map((time, index) => (
              <i
                key={time}
                className={cx("wf-next", index === 0 && "is-first")}
                style={{ left: at(time) }}
                title={`${index === 0 ? "Next search" : "Estimated search"} · ${clock(time, withDay)}`}
              />
            ))}
            {!searching && (searchOff || searchPaused || manual) && (
              <em>{searchOff ? "Off" : searchPaused ? "Paused" : "Manual"}</em>
            )}
          </div>
        </div>
        <div className="wf-lane">
          <span className="wf-lane-name">
            <Inbox size={14} /> Gmail
          </span>
          <div className="wf-lane-track">
            {checks.map((time) => (
              <i
                key={time}
                className="wf-check"
                style={{ left: at(time) }}
                title={`Gmail check · ${clock(time, withDay)}`}
              />
            ))}
            {inboxNote && <em>{inboxNote}</em>}
          </div>
        </div>
        <div className="wf-axis">
          <span>{clock(start, withDay)}</span>
          <span className="wf-now" style={{ left: at(now) }}>
            Now
          </span>
          <span>{clock(end, withDay)}</span>
        </div>
        <span
          className="wf-now-line"
          style={{
            left: `calc(76px + (100% - 76px) * ${(now - start) / span})`,
          }}
        />
      </div>

      <div
        className="wf-every"
        style={{ ["--wf-stop-count" as string]: otherStop + 1 }}
      >
        <div className="wf-every-head">
          <strong>How often Falcon searches</strong>
          {onOther && (
            <IntervalEditor
              value={editor}
              onChange={edit}
              onCommit={commitEdit}
              onCancel={cancelEdit}
            />
          )}
        </div>
        <input
          type="range"
          className="wf-slider"
          min={0}
          max={otherStop}
          step={1}
          value={position}
          aria-label="Search interval"
          aria-valuetext={
            manual ? "Manual" :
              interval === null ? "Other" :
              onOther ? `Other, ${every(interval).toLowerCase()}` : every(interval)
          }
          style={{
            // On Other the thumb sits at the end without a filled line behind it.
            ["--fill" as string]: onOther
              ? "0%"
              : `${(position / otherStop) * 100}%`,
          }}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            dragging.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerCancel={() => {
            dragging.current = false;
            setDragStop(null);
          }}
          onLostPointerCapture={() => {
            if (!dragging.current) return;
            dragging.current = false;
            if (dragStop !== null) choose(dragStop);
            setDragStop(null);
          }}
          onChange={(event) => {
            const index = Number(event.target.value);
            if (dragging.current) {
              if (index !== otherStop && pending.current) cancelEdit();
              setDragStop(index);
            } else choose(index);
          }}
        />
        <div className="wf-stops" aria-hidden="true">
          <span className={cx(manual && "is-on")}>Manual</span>
          {stops.map((minutes, index) => (
            <span key={minutes} className={cx(index + 1 === position && "is-on")}>
              {short(minutes)}
            </span>
          ))}
          <span className={cx(onOther && "is-on")}>Other</span>
        </div>
        <small>{manual
          ? "Falcon searches when you click Search now."
          : saved.startFrom && (!lastRun?.finished || saved.startFrom > lastRun.finished)
            ? "The countdown restarted when you switched from Manual."
            : "The wait starts when Falcon finishes collecting jobs."}</small>
      </div>

      {data.launchAtLogin !== undefined && (
        <div className="pv-row wf-startup">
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
                : searchSchedule(settings).mode === "manual"
                  ? "Manual"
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
          <p>Control each step from search to inbox.</p>
        </div>
        <button type="button" className="db-button"
          onClick={() => void run({ type: "backup-workspace" })}>
          Back up database
        </button>
        <button type="button" className="db-button"
          onClick={() => void run({ type: "queue-unsorted" })}>
          Queue unassessed jobs
        </button>
      </header>

      <label>
        Archive jobs without applications after
        <select value={settings.archiveAfterDays ?? 0}
          onChange={(event) => void run({ type: "settings", patch: {
            archiveAfterDays: Number(event.currentTarget.value),
          } })}>
          <option value="0">Keep all posting ages</option>
          <option value="30">30 days</option>
          <option value="60">60 days</option>
          <option value="90">90 days</option>
        </select>
      </label>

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
    </div>
  );
}
