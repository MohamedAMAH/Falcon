import { isPrimaryMatch } from "../data";
import {
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  FileText,
  FolderOpen,
  Inbox,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import {
  ago,
  blockerLabels,
  verdictLabel,
  type DashboardJob,
  type Verdict,
} from "../data";
import type { Draft, FitBlocker, JobSummary } from "../../../shared/types";
import { jobFeedbackReasons } from "../../../shared/types";
import { applicationPdfKind } from "../../../shared/documents";
import {
  opportunityLabel,
  type Opportunity,
} from "../../../shared/opportunities";
import { uploadedCvLayout } from "../../../shared/setup-cv";
import { Dropdown } from "../../ui/dropdown";
import { JobList } from "../jobs/job-list";
import { ApplicationDetails, PdfPreview } from "../jobs/details";
import { Field, languageName, stamp } from "../../ui";
import { applicationLabels, isActive, matchesSource } from "../live";
import { cx, useDash } from "../state";
import {
  Empty,
  NewDot,
  PlaceTag,
  PostingSummary,
  Tag,
  VerdictTag,
  SegPill,
} from "../ui";

type View = "new" | "matches" | "related" | "all" | "filtered" | "archived";
const views: { id: View; label: string }[] = [
  { id: "new", label: "New" },
  { id: "matches", label: "Matches" },
  { id: "related", label: "Related and uncertain" },
  { id: "all", label: "All" },
  { id: "archived", label: "Archived" },
  { id: "filtered", label: "Filtered out" },
];
const order: Verdict[] = ["strong", "possible", "pending", "filtered"];
const blockers = Object.entries(blockerLabels) as [FitBlocker, string][];
type FitFilter = Verdict | FitBlocker;
const sourceLabel = (name: string) =>
  name === "Bundesagentur für Arbeit" ? "Arbeitsagentur" : name;
const kindColors = new Map(
  (
    [
      ["Werkstudent", "#c99a2e"],
      ["Abschlussarbeit", "#8f6448"],
      ["Vollzeit", "#6b7563"],
      ["Teilzeit", "#98a08a"],
      ["Minijob", "#879049"],
      ["Midijob", "#4c6987"],
      ["Aushilfe", "#57846f"],
      ["Saisonarbeit", "#a46c3e"],
      ["Praktikum", "#4c7887"],
      ["Ausbildung", "#7b5675"],
      ["Duales Studium", "#7b7daa"],
      ["Traineeprogramm", "#a0573a"],
      ["Promotionsstelle", "#556696"],
      ["Freiwilligendienst", "#5d8a3a"],
    ] satisfies [Opportunity, string][]
  ).map(([kind, color]) => [opportunityLabel(kind), color]),
);

const relevanceOrder = { direct: 0, adjacent: 2, uncertain: 3, outside: 4 };

function byBest(a: DashboardJob, b: DashboardJob) {
  return (
    Number(a.verdict === "filtered") - Number(b.verdict === "filtered") ||
    (a.relevance ? relevanceOrder[a.relevance] : 1) -
      (b.relevance ? relevanceOrder[b.relevance] : 1) ||
    order.indexOf(a.verdict) - order.indexOf(b.verdict) ||
    a.place - b.place ||
    a.postedHoursAgo - b.postedHoursAgo ||
    a.hoursAgo - b.hoursAgo
  );
}

const toggle = <T,>(list: T[], value: T) =>
  list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];

const inView = (job: DashboardJob, id: View) =>
  id === "new"
    ? job.isNew && !job.expired && !job.closed && !job.agedOut && !job.outsidePreferences &&
      (isPrimaryMatch(job) || job.verdict === "pending")
    : id === "matches"
      ? isPrimaryMatch(job)
      : id === "related"
        ? !job.expired && !job.closed && !job.agedOut && job.verdict !== "filtered" &&
          (job.relevance === "adjacent" || job.relevance === "uncertain")
        : id === "filtered"
          ? job.verdict === "filtered"
          : id === "archived" ? !!(job.expired || job.closed || job.agedOut) : true;

/* A filter group with a quiet title and a Clear link once something is on. */
function Group({
  title,
  onClear,
  children,
}: {
  title: string;
  onClear?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="db-facet-group" role="group" aria-label={title}>
      <div className="db-facet-head">
        <h3>{title}</h3>
        {onClear && (
          <button type="button" className="db-facet-clear" onClick={onClear}>
            Clear
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

/* The old Studio filter row: a drawn checkbox, a colour dot, label, count. */
function Option({
  checked,
  onClick,
  dot,
  label,
  count,
}: {
  checked: boolean;
  onClick: () => void;
  dot: ReactNode;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      className="db-option"
      onClick={onClick}
    >
      <span className="db-check" aria-hidden>
        {checked && <Check size={12} strokeWidth={3} />}
      </span>
      {dot}
      <span className="db-option-label">{label}</span>
      <small>{count}</small>
    </button>
  );
}

export function Jobs() {
  const {
    jobs: catalog,
    preferredKinds,
    data,
    rankedPlaces: places,
    sources,
    selected,
    sourceFilter,
    jobSection,
  } = useDash();
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        event.key !== "/" ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof HTMLElement &&
          event.target.closest("input, textarea, select, [contenteditable]"))
      )
        return;
      event.preventDefault();
      search.current?.focus();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const [view, setView] = useState<View>(
    sourceFilter || selected !== null ? "all" : "matches",
  );
  const [query, setQuery] = useState("");
  const searchQuery = useDeferredValue(query);
  const [sort, setSort] = useState<"best" | "newest">("best");
  const [fitFilter, setFitFilter] = useState<FitFilter[]>([]);
  const [placeFilter, setPlaceFilter] = useState<number[]>([]);
  const [kindFilter, setKindFilter] = useState<string[]>([]);
  const [sourceList, setSourceList] = useState<string[]>(
    sourceFilter ? [sourceFilter] : [],
  );
  const [allSources, setAllSources] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const empty = !catalog.length;
  const jobs = useMemo(
    () =>
      kindFilter.length
        ? catalog.filter((job) =>
            job.kinds.some((kind) => kindFilter.includes(kind)),
          )
        : catalog,
    [catalog, kindFilter],
  );
  const kindCounts = useMemo(() => {
    const counts = new Map(preferredKinds.map((kind) => [kind, 0]));
    for (const job of catalog)
      for (const kind of job.kinds) {
        const count = counts.get(kind);
        if (count !== undefined) counts.set(kind, count + 1);
      }
    return counts;
  }, [catalog, preferredKinds]);

  const visible = useMemo(() => {
    if (empty) return [];
    const words = searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
    return jobs
      .filter((job) => inView(job, view))
      .filter(
        (job) =>
          !fitFilter.length ||
          fitFilter.includes(job.verdict) ||
          job.blockers?.some((kind) => fitFilter.includes(kind)),
      )
      .filter((job) => !placeFilter.length || placeFilter.includes(job.place))
      .filter(
        (job) =>
          !sourceList.length ||
          sourceList.some((source) => matchesSource(job, source)),
      )
      .filter((job) =>
        words.every((word) =>
          `${job.title} ${job.company} ${job.city}`
            .toLowerCase()
            .includes(word),
        ),
      )
      .sort(
        sort === "best"
          ? byBest
          : (a, b) => a.postedHoursAgo - b.postedHoursAgo || b.id - a.id,
      );
  }, [
    jobs,
    view,
    searchQuery,
    sort,
    fitFilter,
    placeFilter,
    sourceList,
    empty,
  ]);

  const current = visible.find((job) => job.id === selected) ?? visible[0];
  const original = data.jobs.find((job) => job.id === current?.id);
  const counts = useMemo(() => {
    const verdicts = new Map<Verdict, number>();
    const blocking = new Map<FitBlocker, number>();
    const places = new Map<number, number>();
    const sources = new Map<string, number>();
    let unseen = 0;
    for (const job of jobs) {
      if (inView(job, "new")) unseen++;
      verdicts.set(job.verdict, (verdicts.get(job.verdict) ?? 0) + 1);
      for (const kind of job.blockers ?? [])
        blocking.set(kind, (blocking.get(kind) ?? 0) + 1);
      places.set(job.place, (places.get(job.place) ?? 0) + 1);
      for (const source of job.sourceIds)
        sources.set(source, (sources.get(source) ?? 0) + 1);
    }
    return {
      verdicts,
      blocking,
      places,
      sources,
      views: {
        new: unseen,
        matches: jobs.filter(isPrimaryMatch).length,
        related: jobs.filter((job) => inView(job, "related")).length,
        filtered: verdicts.get("filtered") ?? 0,
        all: jobs.length,
        archived: jobs.filter((job) => inView(job, "archived")).length,
      },
    };
  }, [jobs]);
  const activeFilters =
    fitFilter.length +
    placeFilter.length +
    kindFilter.length +
    sourceList.length;
  const kinds = [...kindCounts.keys()].sort();
  const rankedSources = useMemo(
    () =>
      [
        ...new Map([
          ...[...counts.sources.keys()].map(
            (id) => [id, { id, name: id }] as const,
          ),
          ...sources.map(({ id, name }) => [id, { id, name }] as const),
        ]).values(),
      ].sort(
        (a, b) =>
          (counts.sources.get(b.id) ?? 0) - (counts.sources.get(a.id) ?? 0) ||
          a.name.localeCompare(b.name),
      ),
    [counts.sources, sources],
  );
  const shownSources = allSources
    ? rankedSources
    : rankedSources.filter(
        ({ id }, index) => index < 5 || sourceList.includes(id),
      );

  return (
    <div className="db-page db-jobs">
      <header className="db-head">
        <div>
          <h1>Jobs</h1>
          <p>
            {empty
              ? "Nothing collected yet"
              : `${visible.length} shown · sorted by ${sort === "best" ? "fit, then your place order" : "posting date"}`}
          </p>
        </div>
      </header>

      <div className="db-toolbar">
        <div className="db-seg" role="tablist" aria-label="Show">
          <SegPill />
          {views.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={view === item.id}
              onClick={() => setView(item.id)}
            >
              {item.label}
              <b>{counts.views[item.id]}</b>
            </button>
          ))}
        </div>
        <label className="db-search">
          <Search size={15} />
          <input
            ref={search}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search titles, employers and places"
            aria-label="Search jobs"
          />
          <kbd>/</kbd>
        </label>
        <button
          type="button"
          className="db-button db-filter-toggle"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <SlidersHorizontal size={15} /> Filters
          {activeFilters > 0 && <b className="db-badge">{activeFilters}</b>}
        </button>
        <div className="db-seg db-seg-quiet" aria-label="Sort">
          <SegPill />
          <button
            type="button"
            aria-pressed={sort === "best"}
            onClick={() => setSort("best")}
          >
            Best fit
          </button>
          <button
            type="button"
            aria-pressed={sort === "newest"}
            onClick={() => setSort("newest")}
          >
            Newest
          </button>
        </div>
      </div>

      <div className={cx("db-split", empty && "is-empty")}>
        <aside
          className={cx("db-facets", filtersOpen && "is-open")}
          aria-label="Filters"
        >
          <Group
            title="Fit"
            onClear={fitFilter.length ? () => setFitFilter([]) : undefined}
          >
            {order.map((verdict) => (
              <Option
                key={verdict}
                checked={fitFilter.includes(verdict)}
                onClick={() => setFitFilter(toggle(fitFilter, verdict))}
                dot={<i className={cx("db-fdot", `is-${verdict}`)} />}
                label={verdictLabel[verdict]}
                count={counts.verdicts.get(verdict) ?? 0}
              />
            ))}
            {blockers.map(([kind, label]) => (
              <Option
                key={kind}
                checked={fitFilter.includes(kind)}
                onClick={() => {
                  if (view === "matches") setView("filtered");
                  setFitFilter(toggle(fitFilter, kind));
                }}
                dot={<i className={cx("db-fdot", `is-${kind}`)} />}
                label={label}
                count={counts.blocking.get(kind) ?? 0}
              />
            ))}
          </Group>
          <Group
            title="Place"
            onClear={placeFilter.length ? () => setPlaceFilter([]) : undefined}
          >
            {places.map((place, index) => (
              <Option
                key={place.name}
                checked={placeFilter.includes(index)}
                onClick={() => setPlaceFilter(toggle(placeFilter, index))}
                dot={
                  <i
                    className={cx("db-fdot is-place", place.tone)}
                    aria-hidden
                  />
                }
                label={place.name}
                count={counts.places.get(index) ?? 0}
              />
            ))}
          </Group>
          {kinds.length > 0 && (
            <Group
              title="Kind"
              onClear={kindFilter.length ? () => setKindFilter([]) : undefined}
            >
              {kinds.map((kind) => (
                <Option
                  key={kind}
                  checked={kindFilter.includes(kind)}
                  onClick={() => setKindFilter(toggle(kindFilter, kind))}
                  dot={
                    <i
                      className="db-fdot"
                      style={{ backgroundColor: kindColors.get(kind) }}
                      aria-hidden
                    />
                  }
                  label={kind}
                  count={kindCounts.get(kind) ?? 0}
                />
              ))}
            </Group>
          )}
          <Group
            title="Source"
            onClear={sourceList.length ? () => setSourceList([]) : undefined}
          >
            {shownSources.map(({ id, name }) => (
              <Option
                key={id}
                checked={sourceList.includes(id)}
                onClick={() => setSourceList(toggle(sourceList, id))}
                dot={<i className="db-fdot is-source" />}
                label={sourceLabel(name)}
                count={counts.sources.get(id) ?? 0}
              />
            ))}
            {rankedSources.length > 5 && (
              <button
                type="button"
                className="db-facet-more"
                onClick={() => setAllSources(!allSources)}
              >
                {allSources
                  ? "Show fewer"
                  : `Show all ${rankedSources.length} sources`}
              </button>
            )}
          </Group>
        </aside>
        {visible.length ? (
          <JobList jobs={visible} reader>
            {(job, index) => (
              <ListItem
                job={job}
                active={job.id === current?.id}
                position={index + 1}
                total={visible.length}
              />
            )}
          </JobList>
        ) : (
          <div className="db-list" role="listbox" aria-label="Jobs">
            <Empty
              icon={<Inbox size={18} />}
              title={empty ? "No postings yet" : "No jobs match"}
            >
              {empty
                ? "Run the first search and Falcon collects postings here."
                : "Clear a filter or the search to see more."}
            </Empty>
          </div>
        )}
        {!empty && (
          <div className="db-reader-wrap">
            {current && original ? (
              <Reader
                key={current.id}
                job={current}
                original={original}
                section={current.id === selected ? jobSection : undefined}
              />
            ) : (
              <Empty
                icon={<Sparkles size={18} />}
                title="Pick a job to read it"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const ListItem = memo(function ListItem({
  job,
  active,
  position,
  total,
}: {
  job: DashboardJob;
  active: boolean;
  position: number;
  total: number;
}) {
  const { select } = useDash();
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      aria-posinset={position}
      aria-setsize={total}
      className={cx(
        "db-item",
        active && "is-active",
        job.verdict === "filtered" && "is-dim",
      )}
      onClick={() => select(job.id)}
    >
      <PostingSummary job={job} />
    </button>
  );
});

function Reader({
  job,
  original,
  section,
}: {
  job: DashboardJob;
  original: JobSummary;
  section?: "drafts" | "application";
}) {
  const { run, data, rankedPlaces } = useDash();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [startingApplication, setStartingApplication] = useState(false);
  const [showApplication, setShowApplication] = useState(
    section === "application",
  );
  const application = data.applications.find((item) => item.jobId === job.id);
  const { profile } = data.settings;
  const sorting = job.sorting;
  const needsVerdict = !original.decision && !sorting;
  const fit = original.decision?.assessment ?? original.decision;
  const available = !job.closed && !job.expired;
  const originalCv = data.documents.find(
    ({ id, kind }) => kind === "cv" && id === profile.source,
  );
  const canStartApplication =
    available && !sorting &&
    job.verdict !== "filtered" &&
    (!application ||
      (!application.autoSubmit &&
        ["entry-point", "needs-input"].includes(application.state)));
  const canApplyWithOriginal =
    available && !sorting &&
    profile.cvMode !== "latex" &&
    !!originalCv &&
    job.verdict !== "filtered" &&
    (canStartApplication ||
      (application?.state === "needs-input" &&
        application.originalCvId &&
        application.originalCvId !== originalCv.id &&
        !application.preparedAnswers));
  const canApplyWithoutTailoring =
    canStartApplication &&
    profile.cvMode === "latex" &&
    Boolean(
      uploadedCvLayout(profile) && profile.approved.en && profile.approved.de,
    );
  const canApplyAfterReview =
    available && needsVerdict &&
    !application &&
    (data.settings.profile.cvMode !== "original-pdf" || !!originalCv);
  const applyWithOriginal = profile.cvMode !== "latex" && !!originalCv;
  const directApplication = canApplyWithoutTailoring
    ? {
        type: "apply-approved-cv" as const,
        title: "Approved CV",
        note: "Uses the PDF for the application’s language.",
        label: "Apply without tailoring",
      }
    : canApplyWithOriginal && !canApplyAfterReview
      ? {
          type: "apply-original" as const,
          title: "Original CV",
          note: originalCv.filename,
          label: "Apply with original CV",
        }
      : null;
  const related = data.applications.find(
    (item) =>
      item.jobId !== job.id &&
      item.submittedAt &&
      data.jobs.some(
        (posting) =>
          posting.id === item.jobId &&
          posting.company.trim().toLowerCase() ===
            job.company.trim().toLowerCase(),
      ),
  );
  const applySection = useRef<HTMLElement>(null);
  const draftSection = useRef<HTMLElement>(null);
  useEffect(() => {
    const target =
      section === "drafts"
        ? draftSection.current
        : section === "application"
          ? applySection.current
          : null;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest" });
    }
  }, [section]);

  return (
    <article className="db-reader" aria-label={`Details for ${job.title}`}>
      <div className="db-reader-tags">
        <NewDot on={job.isNew} />
        <VerdictTag verdict={job.verdict} />
        {job.expired && <Tag>Deadline passed</Tag>}
        {job.closed && <Tag>Closed by employer</Tag>}
        {job.agedOut && !job.closed && !job.expired && <Tag>Archived by age</Tag>}
        {job.outsidePreferences && <Tag>Outside stated preferences</Tag>}
        {!job.closed && !job.expired && original.availability?.status === "active" && <Tag>Availability verified</Tag>}
        {job.blockers?.map((kind) => (
          <Tag key={kind}>{blockerLabels[kind]}</Tag>
        ))}
        <PlaceTag job={job} />
        <Tag>{job.kind}</Tag>
        {job.mode && <Tag>{job.mode}</Tag>}
      </div>
      <h2 className="db-reader-title">{job.title}</h2>
      <p className="db-reader-sub">
        {[job.company, job.city, sourceLabel(job.source)]
          .filter(Boolean)
          .join(" · ")}
        {original.postedAt &&
          ` · Posted ${ago(job.postedHoursAgo).toLowerCase()}`}
      </p>
      <details>
        <summary>Fit and requirements</summary>
        <dl>
          <dt>Role relevance</dt>
          <dd>{fit?.relevance ?? "Awaiting assessment"}</dd>
          <dt>CV fit</dt>
          <dd>{fit?.candidateVerdict ?? fit?.verdict ?? "Awaiting assessment"}</dd>
          <dt>Location</dt>
          <dd>{rankedPlaces[job.place]?.name ?? "Unspecified"} · {job.mode ?? "Arrangement unspecified"}</dd>
          <dt>Experience and language</dt>
          <dd>{fit?.blockers?.length
            ? fit.blockers.map(({ kind }) => blockerLabels[kind]).join(", ")
            : "No verified experience or German-language blocker recorded"}</dd>
          <dt>Application deadline</dt>
          <dd>{original.validThrough ? stamp(original.validThrough) : "Unspecified"}</dd>
        </dl>
      </details>
      <div className="db-actions">
        {!job.expired && (
          <button type="button" className="db-button"
            onClick={() => void run({ type: "verify-posting", id: job.id })}>
            Check availability
          </button>
        )}
        <button
          type="button"
          className="db-primary"
          onClick={() => void run({ type: "open-posting", id: job.id })}
        >
          Open posting <ArrowUpRight size={15} />
        </button>
        <button
          type="button"
          className="db-button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(original.url);
              setCopyError(false);
              setCopied(true);
            } catch {
              setCopyError(true);
            }
          }}
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? "Copied" : "Copy link"}
        </button>
        <button
          type="button"
          className="db-button"
          onClick={() => void run({ type: "folder", id: job.id })}
        >
          <FolderOpen size={15} /> Open application folder
        </button>
      </div>
      {copyError && (
        <p role="alert" className="db-flag">
          Falcon could not copy this link.
        </p>
      )}
      {job.company && related && (
        <p className="db-flag">
          <AlertTriangle size={14} /> You have another application with this
          employer.
        </p>
      )}

      <section className="db-why">
        <h3>Sorting decision</h3>
        <p>
          {sorting
            ? "Manual actions are available when sorting finishes."
            : needsVerdict && !original.review
              ? "Falcon has no verdict for this posting. You can decide how to proceed."
              : job.reason}
        </p>
        {original.review && original.decision && (
          <p className="db-flag">
            <AlertTriangle size={14} />
            {original.review}
          </p>
        )}
        {original.decision?.evidence.map((quote, index) => (
          <blockquote key={index}>{quote}</blockquote>
        ))}
        {original.decision?.blockers
          ?.filter(({ quote }) => !original.decision?.evidence.includes(quote))
          .map(({ kind, quote }) => (
            <blockquote key={kind}>{quote}</blockquote>
          ))}
        {needsVerdict && (
          <div className="db-actions">
            <button
              type="button"
              className="db-button"
              onClick={() =>
                void run({ type: "decision", id: job.id, verdict: "Fits" })
              }
            >
              <Check size={15} /> Fits
            </button>
            <button
              type="button"
              className="db-button"
              onClick={() =>
                void run({
                  type: "decision",
                  id: job.id,
                  verdict: "Filtered out",
                })
              }
            >
              Exclude
            </button>
            {canApplyAfterReview && (
              <button
                type="button"
                className="db-button"
                disabled={startingApplication}
                onClick={async () => {
                  setStartingApplication(true);
                  try {
                    if (await run({ type: "apply-after-review", id: job.id }))
                      setShowApplication(true);
                  } finally {
                    setStartingApplication(false);
                  }
                }}
              >
                <Send size={15} />{" "}
                {applyWithOriginal ? "Apply with original CV" : "Apply"}
              </button>
            )}
          </div>
        )}
        {original.decision && (
          <Field label="Change verdict">
            <Dropdown
              value={original.decision?.verdict ?? ""}
              options={[
                { value: "", label: "Choose a verdict" },
                "Strong match",
                "Possible match",
                "Filtered out",
              ]}
              onChange={(verdict) => {
                if (verdict)
                  void run({ type: "decision", id: job.id, verdict });
              }}
            />
          </Field>
        )}
        {original.decision?.method === "user" && original.decision.verdict === "Filtered out" && (
          <Field label="Why did you exclude this job?">
            <Dropdown
              value={original.decision.feedback ?? ""}
              options={[{ value: "", label: "Choose an optional reason" }, ...jobFeedbackReasons]}
              onChange={(reason) => {
                if (reason) void run({ type: "job-feedback", id: job.id, reason });
              }}
            />
          </Field>
        )}
      </section>

      <section className="db-docs" ref={draftSection} tabIndex={-1}>
        <header>
          <h3>Application documents</h3>
        </header>
        {data.settings.profile.cvMode === "original-pdf" ? (
          <p>
            {data.settings.profile.coverLetter
              ? "Falcon sends your original CV with a cover letter for each job."
              : "Falcon uses your original PDF for every application."}
          </p>
        ) : sorting ? (
          <p>Tailoring is available when sorting finishes.</p>
        ) : (
          <Drafts job={job} />
        )}
      </section>

      <section className="db-docs" ref={applySection} tabIndex={-1}>
        <header>
          <h3>Application</h3>
          {!application && !sorting && (
            <button
              type="button"
              className="db-link"
              aria-expanded={showApplication}
              onClick={() => setShowApplication(!showApplication)}
            >
              {showApplication ? "Hide submission form" : "Record a submission"}
            </button>
          )}
        </header>
        {directApplication && (
          <div className="db-tailor">
            <span>
              <strong>{directApplication.title}</strong>
              <small>{directApplication.note}</small>
            </span>
            <button
              type="button"
              className="db-button"
              disabled={startingApplication}
              onClick={async () => {
                setStartingApplication(true);
                try {
                  await run({ type: directApplication.type, id: job.id });
                } finally {
                  setStartingApplication(false);
                }
              }}
            >
              <Send size={15} /> {directApplication.label}
            </button>
          </div>
        )}
        {application && (
          <p className="db-stage-note">
            {applicationLabels[application.state]}
            {application.approvedCv &&
              ` · Approved ${languageName[application.approvedCv.language]} CV`}
            {application.originalCvId &&
              (data.documents.some(
                ({ id, cvInput }) =>
                  id === application.originalCvId && cvInput === "translation",
              )
                ? " · Translated CV"
                : " · Original CV")}
          </p>
        )}
        {!sorting && (application || showApplication) && (
          <ApplicationDetails
            data={data}
            run={run}
            item={application}
            job={original}
          />
        )}
        {application?.submittedAt &&
          ["submitted", "interview", "offer", "rejected"].includes(
            application.state,
          ) && (
            <Field label="Record an outcome">
              <Dropdown
                value={
                  application.state === "submitted"
                    ? ""
                    : (application.state as
                        "" | "interview" | "offer" | "rejected")
                }
                options={[
                  { value: "", label: "Choose an outcome" },
                  { value: "interview", label: "Interview" },
                  { value: "offer", label: "Offer" },
                  { value: "rejected", label: "Rejected" },
                ]}
                onChange={(outcome) => {
                  if (outcome)
                    void run({
                      type: "application-outcome",
                      id: job.id,
                      outcome,
                    });
                }}
              />
            </Field>
          )}
      </section>
    </article>
  );
}

function Drafts({ job }: { job: DashboardJob }) {
  const { data, run } = useDash();
  const writeLetter = data.settings.profile.coverLetter !== false;
  const [draftId, setDraftId] = useState<number>();
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState("");
  const [pending, setPending] = useState(false);
  const previewTrigger = useRef<HTMLButtonElement>(null);
  const revisions = data.drafts.filter((draft) => draft.jobId === job.id);
  const draft = revisions.find((item) => item.id === draftId) ?? revisions[0];
  const application = data.applications.find((item) => item.jobId === job.id);
  const task = data.queues.find(
    (item) => item.jobId === job.id && item.lane === "tailoring",
  );
  const tailoring = task && isActive(task);
  const canApply =
    !!draft?.approvedAt &&
    !tailoring &&
    !job.sorting &&
    job.verdict !== "filtered" &&
    (!application ||
      (!application.autoSubmit &&
        ["entry-point", "needs-input"].includes(application.state)));

  async function tailor() {
    setPending(true);
    try {
      if (await run({ type: "tailor", id: job.id, comments: note })) {
        setNote("");
        setDraftId(undefined);
        setPreview("");
      }
    } finally {
      setPending(false);
    }
  }

  const open = (draft: Draft, file: string) =>
    void run({ type: "open-file", group: "draft", id: draft.id, file });

  return (
    <>
      {!draft && (
        <div className="db-tailor">
          <span>
            <strong>
              {tailoring ? "Tailoring in progress" : "No documents yet"}
            </strong>
            <small>
              {writeLetter
                ? "Falcon tailors your CV and cover letter for this posting."
                : "Falcon tailors your CV for this posting."}
            </small>
          </span>
          <button
            type="button"
            className="db-primary"
            disabled={tailoring || pending}
            onClick={() => void tailor()}
          >
            {tailoring || pending ? (
              <RefreshCw size={15} className="db-spin" />
            ) : (
              <Sparkles size={15} />
            )}
            {tailoring || pending
              ? "Tailoring…"
              : writeLetter
                ? "Tailor CV and letter"
                : "Tailor CV"}
          </button>
        </div>
      )}
      {draft && (
        <>
          <Field label="Draft version">
            <Dropdown
              value={draft.id}
              options={revisions.map((item) => ({
                value: item.id,
                label: `${stamp(item.createdAt)} · ${languageName[item.language]} · ${item.approvedAt ? "Approved" : item.status === "ready" ? "Ready for review" : "Needs revision"}`,
              }))}
              onChange={(id) => {
                setDraftId(id);
                setPreview("");
              }}
            />
          </Field>
          {draft.notes && <p className="db-stage-note">{draft.notes}</p>}
          {data.settings.profile.updatedAt > draft.profileUpdatedAt && (
            <p className="db-flag">
              <AlertTriangle size={14} />
              Your base CV or tailoring settings changed after this draft.
            </p>
          )}
          <div className="db-sheets">
            {draft.files
              .filter((file) => file.endsWith(".pdf"))
              .map((file) => (
                <button
                  key={file}
                  type="button"
                  className={cx("db-sheet", draft.approvedAt && "is-approved")}
                  aria-pressed={preview === file}
                  onClick={(event) => {
                    previewTrigger.current = event.currentTarget;
                    setPreview(file);
                  }}
                >
                  <span className="db-paper db-document-icon">
                    <FileText size={30} strokeWidth={1.3} />
                  </span>
                  <span className="db-sheet-caption">
                    <strong>
                      {applicationPdfKind(file) === "cv"
                        ? "CV"
                        : applicationPdfKind(file) === "coverLetter"
                          ? "Cover letter"
                          : file}
                    </strong>
                    <small>
                      {languageName[draft.language]}
                      {applicationPdfKind(file) === "cv"
                        ? ` · ${draft.pages} ${draft.pages === 1 ? "page" : "pages"}`
                        : ""}
                    </small>
                  </span>
                </button>
              ))}
          </div>
          {preview && (
            <PdfPreview
              key={`${draft.id}:${preview}`}
              draft={draft}
              file={preview}
              open={() => open(draft, preview)}
              close={() => {
                setPreview("");
                requestAnimationFrame(() => previewTrigger.current?.focus());
              }}
            />
          )}
          <div className="db-review">
            <label className="db-field">
              <span>Changes for the next version</span>
              <textarea
                rows={2}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            <div className="db-actions">
              {!draft.approvedAt && draft.status === "ready" && (
                <button
                  type="button"
                  className="db-primary"
                  disabled={tailoring}
                  onClick={() =>
                    void run({ type: "approve-draft", id: draft.id })
                  }
                >
                  <Check size={15} /> Approve drafts
                </button>
              )}
              <button
                type="button"
                className="db-button"
                disabled={tailoring || pending}
                onClick={() => void tailor()}
              >
                <RefreshCw
                  size={15}
                  className={tailoring ? "db-spin" : undefined}
                />
                {tailoring || pending ? "Tailoring…" : "Re-tailor"}
              </button>
              <button
                type="button"
                className="db-button"
                onClick={() =>
                  open(draft, draft.editableCv ?? "editable-cv.html")
                }
              >
                Open editable source
              </button>
            </div>
          </div>
          {canApply && (
            <div className="db-tailor is-go">
              <span>
                <strong>Approved and ready</strong>
                <small>
                  Falcon uses this draft to fill and submit the employer form.
                </small>
              </span>
              <button
                type="button"
                className="db-primary"
                onClick={() =>
                  void run({
                    type: "apply",
                    id: job.id,
                    draftId: draft.id,
                    reviewed: true,
                  })
                }
              >
                <Send size={15} /> Apply and submit
              </button>
            </div>
          )}
        </>
      )}
      {task?.state === "failed" && (
        <div className="db-flag" role="status">
          <AlertTriangle size={14} />
          {task.message || "Tailoring failed."}
          <button
            type="button"
            className="db-link"
            onClick={() => void run({ type: "retry", id: task.id })}
          >
            Retry
          </button>
        </div>
      )}
    </>
  );
}
