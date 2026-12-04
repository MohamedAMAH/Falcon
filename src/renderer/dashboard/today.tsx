import {
  ArrowRight,
  CheckCheck,
  FileText,
  Inbox,
  KeyRound,
  Mail,
  MousePointerClick,
  Radio,
  RefreshCw,
} from "lucide-react";
import { ago, stages, type Attention, type DashboardJob } from "./data";
import { cx, useDash } from "./state";
import { Empty, NewDot, Panel, PlaceTag, VerdictTag } from "./ui";
import { SubscriptionUse, WeeklyPace, type Credits } from "./metrics";

const attentionIcon = {
  draft: FileText,
  captcha: MousePointerClick,
  reply: Mail,
  reconnect: KeyRound,
  source: Radio,
};

/* Most time-sensitive first: broken connections, then replies and forms
   waiting on you, then drafts. */
const urgency = ["reconnect", "source", "reply", "captcha", "draft"];

const rank = (a: DashboardJob, b: DashboardJob) =>
  ["strong", "possible", "pending", "filtered"].indexOf(a.verdict) -
    ["strong", "possible", "pending", "filtered"].indexOf(b.verdict) ||
  a.place - b.place ||
  a.hoursAgo - b.hoursAgo;

function greeting() {
  const hour = new Date().getHours();
  return hour < 12
    ? "Good morning"
    : hour < 18
      ? "Good afternoon"
      : "Good evening";
}

function NeedsYou({ items }: { items: Attention[] }) {
  const { openJob, go } = useDash();
  if (!items.length)
    return (
      <Empty icon={<CheckCheck size={18} />} title="Nothing needs you">
        Drafts to review, checks on forms and replies from employers appear
        here.
      </Empty>
    );
  return (
    <ul className="db-attention">
      {items.map((item) => {
        const Icon = attentionIcon[item.kind];
        return (
          <li key={item.id} className={cx(item.problem && "is-problem")}>
            <span className={cx("db-attention-icon", `is-${item.kind}`)}>
              <Icon size={16} />
            </span>
            <span className="db-attention-text">
              <strong>{item.title}</strong>
              <small>{item.detail}</small>
            </span>
            <button
              type="button"
              className="db-button"
              onClick={() =>
                item.jobId
                  ? openJob(
                      item.jobId,
                      item.kind === "draft" ? "drafts" : "application",
                    )
                  : item.kind === "source"
                    ? go("sources")
                    : go("connections", "gmail")
              }
            >
              {item.action}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Pipeline() {
  const { jobs, go } = useDash();
  const counts = stages.map((stage) => ({
    ...stage,
    count: jobs.filter((job) => job.stage === stage.id).length,
  }));
  const total = counts.reduce((sum, stage) => sum + stage.count, 0);
  return (
    <Panel
      title="Applications"
      note={`${total} tracked`}
      action={
        <button
          type="button"
          className="db-link"
          onClick={() => go("applications")}
        >
          Board <ArrowRight size={14} />
        </button>
      }
    >
      <div
        className="db-pipeline"
        role="img"
        aria-label="Applications by stage"
      >
        {counts.map((stage) =>
          stage.count ? (
            <span
              key={stage.id}
              className={cx("db-pipe", `is-${stage.id}`)}
              style={{ flexGrow: stage.count }}
            />
          ) : null,
        )}
      </div>
      <ul className="db-legend">
        {counts.map((stage) => (
          <li key={stage.id}>
            <i className={cx("db-pipe-dot", `is-${stage.id}`)} />
            <span>{stage.label}</span>
            <b>{stage.count}</b>
          </li>
        ))}
      </ul>
      <WeeklyPace />
    </Panel>
  );
}

/* A denser job row for the one-view layout: title, then employer, place and
   verdict on one line, then the reason cut to one line. */
function FitRow({ job }: { job: DashboardJob }) {
  const { openJob } = useDash();
  return (
    <li>
      <button
        type="button"
        className="db-fitrow"
        onClick={() => openJob(job.id)}
      >
        <span className="db-fitrow-title">
          <strong>{job.title}</strong>
          <NewDot on={job.isNew} />
          <small>{ago(job.hoursAgo)}</small>
        </span>
        <span className="db-fitrow-meta">
          <span>{job.company}</span>
          <PlaceTag job={job} />
          <VerdictTag verdict={job.verdict} />
        </span>
        <span className="db-fitrow-reason">{job.reason}</span>
      </button>
    </li>
  );
}

/* Dates that are coming up, taken from the tracked applications */
/* Follow-ups card, set aside for now.
function ComingUp() {
  const { jobs, data, openJob } = useDash();
  const rows = jobs.filter((job) => data.reminders.includes(job.id));
  return (
    <Panel
      title="Follow-ups"

      className="db-coming-card"
    >
      {!rows.length && <p className="db-sources-foot">No follow-ups due.</p>}
      <ul className="db-coming db-scroll">
        {rows.map((job) => (
          <li key={job.id}>
            <button
              type="button"
              onClick={() => openJob(job.id, "application")}
            >
              <span className={cx("db-coming-kind", `is-${job.stage}`)}>
                Follow up
              </span>
              <strong>{job.company}</strong>
              <small>{job.title}</small>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
*/

function WhereNew() {
  const { jobs, rankedPlaces: places } = useDash();
  const fresh = jobs.filter(
    (job) =>
      job.isNew && (job.verdict === "strong" || job.verdict === "possible"),
  );
  const max = Math.max(
    1,
    ...places.map((_, i) => fresh.filter((j) => j.place === i).length),
  );
  return (
    <Panel
      title="Where the new matches are"
      note="In your place order"
      className="db-where-card"
    >
      <ul className="db-bars db-scroll">
        {places.map((place, index) => {
          const count = fresh.filter((job) => job.place === index).length;
          return (
            <li key={place.name}>
              <span className={cx("db-place", place.tone)}>
                <b>{index + 1}</b>
                {place.name}
              </span>
              <span className="db-bar">
                <span style={{ width: `${(count / max) * 100}%` }} />
              </span>
              <b>{count}</b>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/* The old Studio sources card: small health squares, three totals, and the
   names of whatever failed. */
function SourcesCard() {
  const { go, sources, searching, data } = useDash();
  const counts = {
    ok: sources.filter((source) => ["ok", "limited"].includes(source.state))
      .length,
    failed: sources.filter((source) => source.state === "failed").length,
    off: sources.filter((source) =>
      ["off", "waiting", "running"].includes(source.state),
    ).length,
  };
  const failed = sources.filter((source) => source.state === "failed");
  return (
    <Panel
      title="Sources"
      note={
        searching
          ? "Searching now"
          : data.paused.sorting
            ? "Paused"
            : `${data.settings.preferences.intervalMinutes} min between searches`
      }
      className="db-sources-card"
      action={
        <button type="button" className="db-link" onClick={() => go("sources")}>
          Details <ArrowRight size={14} />
        </button>
      }
    >
      <ul className="db-squares" aria-label="Source health">
        {sources.map((source) => (
          <li
            key={source.name}
            className={cx("db-square", `is-${source.state}`)}
            title={`${sourceName(source.name)}: ${source.state}`}
          />
        ))}
      </ul>
      <div className="db-tiles">
        <span className="db-tile">
          <b>{counts.ok}</b>
          <small>
            <i className="db-health-dot is-ok" /> Working
          </small>
        </span>
        <span className={cx("db-tile", counts.failed > 0 && "is-failed")}>
          <b>{counts.failed}</b>
          <small>
            <i className="db-health-dot is-failed" /> Failed
          </small>
        </span>
        <span className="db-tile">
          <b>{counts.off}</b>
          <small>
            <i className="db-health-dot" /> Idle
          </small>
        </span>
      </div>
      {failed.length > 0 && (
        <p className="db-sources-foot is-failed">
          Failed last run: {failed.map((x) => sourceName(x.name)).join(", ")}
        </p>
      )}
    </Panel>
  );
}

const sourceName = (name: string) =>
  name === "Bundesagentur für Arbeit" ? "Arbeitsagentur" : name;
function ActivityCard() {
  const { go, activity } = useDash();
  const items = activity.slice(0, 12);
  return (
    <Panel
      title="Activity"
      note="Latest events"
      className="db-activity-card"
      action={
        <button
          type="button"
          className="db-link"
          onClick={() => go("activity")}
        >
          Full log <ArrowRight size={14} />
        </button>
      }
    >
      {items.length ? (
        <ol className="db-mini-log db-scroll">
          {items.map((item, index) => (
            <li key={index} className={cx(item.error && "is-error")}>
              <i />
              <span>
                <span className="db-log-message" title={item.text}>
                  {item.text}
                </span>
                <small>
                  {item.lane} · {item.day} {item.at}
                </small>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="db-sources-foot">Nothing yet.</p>
      )}
    </Panel>
  );
}

export function Today({ credits }: { credits?: Credits } = {}) {
  const {
    jobs,
    data,
    go,
    markSeen,
    search,
    searching,
    places,
    sources,
    attention,
  } = useDash();
  const empty = !data.searches.length && !jobs.length;
  const fresh = jobs.filter((job) => job.isNew).sort(rank);
  const items = [...attention].sort(
    (a, b) => urgency.indexOf(a.kind) - urgency.indexOf(b.kind),
  );
  const matches = fresh.filter(
    (job) => job.verdict === "strong" || job.verdict === "possible",
  );
  const enabled = sources.filter((source) => source.state !== "off").length;

  const needsPanel = (
    <Panel
      title="Needs you"
      note={items.length ? `${items.length} open` : undefined}
    >
      <NeedsYou items={items} />
    </Panel>
  );
  const newPanel = (
    <Panel
      title="New since your last look"
      note={`${fresh.length} new · best match first`}
      className="db-fit-new"
      action={
        <span className="db-actions">
          <button
            type="button"
            className="db-link"
            onClick={markSeen}
            disabled={!fresh.length}
          >
            <CheckCheck size={14} /> Mark all seen
          </button>
          <button type="button" className="db-link" onClick={() => go("jobs")}>
            All jobs <ArrowRight size={14} />
          </button>
        </span>
      }
    >
      {fresh.length ? (
        <ul className="db-jobrows is-fit db-scroll">
          {fresh.map((job) => (
            <FitRow key={job.id} job={job} />
          ))}
        </ul>
      ) : (
        <Empty icon={<Inbox size={18} />} title="You have seen everything">
          New postings from the next search appear here.
        </Empty>
      )}
    </Panel>
  );

  return (
    <div className={cx("db-page", !empty && "is-fit")}>
      <header className="db-head">
        <div>
          <h1>{greeting()}</h1>
          <p>
            {empty
              ? "Falcon has not searched yet. Your first search uses the places and fields from setup."
              : `${fresh.length} new postings since your last look · ${matches.length} worth reading · ${items.length} need you`}
          </p>
        </div>
      </header>

      {empty ? (
        <section className="db-panel db-firstrun">
          <div className="db-firstrun-text">
            <h2>
              {searching
                ? "Your first search is running"
                : "Ready for the first search"}
            </h2>
            <p>
              Falcon searches {enabled} {enabled === 1 ? "source" : "sources"},
              then sorts every posting against your approved CV. Strong matches
              from your first choice come first.
            </p>
            <button
              type="button"
              className="db-primary"
              onClick={search}
              disabled={searching || data.paused.sorting}
            >
              <RefreshCw
                size={15}
                className={searching ? "db-spin" : undefined}
              />
              {searching ? "Searching…" : "Search now"}
            </button>
          </div>
          <ol
            className="db-firstrun-places"
            aria-label="Places Falcon searches"
          >
            {places.map((place, index) => (
              <li key={place.name}>
                <span className={cx("db-place", place.tone)}>
                  <b>{index + 1}</b>
                  {place.name}
                </span>
                <small>{place.hint}</small>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <div className="db-fit">
          <div className="db-col db-fit-main">
            {needsPanel}
            {newPanel}
          </div>
          <div className="db-col db-fit-mid">
            <Pipeline />
            <WhereNew />
            <SourcesCard />
            {/* <ComingUp /> */}
          </div>
          <div className="db-col db-fit-side">
            <SubscriptionUse credits={credits} />
            <ActivityCard />
          </div>
        </div>
      )}
    </div>
  );
}
