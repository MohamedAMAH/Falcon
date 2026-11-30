import { useEffect, useRef, useState } from "react";
import {
  ArrowDownUp,
  ArrowRight,
  ExternalLink,
  FileText,
  FolderOpen,
  Pause,
  Play,
  Search,
  Sparkles,
} from "lucide-react";
import type { Application, Draft, Job, Lane, Verdict } from "../shared/types";
import { Dropdown } from "./dropdown";
import {
  date,
  Empty,
  ErrorMessage,
  Field,
  languageName,
  Loading,
  Panel,
  stamp,
  type ScreenProps,
} from "./ui";

const verdicts = ["Strong match", "Possible match", "Filtered out"] as const;
export type JobsFilter = Verdict | "All jobs" | "Needs review" | "Ready drafts";
const laneLabels: Record<Lane, string> = {
  sorting: "Sorting",
  tailoring: "Tailoring",
  applying: "Applying",
};
const states: Record<Application["state"], string> = {
  queued: "Queued",
  "needs-input": "Needs input",
  "entry-point": "Application ready",
  uncertain: "Needs reconciliation",
  submitted: "Submitted",
  rejected: "Rejected",
  interview: "Interview",
  offer: "Offer",
};

function SearchButton({ data, run }: ScreenProps) {
  const running = data.searches[0]?.finished === null;
  return (
    <button
      className="primary"
      disabled={running || data.paused.sorting}
      onClick={() => void run({ type: "search" })}
    >
      <Search size={17} />
      {running
        ? "Searching…"
        : data.searches.length
          ? "Search now"
          : "Run first search"}
    </button>
  );
}

export function Overview({
  data,
  run,
  navigate,
}: ScreenProps & {
  navigate: (
    view: "Jobs" | "Applications" | "Sources" | "Activity",
    job?: number,
    filter?: JobsFilter,
  ) => void;
}) {
  const newest = data.jobs.slice(0, 6);
  const metrics = [
    {
      label: "Open postings",
      value: data.jobs.length,
      target: "Jobs" as const,
    },
    {
      label: "Strong matches",
      value: data.jobs.filter((job) => job.decision?.verdict === "Strong match")
        .length,
      target: "Jobs" as const,
      verdict: "Strong match" as const,
    },
    {
      label: "Drafts ready",
      value: new Set(
        data.drafts
          .filter((item) => item.status === "ready")
          .map((item) => item.jobId),
      ).size,
      target: "Jobs" as const,
      verdict: "Ready drafts" as const,
    },
    {
      label: "Tracked applications",
      value: data.applications.length,
      target: "Applications" as const,
    },
  ];
  const attention = [
    ...new Set([
      ...data.reminders,
      ...data.jobs.filter((job) => job.review).map((job) => job.id),
      ...data.applications
        .filter((item) => ["needs-input", "uncertain"].includes(item.state))
        .map((item) => item.jobId),
    ]),
  ];
  const runResult = data.searches[0];
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Overview</h1>
          <p>
            {runResult
              ? runResult.finished
                ? "Last search " + stamp(runResult.finished)
                : "Collecting open postings"
              : "Your first search is ready to run."}
          </p>
        </div>
        <SearchButton data={data} run={run} />
      </div>
      <div className="metrics">
        {metrics.map((item, index) => (
          <button
            key={item.label}
            className={`metric ${index === 0 ? "metric-leading" : ""}`}
            onClick={() => navigate(item.target, undefined, item.verdict)}
          >
            <span>
              {item.label}
              <ArrowRight size={16} />
            </span>
            <strong>{item.value.toLocaleString()}</strong>
          </button>
        ))}
      </div>
      <div className="overview-grid">
        <Panel
          className="latest"
          title="Newest postings"
          action={
            <button onClick={() => navigate("Jobs")}>
              View jobs <ArrowRight size={15} />
            </button>
          }
        >
          {newest.length ? (
            <ul className="rows">
              {newest.map((job) => (
                <li key={job.id}>
                  <button
                    className="job-link"
                    onClick={() => navigate("Jobs", job.id)}
                  >
                    <span>
                      <strong>{job.title}</strong>
                      <small>
                        {[job.company, job.places[0]]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                    <span className="tag">
                      {job.decision?.verdict ?? "Awaiting review"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No postings yet">
              Run your search to collect the open jobs exposed by your sources.
            </Empty>
          )}
        </Panel>
        <Panel
          className="attention"
          title="Needs attention"
          action={
            attention.length > 0 && (
              <span className="tag">{attention.length}</span>
            )
          }
        >
          {attention.length ? (
            <ul className="rows">
              {attention.slice(0, 6).map((id) => {
                const job = data.jobs.find((item) => item.id === id);
                const app = data.applications.find((item) => item.jobId === id);
                return (
                  job && (
                    <li key={id}>
                      <button
                        className="job-link"
                        onClick={() =>
                          navigate(app ? "Applications" : "Jobs", id)
                        }
                      >
                        <span>
                          <strong>{job.title}</strong>
                          <small>
                            {data.reminders.includes(id)
                              ? "Follow-up due"
                              : (job.review ?? app?.details)}
                          </small>
                        </span>
                        <ArrowRight size={15} />
                      </button>
                    </li>
                  )
                );
              })}
            </ul>
          ) : (
            <Empty title="You’re caught up">
              Postings that need review and application follow-ups appear here.
            </Empty>
          )}
        </Panel>
        <Panel title="Background work">
          <QueueControls data={data} run={run} />
        </Panel>
        <Panel
          title="Latest activity"
          action={
            <button onClick={() => navigate("Activity")}>
              Full log <ArrowRight size={15} />
            </button>
          }
        >
          {data.activity.length ? (
            <ul className="rows">
              {data.activity.slice(0, 4).map((event, index) => (
                <li className="list-row" key={index}>
                  <div>
                    <span className={event.error ? "failure" : ""}>
                      {event.message}
                    </span>
                    <small>{stamp(event.at)}</small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No activity yet">
              Search and application events will appear as they happen.
            </Empty>
          )}
        </Panel>
      </div>
    </>
  );
}

function QueueControls({ data, run }: ScreenProps) {
  return (
    <>
      <ul className="rows">
        {(Object.keys(laneLabels) as Lane[]).map((lane) => {
          const jobs = data.queues.filter((item) => item.lane === lane);
          const running = jobs.filter(
            (item) => item.state === "running",
          ).length;
          const waiting = jobs.filter((item) =>
            ["queued", "waiting"].includes(item.state),
          ).length;
          return (
            <li key={lane} className="list-row">
              <div>
                <strong>{laneLabels[lane]}</strong>
                <small>
                  {data.paused[lane] ? "Paused · " : ""}
                  {running} running · {waiting} waiting
                </small>
              </div>
              <button
                aria-label={`${data.paused[lane] ? "Resume" : "Pause"} ${lane}`}
                onClick={() =>
                  void run({ type: "pause", lane, paused: !data.paused[lane] })
                }
              >
                {data.paused[lane] ? <Play size={15} /> : <Pause size={15} />}
                {data.paused[lane] ? "Resume" : "Pause"}
              </button>
            </li>
          );
        })}
      </ul>
      {data.providerPause && (
        <p className="muted">
          Subscription paused until {stamp(data.providerPause)}.
        </p>
      )}
    </>
  );
}

export function Activity({ data, run }: ScreenProps) {
  const [sessionPage, setPage] = useState(0);
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Activity</h1>
          <p>Search runs, background queues and subscription sessions.</p>
        </div>
      </div>
      <div className="overview-grid">
        <Panel title="Background queues">
          <QueueControls data={data} run={run} />
          <ul className="rows">
            {data.queues
              .filter((item) => item.state !== "done")
              .slice(0, 12)
              .map((item) => (
                <li className="list-row" key={item.id}>
                  <div>
                    <strong>
                      {laneLabels[item.lane]} ·{" "}
                      {data.jobs.find((job) => job.id === item.jobId)?.title}
                    </strong>
                    <small>
                      {item.state}
                      {item.message && " · " + item.message}
                    </small>
                  </div>
                  {item.state === "failed" && (
                    <button
                      onClick={() => void run({ type: "retry", id: item.id })}
                    >
                      Retry
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </Panel>
        <Panel title="Codex account quota">
          <p className="muted">Account-wide activity and reset times.</p>
          {data.quota?.length ? (
            <ul className="rows">
              {data.quota.map((item, index) => (
                <li key={index} className="list-row">
                  <div>
                    <strong>{item.label}</strong>
                    <small>
                      {item.resetsAt
                        ? "Resets " + stamp(item.resetsAt)
                        : "Reset time unavailable"}
                    </small>
                  </div>
                  <span className="tag">{item.usedPercent}% used</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="Quota unavailable">
              Check the subscription connection in Settings.
            </Empty>
          )}
        </Panel>
      </div>
      <Panel
        title="Subscription sessions"
        action={<span className="tag">{data.sessions.length}</span>}
      >
        {data.sessions.length ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {[
                      "Task",
                      "Model and session",
                      "Attempt",
                      "Input",
                      "Cached",
                      "Output",
                      "Outcome",
                    ].map((item) => (
                      <th scope="col" key={item}>
                        {item}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.sessions
                    .slice(sessionPage * 15, (sessionPage + 1) * 15)
                    .map((session, index) => (
                      <tr key={index}>
                        <td>
                          <strong>
                            {session.task === "Prepare translated master"
                              ? "Translate CV details"
                              : session.task}
                          </strong>
                          <small>
                            {session.jobId
                              ? data.jobs.find(
                                  (job) => job.id === session.jobId,
                                )?.title
                              : stamp(session.at)}
                          </small>
                        </td>
                        <td>
                          {session.model ?? "Unknown model"}
                          <small>
                            {session.sessionId ?? "Session unavailable"}
                          </small>
                        </td>
                        <td>{session.attempt}</td>
                        <td>
                          {session.usage.input?.toLocaleString() ?? "Unknown"}
                        </td>
                        <td>
                          {session.usage.cached?.toLocaleString() ?? "Unknown"}
                        </td>
                        <td>
                          {session.usage.output?.toLocaleString() ?? "Unknown"}
                        </td>
                        <td>{session.outcome}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <div className="actions">
              <button
                disabled={!sessionPage}
                onClick={() => setPage(sessionPage - 1)}
              >
                Previous
              </button>
              <button
                disabled={(sessionPage + 1) * 15 >= data.sessions.length}
                onClick={() => setPage(sessionPage + 1)}
              >
                Next
              </button>
            </div>
          </>
        ) : (
          <Empty title="No sessions recorded">
            Sorting and tailoring sessions appear here with reported usage.
          </Empty>
        )}
      </Panel>
      <Panel title="Activity log">
        <ul className="rows">
          {data.activity.map((event, index) => (
            <li className="list-row" key={index}>
              <span className={event.error ? "failure" : ""}>
                {event.message}
              </span>
              <time>{stamp(event.at)}</time>
            </li>
          ))}
        </ul>
        {!data.activity.length && <Empty title="No events yet" />}
      </Panel>
    </>
  );
}

function PdfPreview({
  draft,
  file,
  close,
  open,
}: {
  draft: Draft;
  file: string;
  close: () => void;
  open: () => void;
}) {
  const section = useRef<HTMLElement>(null);
  const canvases = useRef<HTMLDivElement>(null);
  const [failure, setFailure] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    section.current?.focus();
    let ended = false;
    let destroy: (() => void) | undefined;
    const host = canvases.current;
    async function render() {
      const [pdfjs, worker, buffer] = await Promise.all([
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
        window.falcon.preview(draft.id, file),
      ]);
      if (ended || !host) return;
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const loading = pdfjs.getDocument({
        data: buffer,
        isEvalSupported: false,
        useSystemFonts: true,
      });
      destroy = () => {
        void loading.destroy();
      };
      const pdf = await loading.promise;
      for (let index = 1; index <= pdf.numPages; index++) {
        if (ended) return;
        const page = await pdf.getPage(index);
        const viewport = page.getViewport({ scale: 1.25 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.setAttribute(
          "aria-label",
          `PDF page ${index} of ${pdf.numPages}`,
        );
        await page.render({ canvas, viewport }).promise;
        if (!ended) host.append(canvas);
      }
      if (!ended) setReady(true);
    }
    void render().catch(() => {
      if (!ended)
        setFailure(
          "The preview could not render. Open the PDF in your system viewer.",
        );
    });
    return () => {
      ended = true;
      destroy?.();
      host?.replaceChildren();
    };
  }, [draft.id, file]);
  return (
    <section
      className="preview"
      ref={section}
      tabIndex={-1}
      aria-label={file === "cv.pdf" ? "CV preview" : "Cover letter preview"}
    >
      <header className="panel-heading">
        <h3>{file === "cv.pdf" ? "CV preview" : "Cover letter preview"}</h3>
        <div className="actions">
          <button onClick={open}>Open original draft PDF</button>
          <button onClick={close}>Close preview</button>
        </div>
      </header>
      {failure ? (
        <ErrorMessage message={failure} />
      ) : (
        !ready && <Loading>Rendering PDF…</Loading>
      )}
      <div
        className="pdf-pages"
        ref={canvases}
        tabIndex={ready ? 0 : undefined}
        role="region"
        aria-label="Document pages"
      />
    </section>
  );
}

function JobDetails({ job, data, run }: ScreenProps & { job: Job }) {
  const [comments, setComments] = useState("");
  const [draftId, setDraftId] = useState<number | null>(null);
  const [preview, setPreview] = useState("");
  const previewTrigger = useRef<HTMLButtonElement | null>(null);
  const revisions = data.drafts.filter((item) => item.jobId === job.id);
  const current = revisions.find((item) => item.id === draftId) ?? revisions[0];
  const tasks = data.queues.filter((item) => item.jobId === job.id);
  const busy = tasks.some(
    (item) =>
      item.lane === "tailoring" &&
      ["running", "queued", "waiting"].includes(item.state),
  );
  const application = data.applications.find((item) => item.jobId === job.id);
  return (
    <div className="job-detail" aria-label={`Details for ${job.title}`}>
      <div className="actions metadata">
        <span className="tag">
          {data.settings.sources.find((source) => source.id === job.source)
            ?.label ?? job.source}
        </span>
        {job.opportunity && <span className="tag">{job.opportunity}</span>}
        {job.mode && <span className="tag">{job.mode}</span>}
        <span className="muted">Posted {date(job.postedAt)}</span>
      </div>
      <div className="actions">
        <button onClick={() => void run({ type: "open-posting", id: job.id })}>
          <ExternalLink size={15} /> Open posting
        </button>
        <button onClick={() => void run({ type: "folder", id: job.id })}>
          <FolderOpen size={16} /> Open application folder
        </button>
      </div>
      <div className="detail-block">
        <h3>Sorting decision</h3>
        {job.decision ? (
          <>
            <p>{job.decision.reason}</p>
            {job.decision.evidence.map((quote, index) => (
              <blockquote key={index}>{quote}</blockquote>
            ))}
            <small className="muted">
              Decision by{" "}
              {job.decision.method === "rules"
                ? "search requirements"
                : job.decision.method === "user"
                  ? "you"
                  : job.decision.method === "jev"
                    ? "Jev"
                    : "the subscription"}
            </small>
          </>
        ) : (
          <p className="muted">No verdict yet.</p>
        )}
        {job.review && <p className="failure">{job.review}</p>}
        <Field label="Change verdict">
          <Dropdown
            value={job.decision?.verdict ?? ""}
            options={[{ value: "", label: "Choose a verdict" }, ...verdicts]}
            onChange={(verdict) => {
              if (verdict)
                void run({
                  type: "decision",
                  id: job.id,
                  verdict,
                });
            }}
          />
        </Field>
      </div>
      <details className="posting" open>
        <summary>Posting description</summary>
        {job.description ? (
          <p className="posting-text">{job.description}</p>
        ) : (
          <p className="muted">
            The source did not expose a complete description.
          </p>
        )}
      </details>
      {!!job.sourceText && (
        <details className="posting">
          <summary>Original source text</summary>
          <pre>{job.sourceText}</pre>
        </details>
      )}
      <div className="detail-block">
        <h3>Application documents</h3>
        {current && (
          <>
            <Field label="Draft version">
              <Dropdown
                value={current.id}
                options={revisions.map((draft) => ({
                  value: draft.id,
                  label: `${stamp(draft.createdAt)} · ${languageName[draft.language]} · ${draft.status === "ready" ? "Ready for review" : "Needs review"}`,
                }))}
                onChange={(id) => {
                  setDraftId(id);
                  setPreview("");
                }}
              />
            </Field>
            <p>{current.notes}</p>
            {data.settings.profile.updatedAt > current.profileUpdatedAt && (
              <p className="muted">
                Your base CV or tailoring settings changed on{" "}
                {date(data.settings.profile.updatedAt)} after this draft was
                created.
              </p>
            )}
            <div className="actions">
              {current.files.map((file) => (
                <button
                  key={file}
                  aria-pressed={preview === file}
                  onClick={(event) => {
                    previewTrigger.current = event.currentTarget;
                    setPreview(file);
                  }}
                >
                  <FileText size={15} /> Preview{" "}
                  {file === "cv.pdf" ? "CV" : "cover letter"}
                </button>
              ))}
              <button
                onClick={() =>
                  void run({
                    type: "open-file",
                    group: "draft",
                    id: current.id,
                    file: "editable-cv.html",
                  })
                }
              >
                Open editable source
              </button>
            </div>
          </>
        )}
        {current && (
          <Field label="Revision comments">
            <textarea
              rows={3}
              placeholder="For example, put the data pipeline work first."
              value={comments}
              onChange={(event) => setComments(event.target.value)}
            />
          </Field>
        )}
        <div className="actions">
          <button
            className="primary"
            disabled={busy}
            onClick={async () => {
              if (await run({ type: "tailor", id: job.id, comments })) {
                setComments("");
                setDraftId(null);
              }
            }}
          >
            <Sparkles size={15} />
            {busy ? "Tailoring queued…" : current ? "Re-tailor" : "Tailor"}
          </button>
          <button
            disabled={
              !!application &&
              ([
                "queued",
                "submitted",
                "rejected",
                "interview",
                "uncertain",
              ].includes(application.state) ||
                (!!application.autoSubmit &&
                  !!application.draftId &&
                  ["entry-point", "needs-input"].includes(application.state)))
            }
            onClick={() =>
              void run({ type: "apply", id: job.id, draftId: current?.id })
            }
          >
            Apply and submit
          </button>
        </div>
        {application && (
          <p className="muted">
            {states[application.state]} · {application.details}
          </p>
        )}
        {tasks.find((item) => item.lane === "tailoring")?.state ===
          "failed" && (
          <p className="failure">
            {tasks.find((item) => item.lane === "tailoring")?.message}
          </p>
        )}
        {current && preview && (
          <PdfPreview
            key={current.id + preview}
            draft={current}
            file={preview}
            close={() => {
              setPreview("");
              requestAnimationFrame(() => previewTrigger.current?.focus());
            }}
            open={() =>
              void run({
                type: "open-file",
                group: "draft",
                id: current.id,
                file: preview,
              })
            }
          />
        )}
      </div>
    </div>
  );
}

export function Jobs({
  data,
  run,
  selected: initial,
  initialFilter,
}: ScreenProps & { selected?: number; initialFilter?: JobsFilter }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<JobsFilter>(initialFilter ?? "All jobs");
  const [selected, setSelected] = useState<number | null>(initial ?? null);
  const [size, setSize] = useState(25);
  const [ascending, setAscending] = useState(false);
  const ready = new Set(
    data.drafts
      .filter((draft) => draft.status === "ready")
      .map((draft) => draft.jobId),
  );
  const hits = data.jobs.filter(
    (job) =>
      (filter === "All jobs" ||
        (filter === "Needs review"
          ? job.review
          : filter === "Ready drafts"
            ? ready.has(job.id)
            : job.decision?.verdict === filter)) &&
      [job.title, job.company, ...job.places]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  if (ascending) hits.reverse();
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Jobs</h1>
          <p>{data.jobs.length.toLocaleString()} collected postings</p>
        </div>
        <div className="actions">
          <button
            disabled={!data.jobs.length}
            onClick={() => void run({ type: "recheck" })}
          >
            Recheck existing jobs
          </button>
          <SearchButton data={data} run={run} />
        </div>
      </div>
      <Panel title="Posting list">
        <div className="toolbar">
          <Field label="Find a job">
            <input
              type="search"
              placeholder="Title, employer or place"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setSize(25);
              }}
            />
          </Field>
          <Field label="Filter jobs">
            <Dropdown
              value={filter}
              options={[
                "All jobs",
                ...verdicts,
                "Needs review",
                "Ready drafts",
              ]}
              onChange={(value) => {
                setFilter(value);
                setSize(25);
              }}
            />
          </Field>
          <button
            aria-pressed={ascending}
            onClick={() => setAscending(!ascending)}
          >
            <ArrowDownUp size={15} />
            {ascending ? "Oldest first" : "Newest first"}
          </button>
        </div>
        {hits.length ? (
          <ul className="rows job-rows">
            {hits.slice(0, size).map((job) => (
              <li key={job.id}>
                <button
                  className="job-link"
                  aria-expanded={selected === job.id}
                  onClick={() =>
                    setSelected(selected === job.id ? null : job.id)
                  }
                >
                  <span>
                    <strong>{job.title}</strong>
                    <small>
                      {[job.company, job.places.join(", "), job.opportunity]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  <span className="job-meta">
                    <span
                      className={`tag ${job.decision?.verdict === "Strong match" ? "highlight" : ""}`}
                    >
                      {job.decision?.verdict ??
                        (job.review ? "Needs review" : "Unsorted")}
                    </span>
                    <time>{date(job.postedAt)}</time>
                  </span>
                </button>
                {selected === job.id && (
                  <JobDetails key={job.id} job={job} data={data} run={run} />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty title={data.jobs.length ? "No matching jobs" : "No jobs yet"}>
            {data.jobs.length
              ? "Adjust the search text or verdict filter."
              : "Run your first search from Overview."}
          </Empty>
        )}
        {size < hits.length && (
          <button onClick={() => setSize(size + 25)}>Show more jobs</button>
        )}
      </Panel>
    </>
  );
}

function ApplicationDetails({
  item,
  job,
  data,
  run,
}: ScreenProps & { item: Application; job: Job }) {
  const [record, setRecord] = useState(false);
  const [submitted, setSubmitted] = useState(
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Berlin",
      dateStyle: "short",
    }).format(new Date()),
  );
  const [reference, setReference] = useState(item.reference ?? "");
  const [actualAnswers, setActualAnswers] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>(
    item.preparedAnswers ?? {},
  );
  const mayRecord = ["entry-point", "uncertain", "needs-input"].includes(
    item.state,
  );
  const running = data.queues.some(
    ({ jobId, lane, state }) =>
      jobId === job.id &&
      lane === "applying" &&
      ["queued", "running", "waiting"].includes(state),
  );
  const mayResume =
    item.autoSubmit &&
    item.draftId &&
    !running &&
    (item.state === "entry-point" ||
      (item.state === "needs-input" && !item.questions?.length));
  return (
    <div className="job-detail">
      <p>{item.details || "The applying queue is preparing this job."}</p>
      {item.submittedAt && (
        <p>
          Submitted {date(item.submittedAt)}
          {item.reference && ` · Reference ${item.reference}`}
        </p>
      )}
      <div className="actions">
        {mayResume && (
          <button
            className="primary"
            onClick={() => void run({ type: "resume-application", id: job.id })}
          >
            Resume application
          </button>
        )}
        {item.state === "entry-point" && !item.autoSubmit && (
          <button
            className="primary"
            onClick={() =>
              void run({
                type: "open-entry",
                id: job.id,
                browser: data.browser === "ready" ? "neo" : "system",
              })
            }
          >
            <ExternalLink size={15} /> Open application entry
          </button>
        )}
        <button onClick={() => void run({ type: "folder", id: job.id })}>
          <FolderOpen size={15} /> Open application folder
        </button>
        {item.state === "entry-point" && !item.autoSubmit && (
          <button
            onClick={() =>
              void run({ type: "application-uncertain", id: job.id })
            }
          >
            Mark outcome uncertain
          </button>
        )}
        {["submitted", "uncertain", "interview", "rejected"].includes(
          item.state,
        ) && (
          <button
            onClick={() =>
              void run({ type: "application-receipt", id: job.id })
            }
          >
            Save receipt
          </button>
        )}
        {mayRecord && !running && (
          <button aria-expanded={record} onClick={() => setRecord(!record)}>
            Record a submission
          </button>
        )}
      </div>
      {item.state === "needs-input" && !!item.questions?.length && (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void run({ type: "application-answers", id: job.id, answers });
          }}
        >
          {item.questions.map((question) => (
            <Field label={question.label} key={question.key}>
              <textarea
                required
                rows={2}
                value={
                  answers[question.key] ??
                  item.preparedAnswers?.[question.key] ??
                  ""
                }
                onChange={(event) =>
                  setAnswers({ ...answers, [question.key]: event.target.value })
                }
              />
            </Field>
          ))}
          <div>
            <button className="primary" type="submit">
              Save answers and continue
            </button>
          </div>
        </form>
      )}
      {record && (
        <form
          className="stack"
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              await run({
                type: "record-application",
                id: job.id,
                submittedAt: submitted,
                reference,
                actualAnswers,
              })
            )
              setRecord(false);
          }}
        >
          <div className="fields">
            <Field label="Submitted date">
              <input
                type="date"
                value={submitted}
                onChange={(event) => setSubmitted(event.target.value)}
                required
              />
            </Field>
            <Field label="Employer reference">
              <input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
              />
            </Field>
          </div>
          <Field
            label="Actual form answers"
            note="Record the answers you submitted."
          >
            <textarea
              rows={3}
              value={actualAnswers}
              onChange={(event) => setActualAnswers(event.target.value)}
            />
          </Field>
          <div>
            <button type="submit" className="primary">
              Save submission record
            </button>
          </div>
        </form>
      )}
      {data.reminders.includes(job.id) && (
        <div className="reminder">
          <strong>Follow-up due</strong>
          <div className="actions">
            {(
              [
                ["resolve", "Mark resolved"],
                ["snooze", "Snooze one business day"],
                ["dismiss", "Dismiss"],
              ] as const
            ).map(([action, label]) => (
              <button
                key={action}
                onClick={() =>
                  void run({ type: "reminder", id: job.id, action })
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function Applications({
  data,
  run,
  selected,
}: ScreenProps & { selected?: number }) {
  const [opened, setOpened] = useState<number | null>(selected ?? null);
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Applications</h1>
          <p>Review application entry points, submissions and follow-ups.</p>
        </div>
      </div>
      <Panel title="Tracked applications">
        {data.applications.length ? (
          <ul className="rows">
            {data.applications.map((item) => {
              const job = data.jobs.find((job) => job.id === item.jobId);
              return (
                job && (
                  <li key={item.jobId}>
                    <button
                      className="job-link"
                      aria-expanded={opened === job.id}
                      onClick={() =>
                        setOpened(opened === job.id ? null : job.id)
                      }
                    >
                      <span>
                        <strong>{job.title}</strong>
                        <small>{job.company}</small>
                      </span>
                      <span className="tag">{states[item.state]}</span>
                    </button>
                    {opened === job.id && (
                      <ApplicationDetails
                        key={job.id}
                        item={item}
                        job={job}
                        data={data}
                        run={run}
                      />
                    )}
                  </li>
                )
              );
            })}
          </ul>
        ) : (
          <Empty title="No applications yet">
            Open a job and choose Apply to prepare an application.
          </Empty>
        )}
      </Panel>
    </>
  );
}
