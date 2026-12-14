import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowRight, ChevronDown, RefreshCw, Search } from "lucide-react";
import { fieldFor } from "../../../shared/occupations";
import { placeLabel } from "../../../shared/places";
import { searchSchedule } from "../../../shared/search-schedule";
import {
  activityTaskPageSize,
  type ActivityTaskGroup,
  type JobSummary,
  type QueueItem,
  type SourceResult,
} from "../../../shared/types";
import { SaveActions, SaveButton, SaveReveal } from "../../ui";
import { isPrimaryMatch, type ActivityItem, type Source } from "../data";
import { activityDate, laneLabels, modeList } from "../live";
import { cx, useDash } from "../state";
import { Empty, Panel, SegPill } from "../ui";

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
  const { data, sources, jobs, run, searching } = useDash();
  const [careerUrl, setCareerUrl] = useState("");
  const schedule = searchSchedule(data.settings);
  const [show, setShow] = useState<(typeof chips)[number]["id"]>("all");
  const filtered = (id: typeof show) =>
    sources.filter(
      (source) =>
        id === "all" ||
        source.state === id ||
        (id === "failed" && source.retrying && source.state !== "off") ||
        (id === "ok" && source.state === "limited"),
    );
  const outcomes = useMemo(() => {
    const bySource = new Map<
      string,
      {
        saved: number;
        matches: number;
        strong: number;
        sent: number;
        interviews: number;
      }
    >();
    const applications = new Map(
      data.applications.map((item) => [item.jobId, item]),
    );
    for (const job of jobs) {
      const application = applications.get(job.id);
      for (const source of job.sourceIds) {
        const row = bySource.get(source) ?? {
          saved: 0,
          matches: 0,
          strong: 0,
          sent: 0,
          interviews: 0,
        };
        row.saved++;
        if (isPrimaryMatch(job)) {
          row.matches++;
          if (job.verdict === "strong") row.strong++;
        }
        if (application?.submittedAt) row.sent++;
        if (
          application?.firstInterviewAt || application?.firstOfferAt ||
          application?.state === "interview" ||
          application?.state === "offer"
        )
          row.interviews++;
        bySource.set(source, row);
      }
    }
    return bySource;
  }, [jobs, data.applications]);
  const applicationOutcomes = useMemo(() => {
    const jobsById = new Map(data.jobs.map((job) => [job.id, job]));
    const documents = new Map(data.documents.map((document) => [document.id, document.filename]));
    const drafts = new Map(data.drafts.map((draft) => [draft.id, draft]));
    const groups = new Map<string, { sent: number; interviews: number; offers: number }>();
    for (const application of data.applications) {
      if (!application.submittedAt) continue;
      const decision = jobsById.get(application.jobId)?.decision;
      const specialty = decision?.occupation ?? decision?.assessment?.occupation;
      const draft = drafts.get(application.draftId ?? 0);
      const cv = application.originalCvId
        ? documents.get(application.originalCvId) ?? "Original CV"
        : application.approvedCv
          ? `${application.approvedCv.language.toUpperCase()} layout ${application.approvedCv.layoutId}`
          : draft ? `${draft.language.toUpperCase()} tailored CV` : "CV unspecified";
      for (const category of [
        `Specialty · ${specialty ? fieldFor(specialty)?.label ?? specialty : "Unspecified"}`,
        `CV · ${cv}`,
      ]) {
        const totals = groups.get(category) ?? { sent: 0, interviews: 0, offers: 0 };
        totals.sent++;
        if (application.firstInterviewAt || application.state === "interview") totals.interviews++;
        if (application.firstOfferAt || application.state === "offer") totals.offers++;
        groups.set(category, totals);
      }
    }
    return [...groups].sort(([a], [b]) => a.localeCompare(b));
  }, [data.applications, data.documents, data.drafts, data.jobs]);
  const roleChecks = data.jobs.flatMap(({ decision }) => {
    const assessment =
      decision?.method === "user" ? decision.assessment : decision;
    return assessment?.jevRelevance && assessment.relevance ? [assessment] : [];
  });
  const roleAgreement = roleChecks.filter(
    (item) => item.jevRelevance === item.relevance,
  ).length;
  const specialtyMatches = new Map<string, number>();
  for (const { decision } of data.jobs) {
    if (
      decision?.relevance === "direct" &&
      decision.occupation &&
      decision.verdict !== "Filtered out"
    )
      specialtyMatches.set(
        decision.occupation,
        (specialtyMatches.get(decision.occupation) ?? 0) + 1,
      );
  }
  const sortingUsage = data.sessions.filter(
    (session) => session.task === "Sort posting",
  );
  const input = sortingUsage.reduce(
    (sum, session) => sum + (session.usage.input ?? 0),
    0,
  );
  const cached = sortingUsage.reduce(
    (sum, session) => sum + (session.usage.cached ?? 0),
    0,
  );
  return (
    <div className="db-page">
      <header className="db-head">
        <div>
          <h1>Sources</h1>
          <p>
            {schedule.mode === "manual"
              ? "Falcon searches when you click Search now."
              : schedule.mode === "custom" && !schedule.custom
                ? "Set a custom interval in Workflow to schedule searches."
                : `Falcon waits ${data.settings.preferences.intervalMinutes} minutes after each full search finishes before starting the next one.`}
          </p>
        </div>
        <div className="db-head-actions">
          <button
            type="button"
            className="db-button"
            title="Search up to 90 days back using enabled free sources"
            disabled={searching || data.searchPaused || data.stagesOff?.search ||
              !data.settings.sources.some((source) => source.enabled && !source.paid)}
            onClick={() => void run({ type: "search", deep: true })}
          >
            Deep search
          </button>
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
      <details>
        <summary>Add an employer careers board</summary>
        <form className="db-inline-form db-career-form" onSubmit={async (event) => {
          event.preventDefault();
          if (await run({ type: "career-source", url: careerUrl })) setCareerUrl("");
        }}>
          <label>
            Public Greenhouse or Lever board URL
            <input type="url" required value={careerUrl}
              onChange={(event) => setCareerUrl(event.currentTarget.value)} />
          </label>
          <button type="submit" className="db-button">Add source</button>
        </form>
      </details>
      <details>
        <summary>Source outcomes and sorting usage</summary>
        <p>
          Saved postings can appear under multiple sources. Interview and offer milestones
          are kept when an application moves to another stage.
        </p>
        <table>
          <thead>
            <tr>
              {[
                "Source",
                "Saved postings",
                "Primary matches",
                "Strong matches",
                "Applications sent",
                "Interview or offer",
              ].map((heading) => (
                <th key={heading} scope="col">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sources.flatMap((source) => {
              const row = outcomes.get(source.id);
              return row
                ? [
                    <tr key={source.id}>
                      <th scope="row">{source.name}</th>
                      {[
                        row.saved,
                        row.matches,
                        row.strong,
                        row.sent,
                        row.interviews,
                      ].map((total, index) => (
                        <td key={index}>{total}</td>
                      ))}
                    </tr>,
                  ]
                : [];
            })}
          </tbody>
        </table>
        {applicationOutcomes.length > 0 && (
          <table>
            <thead><tr>
              <th scope="col">Application group</th><th scope="col">Sent</th>
              <th scope="col">Interviews</th><th scope="col">Offers</th>
            </tr></thead>
            <tbody>{applicationOutcomes.map(([group, totals]) => (
              <tr key={group}><th scope="row">{group}</th><td>{totals.sent}</td>
                <td>{totals.interviews}</td><td>{totals.offers}</td></tr>
            ))}</tbody>
          </table>
        )}
        {!!sortingUsage.length && (
          <p>
            Recent sorting sessions used {input.toLocaleString()} input tokens,
            including {cached.toLocaleString()} cached tokens.
          </p>
        )}
        {roleChecks.length > 0 && (
          <p>
            Jev and the sorting model agreed on {roleAgreement} of{" "}
            {roleChecks.length} observed role assessments.
          </p>
        )}
        {specialtyMatches.size > 0 && (
          <ul aria-label="Matches by specialty">
            {[...specialtyMatches]
              .sort((a, b) => b[1] - a[1])
              .map(([id, count]) => (
                <li key={id}>
                  {fieldFor(id)?.label ?? id} · {count} direct matches
                </li>
              ))}
          </ul>
        )}
      </details>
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
  new Date(value).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

function SearchHistory() {
  const { data, sources } = useDash();
  const sourceNames = new Map(sources.map(({ id, name }) => [id, name]));
  return (
    <Panel
      title="Searches"
      note="Every search Falcon ran, newest first"
      className="db-history"
    >
      {data.searches.length ? (
        <ul className="db-searches db-scroll">
          {data.searches.map((search) => {
            const results = search.results.filter(({ source }) =>
              sourceNames.has(source),
            );
            const failed = results.filter(
              ({ state }) => state === "failed",
            ).length;
            const total = results.reduce((sum, { count }) => sum + count, 0);
            const stopped = search.results.some(
              ({ message }) => message === "Stopped by request.",
            );
            const limited = results.some(({ state }) =>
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
                        {search.retry ? "Source retry" : search.criteria.deep ? "Deep search" : "Search"}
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
                      {results.map((result) => (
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
                            <strong>{sourceNames.get(result.source)}</strong>
                            <small>
                              {result.state === "catching-up"
                                ? result.message
                                : result.message
                                  ? `${resultWord[result.state]}: ${result.message}`
                                  : resultWord[result.state]}
                            </small>
                          </span>
                          <b>{result.count.toLocaleString("en-GB")}</b>
                          {!!result.alreadySaved && (
                            <small>{result.alreadySaved} already saved</small>
                          )}
                          {!!result.skippedOlder && (
                            <small>{result.skippedOlder} outside the search window</small>
                          )}
                          {!!result.skippedExpired && (
                            <small>{result.skippedExpired} past deadline</small>
                          )}
                          {result.chargeLimitCents !== undefined && (
                            <small>${(result.chargeLimitCents / 100).toFixed(2)} maximum requested spend</small>
                          )}
                          {!!result.queries?.length && (
                            <details>
                              <summary>Paid search phrases</summary>
                              <ul>
                                {result.queries.map(({ term, results }) => (
                                  <li key={term}>
                                    {term} · {results} returned
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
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
  const [chargeLimit, setChargeLimit] = useState<string>();
  const [dailyLimit, setDailyLimit] = useState<string>();
  const [monthlyLimit, setMonthlyLimit] = useState<string>();
  const [actorId, setActorId] = useState<string>();
  const usdInput = (cents: number | null | undefined) => cents == null ? "" : (cents / 100).toFixed(2);
  const toCents = (input: string | undefined) => input === undefined
    ? undefined : input === "" ? null : Math.round(Number(input) * 100);
  const [busy, setBusy] = useState(false);
  const [retryPending, setRetryPending] = useState(false);
  const on = source.state !== "off";
  const current = source.state;
  const retrying = retryPending || source.retrying;
  return (
    <article className={cx("db-source-card", `is-${current}`)}>
      <header>
        <div className="db-source-heading">
          <h2>{source.name}</h2>
          <small>{source.kind}</small>
        </div>
        <span
          className={cx("db-health", retrying ? "is-running" : `is-${current}`)}
        >
          <i
            className={cx(
              "db-health-dot",
              retrying ? "is-running" : `is-${current}`,
            )}
          />
          {retrying ? "Checking" : healthWord[current]}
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
          {source.lastRunWasRetry ? "Last retry" : "Last search"}{" "}
          {source.lastRun}
          {source.note && ` · ${source.note}`}
        </p>
      )}
      {source.retryable || retrying ? (
        <div className={retrying ? "db-source-retry" : "db-source-error"}>
          {!retrying && source.error && <p>{source.error}</p>}
          <button
            type="button"
            className="db-button db-button-small"
            disabled={searching || retrying || busy}
            onClick={async () => {
              setRetryPending(true);
              try {
                await run({ type: "retry-source", id: source.id });
              } finally {
                setRetryPending(false);
              }
            }}
          >
            <RefreshCw size={13} className={retrying ? "db-spin" : undefined} />
            {retrying ? "Checking…" : "Retry"}
          </button>
          {!retrying && source.retryFailed && (
            <small className="db-source-retry-hint">
              {on
                ? "Turn this source off and try again tomorrow."
                : "Try again tomorrow."}
            </small>
          )}
        </div>
      ) : (
        source.error && <p className="db-source-note">{source.error}</p>
      )}
      {!retrying && source.retrySucceeded && (
        <p className="db-source-note" role="status">
          {source.paid ? "Apify actor is reachable." : "Check passed."}{" "}
          {on
            ? "Included in the next search."
            : "Turn this source on to include it in the next search."}
        </p>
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
                patch: {
                  budget: Number(budget ?? source.budget),
                  chargeLimitCents: chargeLimit === undefined ? undefined : Math.round(Number(chargeLimit) * 100),
                  dailyChargeLimitCents: toCents(dailyLimit),
                  monthlyChargeLimitCents: toCents(monthlyLimit),
                  actorId: actorId?.trim(),
                },
              })
            )
              { setBudget(undefined); setChargeLimit(undefined); setDailyLimit(undefined); setMonthlyLimit(undefined); setActorId(undefined); }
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
          <details className="db-source-budget-options">
            <summary>Spending and actor settings</summary>
          <label>
            <span>Charge limit per search (USD)</span>
            <input type="number" min="0" step="0.01" required
              value={chargeLimit ?? ((source.chargeLimitCents ?? 100) / 100).toFixed(2)}
              onChange={(event) => setChargeLimit(event.target.value)} />
          </label>
          <label>
            <span>Daily allocation (USD)</span>
            <input type="number" min="0" step="0.01" placeholder="No limit"
              value={dailyLimit ?? usdInput(source.dailyChargeLimitCents)}
              onChange={(event) => setDailyLimit(event.currentTarget.value)} />
          </label>
          <label>
            <span>Monthly allocation (USD)</span>
            <input type="number" min="0" step="0.01" placeholder="No limit"
              value={monthlyLimit ?? usdInput(source.monthlyChargeLimitCents)}
              onChange={(event) => setMonthlyLimit(event.currentTarget.value)} />
          </label>
          <label>
            <span>Compatible actor override</span>
            <input type="text" placeholder="Use Falcon's default"
              value={actorId ?? source.actorId ?? ""}
              onChange={(event) => setActorId(event.currentTarget.value)} />
          </label>
          </details>
          <SaveReveal show={budget !== undefined || chargeLimit !== undefined ||
            dailyLimit !== undefined || monthlyLimit !== undefined || actorId !== undefined || busy}>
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
        <button type="button" className="db-link"
          disabled={searching || data.searchPaused || data.stagesOff?.search || busy}
          onClick={() => void run({ type: "search", sourceId: source.id })}>
          Run this source
        </button>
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
          {lane === "Search" || lane === "Inbox" || lane === "General" ? (
            <DailyActivityLog key={lane} lane={lane} />
          ) : (
            <ActivityLog key={lane} lane={lane} />
          )}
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

type ActivityCard =
  | { kind: "tasks"; id: string; timestamp: string; group: ActivityTaskGroup }
  | {
      kind: "events";
      id: string;
      timestamp: string;
      lane: ActivityItem["lane"];
      rows: ActivityItem[];
    };

const taskHistoryKey = ["activity-tasks"] as const;
const number = new Intl.NumberFormat();

function ActivityLog({
  lane,
}: {
  lane: "All" | "Sorting" | "Tailoring" | "Applying";
}) {
  const { activity, data } = useDash();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [...taskHistoryKey, "groups"],
    queryFn: () => window.falcon.activityTaskGroups(),
  });
  const [expanded, setExpanded] = useState<string>();
  const titles = useMemo(
    () => new Map(data.jobs.map((job) => [job.id, job])),
    [data.jobs],
  );
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: taskHistoryKey });
  }, [data.queues, queryClient]);
  const cards = useMemo(() => {
    const groups = new Map<string, Extract<ActivityCard, { kind: "events" }>>();
    for (const item of activity) {
      if (lane !== "All" && item.lane !== lane) continue;
      if (
        item.jobId &&
        !item.error &&
        (item.lane === "Sorting" ||
          item.lane === "Tailoring" ||
          item.lane === "Applying")
      )
        continue;
      const id = `events/${item.lane}/${item.day}`;
      let group = groups.get(id);
      if (!group) {
        group = {
          kind: "events",
          id,
          timestamp: item.timestamp,
          lane: item.lane,
          rows: [],
        };
        groups.set(id, group);
      }
      group.rows.push(item);
    }
    const cards: ActivityCard[] = [...groups.values()];
    for (const group of query.data ?? []) {
      const label = laneLabels[group.key.lane];
      if (lane !== "All" && lane !== label) continue;
      const period =
        "runId" in group.key
          ? `search/${group.key.runId}`
          : `day/${group.key.day}`;
      cards.push({
        kind: "tasks",
        id: `${group.key.lane}/${period}`,
        timestamp: group.timestamp,
        group,
      });
    }
    return cards.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [activity, lane, query.data]);
  return (
    <div
      className="db-log-scroll db-scroll"
      tabIndex={0}
      role="region"
      aria-label="Activity log"
    >
      {query.isError && (
        <p className="db-column-empty" role="status">
          Could not load task history.{" "}
          <button
            type="button"
            className="db-link"
            onClick={() => void query.refetch()}
          >
            Try again
          </button>
        </p>
      )}
      {!cards.length && !query.isError && (
        <p className="db-column-empty" role="status">
          {query.isPending ? "Loading activity…" : "No events in this view."}
        </p>
      )}
      <ul className="db-searches">
        {cards.map((card) => (
          <ActivityRunCard
            key={card.id}
            card={card}
            open={expanded === card.id}
            onToggle={() =>
              setExpanded(expanded === card.id ? undefined : card.id)
            }
            titles={titles}
          />
        ))}
      </ul>
    </div>
  );
}

function ActivityRunCard({
  card,
  open,
  onToggle,
  titles,
}: {
  card: ActivityCard;
  open: boolean;
  onToggle: () => void;
  titles: Map<number, JobSummary>;
}) {
  const id = useId();
  const group = card.kind === "tasks" ? card.group : null;
  const label =
    card.kind === "tasks" ? laneLabels[card.group.key.lane] : card.lane;
  const total = card.kind === "tasks" ? card.group.total : card.rows.length;
  const search = group && "runId" in group.key;
  const openTasks = group ? group.total - group.finished - group.failed : 0;
  const detail = group
    ? [
        search && (group.retry ? "Source retry" : "Search run"),
        group.finished > 0 && `${number.format(group.finished)} finished`,
        openTasks > 0 && `${number.format(openTasks)} open`,
        group.failed > 0 && `${number.format(group.failed)} failed`,
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;
  return (
    <li className={cx("db-search-run", open && "is-open")}>
      <button
        type="button"
        className="db-activity-summary"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
      >
        <time className="db-search-when" dateTime={card.timestamp}>
          <b>{day(card.timestamp)}</b>
          {search && <small>{time(card.timestamp)}</small>}
        </time>
        <span className="db-search-main">
          <strong>{label}</strong>
          {detail && <small title={detail}>{detail}</small>}
        </span>
        <span className="db-search-total">
          <b>{number.format(total)}</b>
          <small>
            {group
              ? total === 1
                ? "job"
                : "jobs"
              : total === 1
                ? "event"
                : "events"}
          </small>
        </span>
        <ChevronDown
          className="db-search-chevron"
          size={16}
          aria-hidden="true"
        />
      </button>
      <div id={id} hidden={!open}>
        {open && (
          <div className="db-search-body db-log-run-body">
            {card.kind === "tasks" ? (
              <ActivityRunTasks group={card.group} titles={titles} />
            ) : (
              card.rows.map((item, index) => (
                <LogRow
                  key={index}
                  row={{ kind: "event", key: String(index), item }}
                  titles={titles}
                />
              ))
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function ActivityRunTasks({
  group,
  titles,
}: {
  group: ActivityTaskGroup;
  titles: Map<number, JobSummary>;
}) {
  const { run } = useDash();
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(group.total / activityTaskPageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const query = useQuery({
    queryKey: [...taskHistoryKey, group.key, currentPage],
    queryFn: () => window.falcon.activityTasks(group.key, currentPage),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      {group.key.lane === "sorting" && group.failed > 0 && (
        <button type="button" className="db-button db-button-small"
          onClick={() => void run({ type: "retry-sorting-group", group: group.key })}>
          Retry eligible sorting failures
        </button>
      )}
      {pageCount > 1 && (
        <div className="db-log-pagination" aria-label="Jobs in this group">
          <small>
            Page {number.format(currentPage + 1)} of {number.format(pageCount)}
          </small>
          <button
            type="button"
            className="db-button db-button-small"
            disabled={currentPage === 0 || query.isPlaceholderData}
            onClick={() => setPage(currentPage - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className="db-button db-button-small"
            disabled={currentPage + 1 === pageCount || query.isPlaceholderData}
            onClick={() => setPage(currentPage + 1)}
          >
            Next
          </button>
        </div>
      )}
      {query.isPending && (
        <p className="db-column-empty" role="status">
          Loading jobs…
        </p>
      )}
      {query.isError && (
        <p className="db-column-empty" role="status">
          Could not load these jobs.{" "}
          <button
            type="button"
            className="db-link"
            onClick={() => void query.refetch()}
          >
            Try again
          </button>
        </p>
      )}
      {query.data?.map((task) => (
        <LogRow
          key={task.id}
          row={{ kind: "task", key: String(task.id), task }}
          titles={titles}
        />
      ))}
    </>
  );
}

function DailyActivityLog({ lane }: { lane: "Search" | "Inbox" | "General" }) {
  const { activity, data } = useDash();
  const viewport = useRef<HTMLDivElement>(null);
  const titles = useMemo(
    () => new Map(data.jobs.map((job) => [job.id, job])),
    [data.jobs],
  );
  const rows = useMemo(() => {
    const rows: ActivityRow[] = [];
    let day: string | undefined;
    for (const [index, item] of activity.entries()) {
      if (item.lane !== lane) continue;
      if (item.day !== day) {
        day = item.day;
        rows.push({ kind: "heading", key: day, label: day });
      }
      rows.push({
        kind: "event",
        key: `event-${item.timestamp}/${index}`,
        item,
      });
    }
    if (!rows.length) rows.push({ kind: "empty", key: "empty" });
    return rows;
  }, [activity, lane]);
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
      done:
        task.lane === "sorting"
          ? job?.decision
            ? "Sorted"
            : "Review"
          : "Finished",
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
