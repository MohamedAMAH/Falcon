import { useCallback, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowRight, ChevronDown, RefreshCw, Search } from "lucide-react";
import { fieldFor } from "../../shared/occupations";
import { placeLabel } from "../../shared/places";
import type { JobSummary, QueueItem, SourceResult } from "../../shared/types";
import { SaveActions, SaveButton, SaveReveal } from "../ui";
import type { ActivityItem, Source } from "./data";
import { activityDate, isActive, laneLabels, modeList } from "./live";
import { cx, useDash } from "./state";
import { Empty, Panel, SegPill } from "./ui";

const healthWord: Record<Source["state"], string> = {
  running: "Searching now",
  ok: "Working",
  failed: "Failed last run",
  off: "Switched off",
  waiting: "Not run yet",
  limited: "Limit reached",
};
const chips = [
  { id: "all", label: "All", dot: "is-all" },
  { id: "ok", label: "Working", dot: "is-ok" },
  { id: "failed", label: "Failed", dot: "is-failed" },
  { id: "off", label: "Off", dot: "is-off" },
] as const;

export function Sources() {
  const { data, sources } = useDash();
  const [show, setShow] = useState<(typeof chips)[number]["id"]>("all");
  const filtered = (id: typeof show) =>
    sources.filter(
      (source) =>
        id === "all" ||
        source.state === id ||
        (id === "ok" && source.state === "limited"),
    );
  return (
    <div className="db-page">
      <header className="db-head">
        <div>
          <h1>Sources</h1>
          <p>
            Falcon waits {data.settings.preferences.intervalMinutes} minutes
            after each search finishes before starting the next one.
          </p>
        </div>
        <div className="db-head-actions">
          <div className="db-seg" aria-label="Show sources">
            <SegPill />
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={show === chip.id}
                onClick={() => setShow(chip.id)}
              >
                <i className={cx("db-health-dot", chip.dot)} />
                {chip.label}
                <b>{filtered(chip.id).length}</b>
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className="db-source-grid">
        {filtered(show).map((source) => (
          <SourceCard key={source.id} source={source} />
        ))}
      </div>
      {!filtered(show).length && (
        <p className="db-column-empty">No sources in this view.</p>
      )}
    </div>
  );
}

/* Every search Falcon ran: when, what for, and how each source did. */
const resultWord: Record<SourceResult["state"], string> = {
  pending: "Waiting",
  running: "Searching",
  complete: "Complete",
  "catching-up": "Still reading",
  partial: "Partial",
  capped: "Limit reached",
  budget: "Budget reached",
  failed: "Failed",
};
const resultDot: Record<SourceResult["state"], string> = {
  pending: "is-off",
  running: "is-running",
  complete: "is-ok",
  "catching-up": "is-ok",
  partial: "is-limited",
  capped: "is-limited",
  budget: "is-limited",
  failed: "is-failed",
};
const day = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
const time = (value: string) =>
  new Date(value).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });

function SearchHistory() {
  const { data, sources } = useDash();
  const name = (id: string) =>
    sources.find((source) => source.id === id)?.name ?? id;
  return (
    <Panel
      title="Searches"
      note="Every search Falcon ran, newest first"
      className="db-history"
    >
      {data.searches.length ? (
        <ul className="db-searches db-scroll">
          {data.searches.map((search) => {
            const failed = search.results.filter(
              ({ state }) => state === "failed",
            ).length;
            const total = search.results.reduce(
              (sum, { count }) => sum + count,
              0,
            );
            const stopped = search.results.some(
              ({ message }) => message === "Stopped by request.",
            );
            const limited = search.results.some(({ state }) =>
              ["partial", "capped", "catching-up", "budget"].includes(state),
            );
            const status = !search.finished
              ? { dot: "is-running", word: "Running" }
              : stopped
                ? { dot: "is-off", word: "Stopped" }
                : failed
                  ? {
                      dot: "is-failed",
                      word: `${failed} failed`,
                    }
                  : limited
                    ? { dot: "is-limited", word: "Partial results" }
                    : { dot: "is-ok", word: "Finished" };
            const fields =
              search.criteria.occupations
                .map((field) => fieldFor(field)?.label ?? field)
                .join(", ") || "All fields";
            return (
              <li key={search.id}>
                <details className="db-search-run">
                  <summary>
                    <span className="db-search-when">
                      <b>{day(search.started)}</b>
                      <small>{time(search.started)}</small>
                    </span>
                    <span className="db-search-main">
                      <strong>
                        {search.retry ? "Source retry" : "Search"}
                      </strong>
                      <span className="db-search-status db-lane">
                        <i className={cx("db-health-dot", status.dot)} />
                        {status.word}
                      </span>
                      <small title={fields}>{fields}</small>
                    </span>
                    <span className="db-search-total">
                      <b>{total.toLocaleString("en-GB")}</b>
                      <small>results</small>
                    </span>
                    <ChevronDown
                      className="db-search-chevron"
                      size={16}
                      aria-hidden="true"
                    />
                  </summary>
                  <div className="db-search-body">
                    {!!search.criteria.places.length && (
                      <div className="db-search-places">
                        {search.criteria.places.map((place) => (
                          <span key={placeLabel(place)}>
                            {placeLabel(place)}
                            <small>{modeList(place.modes, " · ")}</small>
                          </span>
                        ))}
                      </div>
                    )}
                    <ul className="db-search-sources">
                      {search.results.map((result) => (
                        <li
                          key={result.source}
                          className={cx(
                            result.state === "failed" && "is-failed",
                          )}
                        >
                          <i
                            className={cx(
                              "db-health-dot",
                              resultDot[result.state],
                            )}
                          />
                          <span>
                            <strong>{name(result.source)}</strong>
                            <small>
                              {result.state === "catching-up"
                                ? result.message
                                : result.message
                                  ? `${resultWord[result.state]}: ${result.message}`
                                  : resultWord[result.state]}
                            </small>
                          </span>
                          <b>{result.count.toLocaleString("en-GB")}</b>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty icon={<Search size={18} />} title="No searches yet">
          Each search Falcon runs is listed here.
        </Empty>
      )}
    </Panel>
  );
}

function SourceCard({ source }: { source: Source }) {
  const { data, searching, browseSource, run } = useDash();
  const [budget, setBudget] = useState<string>();
  const [busy, setBusy] = useState(false);
  const on = source.state !== "off";
  const current = source.state;
  return (
    <article className={cx("db-source-card", `is-${current}`)}>
      <header>
        <div className="db-source-heading">
          <h2>{source.name}</h2>
          <small>{source.kind}</small>
        </div>
        <span className={cx("db-health", `is-${current}`)}>
          <i className={cx("db-health-dot", `is-${current}`)} />
          {healthWord[current]}
        </span>
      </header>
      <div className="db-source-figures">
        <span>
          <b className="is-fresh">+{source.fresh}</b>
          <small>New</small>
        </span>
        <span>
          <b>{source.found}</b>
          <small>Collected</small>
        </span>
      </div>
      {source.lastRun && (
        <p className="db-source-note">
          Last search {source.lastRun}
          {source.note && ` · ${source.note}`}
        </p>
      )}
      {current === "failed" ? (
        <div className="db-source-error">
          {source.error && <p>{source.error}</p>}
          <button
            type="button"
            className="db-button db-button-small"
            disabled={searching || data.paused.sorting}
            onClick={() => void run({ type: "retry-source", id: source.id })}
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      ) : (
        source.error && <p className="db-source-note">{source.error}</p>
      )}
      {source.paid && (
        <form
          className="db-inline-form"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            if (
              await run({
                type: "source-config",
                id: source.id,
                patch: { budget: Number(budget) },
              })
            )
              setBudget(undefined);
            setBusy(false);
          }}
        >
          <label>
            <span>Results per run</span>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]{1,3}"
              required
              value={budget ?? source.budget}
              onChange={(event) => setBudget(event.target.value)}
            />
          </label>
          <SaveReveal show={budget !== undefined || busy}>
            <SaveActions>
              <SaveButton
                type="submit"
                className="db-button db-button-small"
                disabled={busy}
                saving={busy}
              >
                Save
              </SaveButton>
            </SaveActions>
          </SaveReveal>
        </form>
      )}
      <footer>
        <button
          type="button"
          className="db-link"
          disabled={!source.found}
          onClick={() => browseSource(source.id)}
        >
          Browse jobs <ArrowRight size={14} />
        </button>
        <label className="db-switch-label">
          <span>{on ? "On" : "Off"}</span>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={`Search ${source.name}`}
            className="db-switch"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await run({
                type: "source-config",
                id: source.id,
                patch: { enabled: !on },
              });
              setBusy(false);
            }}
          >
            <i />
          </button>
        </label>
      </footer>
    </article>
  );
}

const lanes = [
  "Search",
  "Sorting",
  "Tailoring",
  "Applying",
  "Inbox",
  "General",
] as const;

export function Activity() {
  const [lane, setLane] = useState<ActivityItem["lane"] | "All">("All");
  return (
    <div className="db-page db-activity-page">
      <header className="db-head">
        <div>
          <h1>Activity</h1>
          <p>Every search and everything Falcon did for you.</p>
        </div>
      </header>
      <div className="db-activity-grid">
        <SearchHistory />
        <div className="db-panel db-log-panel">
          <h2 className="db-log-title">Log</h2>
          <div className="db-seg db-panel-seg" aria-label="Show activity">
            <SegPill />
            {(["All", ...lanes] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={lane === item}
                onClick={() => setLane(item)}
              >
                {item}
              </button>
            ))}
          </div>
          <ActivityLog key={lane} lane={lane} />
        </div>
      </div>
    </div>
  );
}

type ActivityRow =
  | { kind: "heading"; key: string; label: string }
  | { kind: "task"; key: string; task: QueueItem }
  | { kind: "event"; key: string; item: ActivityItem }
  | { kind: "empty"; key: string };

function ActivityLog({ lane }: { lane: ActivityItem["lane"] | "All" }) {
  const { activity, data } = useDash();
  const viewport = useRef<HTMLDivElement>(null);
  const titles = useMemo(
    () => new Map(data.jobs.map((job) => [job.id, job])),
    [data.jobs],
  );
  const rows = useMemo(() => {
    const dated: { timestamp: string; row: ActivityRow }[] = [];
    const recentSorted = new Set(
      activity.flatMap((item) =>
        item.status === "Sorted" && item.jobId ? [item.jobId] : [],
      ),
    );
    for (const task of data.queues) {
      if (
        (!isActive(task) &&
          task.state !== "failed" &&
          (task.lane !== "sorting" || recentSorted.has(task.jobId))) ||
        (lane !== "All" && laneLabels[task.lane] !== lane)
      )
        continue;
      dated.push({
        timestamp: task.availableAt,
        row: { kind: "task", key: `task-${task.id}`, task },
      });
    }

    const occurrences = new Map<string, number>();
    for (const item of activity) {
      if (lane !== "All" && item.lane !== lane) continue;
      const base = `${item.timestamp}/${item.lane}/${item.jobId ?? ""}`;
      const index = occurrences.get(base) ?? 0;
      occurrences.set(base, index + 1);
      dated.push({
        timestamp: item.timestamp,
        row: { kind: "event", key: `event-${base}/${index}`, item },
      });
    }
    const rows: ActivityRow[] = [];
    let day: string | undefined;
    for (const { timestamp, row } of dated.sort((a, b) =>
      b.timestamp.localeCompare(a.timestamp),
    )) {
      const currentDay = activityDate(timestamp).day;
      if (currentDay !== day) {
        rows.push({ kind: "heading", key: currentDay, label: currentDay });
        day = currentDay;
      }
      rows.push(row);
    }
    if (!rows.length) rows.push({ kind: "empty", key: "empty" });
    return rows;
  }, [activity, data.queues, lane]);
  const getItemKey = useCallback((index: number) => rows[index].key, [rows]);
  const list = useVirtualizer({
    count: rows.length,
    getScrollElement: () => viewport.current,
    getItemKey,
    estimateSize: () => 40,
    overscan: 5,
  });
  return (
    <div
      ref={viewport}
      className="db-log-scroll db-scroll db-windowed"
      tabIndex={0}
      role="region"
      aria-label="Activity log"
    >
      <div style={{ height: list.getTotalSize(), position: "relative" }}>
        {list.getVirtualItems().map(({ key, index, start }) => (
          <div
            key={key}
            className="db-window-row"
            data-index={index}
            ref={list.measureElement}
            style={{ transform: `translateY(${start}px)` }}
          >
            <LogRow
              row={rows[index]}
              previous={rows[index - 1]}
              titles={titles}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function LogRow({
  row,
  previous,
  titles,
}: {
  row: ActivityRow;
  previous?: ActivityRow;
  titles: Map<number, JobSummary>;
}) {
  const { run, openJob } = useDash();
  if (row.kind === "heading")
    return (
      <h3 className={cx("db-log-day", previous && "is-section")}>
        {row.label}
      </h3>
    );
  if (row.kind === "empty")
    return <p className="db-column-empty">No events in this view.</p>;
  if (row.kind === "task") {
    const { task } = row;
    const job = titles.get(task.jobId);
    const title = job?.title ?? `Job ${task.jobId}`;
    const status = {
      queued: "Queued",
      running: "Running",
      waiting: "Waiting",
      done: job?.decision ? "Sorted" : "Review",
      failed: "Failed",
    }[task.state];
    return (
      <div
        className={cx(
          "db-log-row",
          task.state === "failed" && "is-error has-action",
        )}
      >
        <time
          dateTime={task.availableAt}
          title={task.state === "waiting" ? "Next attempt" : undefined}
        >
          {activityDate(task.availableAt).at}
        </time>
        <span
          className={cx("db-lane", `is-${status.toLowerCase()}`)}
          title={`${laneLabels[task.lane]} · ${status}`}
        >
          {status}
        </span>
        <button
          type="button"
          className="db-link db-log-message"
          title={task.message ? `${title}\n${task.message}` : title}
          onClick={() => openJob(task.jobId)}
        >
          {title}
        </button>
        {task.state === "failed" && (
          <button
            type="button"
            className="db-button db-button-small"
            onClick={() => void run({ type: "retry", id: task.id })}
          >
            Retry
          </button>
        )}
      </div>
    );
  }
  const { item } = row;
  const jobId = item.jobId;
  return (
    <div className={cx("db-log-row", item.error && "is-error")}>
      <time dateTime={item.timestamp}>{item.at}</time>
      <span
        className={cx(
          "db-lane",
          `is-${(item.status ?? item.lane).toLowerCase()}`,
        )}
      >
        {item.status ?? item.lane}
      </span>
      {jobId && titles.has(jobId) ? (
        <button
          type="button"
          className="db-link db-log-message"
          title={item.text}
          onClick={() => openJob(jobId)}
        >
          {item.text}
        </button>
      ) : (
        <span className="db-log-message" title={item.text}>
          {item.text}
        </span>
      )}
    </div>
  );
}
