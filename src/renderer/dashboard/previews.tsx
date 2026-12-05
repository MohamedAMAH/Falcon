/* Design previews of the YOU tabs with the settings regrouped:
   Profile is about you, Search is what you look for, Automation is how
   Falcon works for you. Sample data. They
   use the dashboard's real building blocks but keep every change on screen;
   nothing here is saved. */
import { useState, type ReactNode } from "react";
import {
  ArrowDown,
  ExternalLink,
  FileText,
  Upload,
  ArrowRight,
  ArrowUp,
  Briefcase,
  Check,
  Inbox,
  PenLine,
  Plus,
  Radio,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { Stepper, Switch } from "../setup/steps";
import { cx, useDash } from "./state";
import { Panel, SegPill } from "./ui";

function Moved({ from }: { from: string }) {
  return <span className="pv-moved">Moved from {from}</span>;
}

function PreviewHead({ title, note }: { title: string; note: string }) {
  return (
    <header className="db-head">
      <div>
        <h1>{title}</h1>
        <p>{note}</p>
      </div>
      <span className="pv-tag">Preview · sample data</span>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Profile                                                              */
/* ------------------------------------------------------------------ */

const cvSections = [
  {
    heading: "Experience",
    lines: [
      "Software Engineer · Borderless · 2025 – Present",
      "Built Go services and Kubernetes deployments for payment routing.",
      "Software Engineer Intern · Orange Business · 2023",
      "Automated network checks in Python, cutting manual reviews by half.",
    ],
  },
  {
    heading: "Education",
    lines: [
      "M.Sc. Computer Science · TU Dortmund · 2024 – 2026",
      "B.Sc. Computer Engineering · 2019 – 2023",
    ],
  },
  {
    heading: "Skills",
    lines: [
      "Go, Python, TypeScript, React, Node.js, SQL",
      "Kubernetes, Docker, AWS, CI/CD",
    ],
  },
  {
    heading: "Languages",
    lines: ["English · fluent", "German · B1", "Arabic · native"],
  },
];
const sampleAttachments = [
  ["Arbeitszeugnis Borderless.pdf", "Employment reference"],
  ["M.Sc. enrollment certificate.pdf", "Certificate"],
  ["B.Sc. transcript.pdf", "Transcript"],
];
const sampleAnswers = [
  ["Earliest start", "1 February 2027"],
  ["Salary expectation", "€52,000 a year · €17 an hour as Werkstudent"],
  ["Work permit", "Residence permit for studies, work allowed"],
  ["German", "B1 · B2 course in progress"],
  ["Notice period", "None"],
  ["Willing to relocate", "Within NRW"],
];

export function ProfilePreview() {
  const [language, setLanguage] = useState<"en" | "de">("en");
  return (
    <div className="db-page">
      <PreviewHead
        title="Profile"
        note="Everything about you: your CV, the files Falcon attaches, and the answers it gives in application forms."
      />
      <div className="pv-profile">
        <div className="db-col">
          <Panel title="Your CV" note="The base every tailored CV starts from">
            <div className="pv-file is-main">
              <FileText size={18} aria-hidden="true" />
              <span>
                <strong>MohamedHassanCV.pdf</strong>
                <small>
                  Imported 28 November 2026 · confirmed in both languages
                </small>
              </span>
              <span className="pv-chip is-good">
                <Check size={12} /> In use
              </span>
            </div>
            <div className="pv-actions">
              <button type="button" className="db-button db-button-small">
                <ExternalLink size={13} /> Open
              </button>
              <button type="button" className="db-button db-button-small">
                <Upload size={13} /> Replace
              </button>
            </div>
          </Panel>
          <Panel
            title="Attachments"
            note="Added when an employer asks for that kind of document"
            action={
              <button type="button" className="db-link">
                <Plus size={14} /> Add
              </button>
            }
          >
            <ul className="pv-files">
              {sampleAttachments.map(([name, kind]) => (
                <li key={name} className="pv-file">
                  <FileText size={16} aria-hidden="true" />
                  <span>
                    <strong>{name}</strong>
                    <small>{kind}</small>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel
            title="Application answers"
            note={<Moved from="Workflow" />}
            action={
              <button type="button" className="db-link">
                <PenLine size={14} /> Edit
              </button>
            }
          >
            <dl className="pv-facts">
              {sampleAnswers.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        </div>
        <Panel
          title="CV details"
          note="What Falcon tailors from. Hover a section to edit it."
          className="pv-cv-panel"
          action={
            <div className="db-seg db-seg-quiet">
              <SegPill />
              {(["en", "de"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={language === id}
                  onClick={() => setLanguage(id)}
                >
                  {id === "en" ? "English" : "German"}
                </button>
              ))}
            </div>
          }
        >
          <article className="pv-paper">
            <header>
              <h2>Mohamed Hassan</h2>
              <p>
                {language === "en" ? "Software Engineer" : "Softwareentwickler"}
              </p>
              <small>
                Dortmund, Germany · mohamed@example.com · github.com/mohamed
              </small>
            </header>
            {cvSections.map((section) => (
              <section key={section.heading} className="pv-cv-section">
                <div className="pv-cv-heading">
                  <h3>{section.heading}</h3>
                  <button type="button" className="pv-cv-edit">
                    <PenLine size={13} /> Edit
                  </button>
                </div>
                <ul>
                  {section.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </section>
            ))}
          </article>
        </Panel>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Search                                                               */
/* ------------------------------------------------------------------ */

type Mode = "On site" | "Hybrid" | "Remote";
const modes: Mode[] = ["On site", "Hybrid", "Remote"];
const startPlaces = [
  { name: "Dortmund", modes: modes, fresh: 12, strong: 4 },
  { name: "Ruhrgebiet", modes: modes, fresh: 21, strong: 5 },
  { name: "Rhein-Ruhr", modes: modes, fresh: 18, strong: 3 },
  { name: "Nordrhein-Westfalen", modes: modes, fresh: 34, strong: 6 },
  { name: "Deutschland", modes: ["Remote"] as Mode[], fresh: 9, strong: 2 },
];
const allFields = [
  ["Software engineering", 41],
  ["Data and analytics", 17],
  ["AI and perception", 9],
  ["Robotics and automation", 0],
  ["Infrastructure and security", 0],
  ["Hardware and electronics", 0],
] as const;
const allTypes = [
  "Full time",
  "Part time",
  "Werkstudent",
  "Internship",
  "Graduate program",
  "Thesis",
];

export function SearchPreview() {
  const { go } = useDash();
  const [places, setPlaces] = useState(startPlaces);
  const [fields, setFields] = useState<string[]>([
    "Software engineering",
    "Data and analytics",
    "AI and perception",
  ]);
  const [types, setTypes] = useState<string[]>([
    "Full time",
    "Part time",
    "Werkstudent",
    "Internship",
  ]);
  const [every, setEvery] = useState(60);
  const toggle = (list: string[], value: string) =>
    list.includes(value)
      ? list.filter((item) => item !== value)
      : [...list, value];
  const move = (index: number, by: number) =>
    setPlaces((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item);
      return next;
    });
  const most = Math.max(...places.map((place) => place.fresh));
  return (
    <div className="db-page pv-fill-page">
      <PreviewHead
        title="Search"
        note="What you are looking for: the kind of work, the job types, your places in order, and how often Falcon searches."
      />
      <div className="pv-search">
        <div className="pv-search-top">
          <Panel title="Fields" note="The kind of work Falcon looks for">
            <div className="pv-chips">
              {allFields.map(([field, found]) => (
                <button
                  key={field}
                  type="button"
                  className="pv-choice"
                  aria-pressed={fields.includes(field)}
                  onClick={() => setFields((list) => toggle(list, field))}
                >
                  {fields.includes(field) && <Check size={13} />}
                  {field}
                  {fields.includes(field) && <small>{found} this week</small>}
                </button>
              ))}
            </div>
          </Panel>
          <Panel title="Job types" note="Postings of other types are skipped">
            <div className="pv-chips">
              {allTypes.map((type) => (
                <button
                  key={type}
                  type="button"
                  className="pv-choice"
                  aria-pressed={types.includes(type)}
                  onClick={() => setTypes((list) => toggle(list, type))}
                >
                  {types.includes(type) && <Check size={13} />}
                  {type}
                </button>
              ))}
            </div>
          </Panel>
          <Panel
            title="Rhythm"
            note="How often Falcon searches on its own"
            action={
              <button
                type="button"
                className="db-link"
                onClick={() => go("sources")}
              >
                6 sources on <ArrowRight size={14} />
              </button>
            }
          >
            <div className="pv-row">
              <span>
                <strong>Search every</strong>
                <small>Next search in 23 min · the last one took 4 min</small>
              </span>
              <Stepper
                label="Search interval"
                value={every}
                onChange={setEvery}
                min={15}
                max={360}
                step={15}
                unit="min"
              />
            </div>
          </Panel>
        </div>
        <Panel
          title="Places, in your order"
          note="Jobs from your first choice come first"
          className="pv-places-panel"
          action={
            <button type="button" className="db-link">
              <Plus size={14} /> Add place
            </button>
          }
        >
          <ol className="pv-places db-scroll">
            {places.map((place, index) => (
              <li key={place.name}>
                <span className={cx("db-rank", `p${index + 1}`)}>
                  {index + 1}
                </span>
                <span className="pv-place-main">
                  <strong>{place.name}</strong>
                  <span className="pv-modes">
                    {modes.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={place.modes.includes(mode)}
                        onClick={() =>
                          setPlaces((list) =>
                            list.map((item) =>
                              item.name === place.name
                                ? {
                                    ...item,
                                    modes: item.modes.includes(mode)
                                      ? item.modes.filter((m) => m !== mode)
                                      : modes.filter(
                                          (m) =>
                                            item.modes.includes(m) ||
                                            m === mode,
                                        ),
                                  }
                                : item,
                            ),
                          )
                        }
                      >
                        {mode}
                      </button>
                    ))}
                  </span>
                </span>
                <span className="pv-place-stats">
                  <span className="db-bar">
                    <span style={{ width: `${(place.fresh / most) * 100}%` }} />
                  </span>
                  <small>
                    {place.fresh} new this week · {place.strong} strong
                  </small>
                </span>
                <span className="pv-reorder">
                  <button
                    type="button"
                    aria-label={`Move ${place.name} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${place.name} down`}
                    disabled={index === places.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={14} />
                  </button>
                </span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Automation                                                           */
/* ------------------------------------------------------------------ */

type Stage = {
  id: string;
  label: string;
  icon: ReactNode;
  detail: string;
  status: string;
  queued: number;
  limit?: number;
  maxLimit?: number;
  last: string;
};
const stagesSample: Stage[] = [
  {
    id: "search",
    label: "Search",
    icon: <Radio size={16} />,
    detail: "Collects postings from your sources",
    status: "Next run in 23 min",
    queued: 0,
    last: "Last run: 26 new postings",
  },
  {
    id: "sorting",
    label: "Sorting",
    icon: <Sparkles size={16} />,
    detail: "Rates each posting against your CV",
    status: "2 running",
    queued: 14,
    limit: 3,
    maxLimit: 8,
    last: "Last hour: 31 sorted",
  },
  {
    id: "tailoring",
    label: "Tailoring",
    icon: <PenLine size={16} />,
    detail: "Writes your CV and cover letter for a job",
    status: "1 running",
    queued: 2,
    limit: 1,
    maxLimit: 3,
    last: "Last draft: Lumen Robotics",
  },
  {
    id: "applying",
    label: "Applying",
    icon: <Send size={16} />,
    detail: "Fills and submits approved applications",
    status: "Waiting on you",
    queued: 1,
    limit: 1,
    maxLimit: 2,
    last: "Stopped at a CAPTCHA",
  },
  {
    id: "inbox",
    label: "Inbox",
    icon: <Inbox size={16} />,
    detail: "Matches replies to your applications",
    status: "Checks every hour",
    queued: 0,
    last: "Last check: 2 replies matched",
  },
];

export function AutomationPreview() {
  const [on, setOn] = useState<Record<string, boolean>>({
    search: true,
    sorting: true,
    tailoring: true,
    applying: false,
    inbox: true,
  });
  const [limits, setLimits] = useState<Record<string, number>>(
    Object.fromEntries(
      stagesSample
        .filter((stage) => stage.limit)
        .map((stage) => [stage.id, stage.limit!]),
    ),
  );
  const [startup, setStartup] = useState(true);
  const [autoSubmit, setAutoSubmit] = useState(false);
  const [originalCv, setOriginalCv] = useState(true);
  const [cvLanguage, setCvLanguage] = useState("posting");
  const [pages, setPages] = useState(1);
  const allOn = Object.values(on).every(Boolean);
  return (
    <div className="db-page">
      <PreviewHead
        title="Automation"
        note="How Falcon works for you: each background step, how it tailors your documents, and how it applies. Replaces Workflow."
      />
      <Panel
        title="Pipeline"
        note={allOn ? "Every step runs on its own" : "Some steps wait for you"}
        action={
          <button
            type="button"
            className="db-link"
            onClick={() =>
              setOn((all) =>
                Object.fromEntries(
                  Object.keys(all).map((key) => [key, !allOn]),
                ),
              )
            }
          >
            {allOn ? <X size={14} /> : <RefreshCw size={14} />}
            {allOn ? "Pause everything" : "Resume everything"}
          </button>
        }
      >
        <ol className="pv-pipeline">
          {stagesSample.map((stage, index) => (
            <li
              key={stage.id}
              className={cx("pv-stage", !on[stage.id] && "is-off")}
            >
              <div className="pv-stage-head">
                <span className="pv-stage-icon">{stage.icon}</span>
                <strong>{stage.label}</strong>
                <Switch
                  on={on[stage.id]}
                  label={stage.label}
                  onChange={(value) =>
                    setOn((all) => ({ ...all, [stage.id]: value }))
                  }
                />
              </div>
              <p>{stage.detail}</p>
              <span className="pv-stage-status">
                <i
                  className={cx("db-health-dot", on[stage.id] ? "is-ok" : "")}
                />
                {on[stage.id] ? stage.status : "Paused"}
              </span>
              <dl>
                <div>
                  <dt>Waiting</dt>
                  <dd>{stage.queued}</dd>
                </div>
                {stage.limit !== undefined && (
                  <div>
                    <dt>At once</dt>
                    <dd>
                      <Stepper
                        label={`${stage.label} at once`}
                        value={limits[stage.id]}
                        onChange={(value) =>
                          setLimits((all) => ({ ...all, [stage.id]: value }))
                        }
                        min={1}
                        max={stage.maxLimit ?? 4}
                        unit=""
                      />
                    </dd>
                  </div>
                )}
              </dl>
              <small>{stage.last}</small>
              {index < stagesSample.length - 1 && (
                <ArrowRight
                  className="pv-stage-arrow"
                  size={16}
                  aria-hidden="true"
                />
              )}
            </li>
          ))}
        </ol>
      </Panel>
      <div className="pv-automation-grid">
        <Panel title="Tailoring" note={<Moved from="Profile" />}>
          <div className="pv-row">
            <span>
              <strong>CV language</strong>
              <small>Which language each tailored CV is written in</small>
            </span>
            <div className="db-seg">
              <SegPill />
              {[
                ["posting", "Posting"],
                ["en", "English"],
                ["de", "German"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={cvLanguage === id}
                  onClick={() => setCvLanguage(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="pv-row">
            <span>
              <strong>Page limit</strong>
              <small>Falcon fits each CV within this</small>
            </span>
            <Stepper
              label="Page limit"
              value={pages}
              onChange={setPages}
              min={1}
              max={3}
              unit={pages === 1 ? "page" : "pages"}
            />
          </div>
        </Panel>
        <Panel title="Applying" note="What happens once you approve a draft">
          <ul className="sp-list">
            <li>
              <span>
                <strong>Submit on its own</strong>
                <small>
                  Off: Falcon fills the form and waits for you to press submit.
                </small>
              </span>
              <Switch
                on={autoSubmit}
                label="Submit on its own"
                onChange={setAutoSubmit}
              />
            </li>
            <li>
              <span>
                <strong>Offer your original CV</strong>
                <small>
                  Show “Apply with original CV” next to tailored drafts.
                </small>
              </span>
              <Switch
                on={originalCv}
                label="Offer your original CV"
                onChange={setOriginalCv}
              />
            </li>
          </ul>
        </Panel>
        <div className="db-col">
          <Panel title="Startup" note={<Moved from="Workflow" />}>
            <ul className="sp-list">
              <li>
                <span>
                  <strong>Start with Windows</strong>
                  <small>Falcon opens in the tray when you sign in.</small>
                </span>
                <Switch
                  on={startup}
                  label="Start with Windows"
                  onChange={setStartup}
                />
              </li>
            </ul>
          </Panel>
          <Panel title="This week" note="Work Falcon did for you">
            <dl className="pv-week">
              <div>
                <dt>
                  <Briefcase size={14} /> Postings sorted
                </dt>
                <dd>412</dd>
              </div>
              <div>
                <dt>
                  <PenLine size={14} /> Drafts written
                </dt>
                <dd>9</dd>
              </div>
              <div>
                <dt>
                  <Send size={14} /> Applications sent
                </dt>
                <dd>4</dd>
              </div>
              <div>
                <dt>
                  <Inbox size={14} /> Replies matched
                </dt>
                <dd>6</dd>
              </div>
            </dl>
          </Panel>
        </div>
      </div>
    </div>
  );
}
