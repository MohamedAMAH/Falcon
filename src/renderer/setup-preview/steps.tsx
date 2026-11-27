import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  FileUp,
  Info,
  KeyRound,
  Lock,
  LockOpen,
  Mail,
  Minus,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { Dropdown } from "../dropdown";
import { usePreview } from "./PreviewStates";

/* Design preview of setup steps 4 to 10. Values are illustrative and stay in
   component state; the Preview states panel stands in for what the desktop
   process would report. Nothing here is saved. */

export interface StepDef {
  short: string;
  title: string;
  note: string;
  optional?: boolean;
  Body: () => ReactNode;
}

const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");

function useLater() {
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  return (run: () => void, ms: number) => {
    timers.current.push(setTimeout(run, ms));
  };
}

/* Shared pieces */

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="sp-field">
      <span className="sp-field-label">{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

function Group({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="sp-field" role="group" aria-label={label}>
      <span className="sp-field-label">{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </div>
  );
}

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="sp-section" aria-label={title}>
      <header>
        <h2>{title}</h2>
        {note && <p>{note}</p>}
      </header>
      {children}
    </section>
  );
}

function Notice({
  tone = "info",
  title,
  children,
  action,
}: {
  tone?: "info" | "warn" | "error";
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const Icon = tone === "info" ? Info : AlertTriangle;
  return (
    <div
      className={`sp-notice is-${tone}`}
      role={tone === "error" ? "alert" : "status"}
    >
      <Icon size={17} aria-hidden="true" />
      <span>
        <strong>{title}</strong>
        {children && <small>{children}</small>}
      </span>
      {action}
    </div>
  );
}

function Segments<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="sp-seg" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          type="button"
          key={option}
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

function Switch({
  on,
  onChange,
  label,
  disabled,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="sp-switch"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      <span />
    </button>
  );
}

function Stepper({
  value,
  onChange,
  min,
  max,
  unit,
  step = 1,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  unit: string;
  step?: number;
  label: string;
}) {
  return (
    <div className="sp-stepper" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Less ${label.toLowerCase()}`}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - step))}
      >
        <Minus size={15} />
      </button>
      <output>
        <b>{value.toLocaleString("en-GB")}</b> {unit}
      </output>
      <button
        type="button"
        aria-label={`More ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}

/* A setting that is on or off, with its explanation beside the switch. */
function Toggle({
  title,
  note,
  on,
  onChange,
  fixed,
}: {
  title: string;
  note?: ReactNode;
  on: boolean;
  onChange?: (on: boolean) => void;
  fixed?: boolean;
}) {
  return (
    <li className={cx("sp-toggle-row", on && "is-on")}>
      <span>
        <strong>{title}</strong>
        {note && <small>{note}</small>}
      </span>
      {fixed ? (
        <span className="sp-fixed">Always on</span>
      ) : (
        <Switch on={on} onChange={(next) => onChange?.(next)} label={title} />
      )}
    </li>
  );
}

function Chips({
  values,
  onChange,
  placeholder,
  emptyPlaceholder,
  label,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  placeholder: string;
  emptyPlaceholder?: string;
  label: string;
}) {
  const [draft, setDraft] = useState("");
  return (
    <div
      className={cx("sp-chips", !values.length && "is-empty")}
      data-own-enter
    >
      {values.map((value) => (
        <span key={value} className="sp-chip">
          {value}
          <button
            type="button"
            aria-label={`Remove ${value}`}
            onClick={() => onChange(values.filter((item) => item !== value))}
          >
            <X size={13} />
          </button>
        </span>
      ))}
      <input
        value={draft}
        placeholder={
          values.length ? placeholder : (emptyPlaceholder ?? placeholder)
        }
        aria-label={label}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && draft.trim()) {
            event.preventDefault();
            if (!values.includes(draft.trim()))
              onChange([...values, draft.trim()]);
            setDraft("");
          }
        }}
      />
    </div>
  );
}

function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="sp-empty">
      <strong>{title}</strong>
      {children && <small>{children}</small>}
    </div>
  );
}

const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2", "Native"] as const;

/* 4 · Tailoring */
type Work = {
  title: string;
  context: string;
  locked: boolean;
  pinned: boolean;
};
const SAMPLE_WORK: Work[] = [
  {
    title: "Authorized Security Assessment",
    context: "Popular Coffee Chain · 08/2026 – 09/2026",
    locked: false,
    pinned: false,
  },
  {
    title: "AI Voice Powered Expense Tracker",
    context: "Personal project",
    locked: false,
    pinned: false,
  },
];

function Tailoring() {
  const { state } = usePreview();
  const [pages, setPages] = useState(1);
  const [fill, setFill] = useState(true);
  const [cvLanguage, setCvLanguage] = useState("english");
  const [letterLanguage, setLetterLanguage] = useState("posting");
  const [work, setWork] = useState<Work[]>(
    state.library === "filled" ? SAMPLE_WORK : [],
  );
  const [adding, setAdding] = useState(false);
  const [entry, setEntry] = useState({
    title: "",
    context: "",
    kind: "projects",
    bullets: "",
  });
  useEffect(() => {
    setWork(state.library === "filled" ? SAMPLE_WORK : []);
  }, [state.library]);
  const edit = (index: number, patch: Partial<Work>) =>
    setWork(
      work.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );

  return (
    <div className="sp-stack">
      <div className="sp-row">
        <span>
          <strong>CV length</strong>
          <small>Falcon cuts the least relevant content first.</small>
        </span>
        <Stepper
          value={pages}
          onChange={setPages}
          min={1}
          max={3}
          unit={pages === 1 ? "page" : "pages"}
          label="Pages"
        />
      </div>
      <ul className="sp-list sp-toggles-list">
        <Toggle
          title="Fill the last page to the bottom"
          note="When space is left, Falcon adds the next most relevant work from your CV."
          on={fill}
          onChange={setFill}
        />
      </ul>
      <div className="sp-pair">
        <Group label="CV language">
          <Dropdown
            appearance="setup"
            label="CV language"
            value={cvLanguage}
            options={[
              { value: "english", label: "Always English" },
              { value: "posting", label: "Match the posting" },
              { value: "german", label: "Always German" },
            ]}
            onChange={setCvLanguage}
          />
        </Group>
        <Group label="Cover letter language">
          <Dropdown
            appearance="setup"
            label="Cover letter language"
            value={letterLanguage}
            options={[
              { value: "posting", label: "Match the posting" },
              { value: "english", label: "Always English" },
              { value: "german", label: "Always German" },
            ]}
            onChange={setLetterLanguage}
          />
        </Group>
      </div>

      <Section
        title="Extra work Falcon may pick from"
        note="Projects and experience that are not on your CV. Falcon adds them only when they fit the job."
      >
        {work.length ? (
          <ul className="sp-list">
            {work.map((item, index) => (
              <li key={item.title}>
                <span>
                  <strong>{item.title}</strong>
                  <small>
                    {item.context}
                    {item.locked ? " · wording kept exactly" : ""}
                    {item.pinned ? " · on every CV" : ""}
                  </small>
                </span>
                <span className="sp-icon-toggles">
                  <button
                    type="button"
                    className={cx("sp-lock", item.locked && "is-on")}
                    aria-pressed={item.locked}
                    title="Lock wording"
                    aria-label={`Lock wording of ${item.title}`}
                    onClick={() => edit(index, { locked: !item.locked })}
                  >
                    {item.locked ? <Lock size={15} /> : <LockOpen size={15} />}
                  </button>
                  <button
                    type="button"
                    className={cx("sp-lock", item.pinned && "is-on")}
                    aria-pressed={item.pinned}
                    title="Always include"
                    aria-label={`Always include ${item.title}`}
                    onClick={() => edit(index, { pinned: !item.pinned })}
                  >
                    {item.pinned ? <Pin size={15} /> : <PinOff size={15} />}
                  </button>
                  <button
                    type="button"
                    className="sp-lock sp-remove"
                    aria-label={`Remove ${item.title}`}
                    onClick={() => setWork(work.filter((_, i) => i !== index))}
                  >
                    <Trash2 size={15} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          !adding && (
            <Empty title="No extra work yet">
              Add projects or jobs that are not on your CV. Falcon only uses
              them when they fit.
            </Empty>
          )
        )}
        {adding ? (
          <form
            className="sp-inline-form"
            data-own-enter
            onSubmit={(event) => {
              event.preventDefault();
              if (!entry.title.trim()) return;
              setWork([
                ...work,
                {
                  title: entry.title.trim(),
                  context: entry.context.trim() || "No date",
                  locked: false,
                  pinned: false,
                },
              ]);
              setEntry({
                title: "",
                context: "",
                kind: "projects",
                bullets: "",
              });
              setAdding(false);
            }}
          >
            <div className="sp-pair">
              <Field label="Title">
                <input
                  className="sp-input"
                  value={entry.title}
                  placeholder="Project or role"
                  onChange={(event) =>
                    setEntry({ ...entry, title: event.target.value })
                  }
                />
              </Field>
              <Group label="Type">
                <Dropdown
                  appearance="setup"
                  label="Type"
                  value={entry.kind}
                  options={[
                    { value: "projects", label: "Project" },
                    { value: "experience", label: "Experience" },
                    { value: "other", label: "Other" },
                  ]}
                  onChange={(kind) => setEntry({ ...entry, kind })}
                />
              </Group>
            </div>
            <Field label="Company, context or dates">
              <input
                className="sp-input"
                value={entry.context}
                placeholder="Personal project · 2025"
                onChange={(event) =>
                  setEntry({ ...entry, context: event.target.value })
                }
              />
            </Field>
            <Field label="Bullets" hint="One achievement per line.">
              <textarea
                className="sp-input sp-textarea"
                rows={3}
                value={entry.bullets}
                onChange={(event) =>
                  setEntry({ ...entry, bullets: event.target.value })
                }
              />
            </Field>
            <div className="sp-form-actions">
              <button
                type="button"
                className="sp-back"
                onClick={() => setAdding(false)}
              >
                Cancel
              </button>
              <button
                className="sp-primary sp-small"
                disabled={!entry.title.trim()}
              >
                Add to library
              </button>
            </div>
          </form>
        ) : (
          <div>
            <button
              type="button"
              className="sp-ghost sp-compact-action"
              onClick={() => setAdding(true)}
            >
              <Plus size={14} /> Add work
            </button>
          </div>
        )}
        <p className="sp-legend">
          <Lock size={13} /> keeps the wording exactly · <Pin size={13} /> puts
          it on every CV
        </p>
      </Section>
    </div>
  );
}

/* 5 · Rules */
const CONDITIONS = [
  { value: "asked", label: "I ask for it in a job's comments" },
  { value: "fluent", label: "The posting asks for fluent German" },
  { value: "written", label: "The posting is written in German" },
  { value: "student", label: "It is a student role" },
  { value: "fulltime", label: "It is a full time role" },
];
type Exception = { when: string; level: string };

const WRITING = [
  {
    id: "invent",
    title: "Never invent anything",
    note: "Experience, skills, numbers and dates come only from your CV and confirmed facts. Rewording and choosing is fine.",
    fixed: true,
  },
  {
    id: "hyphens",
    title: "No hyphens or dashes in sentences",
    note: "Writes “AI powered” and “on call”. Date ranges keep their dash, like “2025 – Present”, and links stay as they are.",
  },
  {
    id: "security",
    title: "Present security work as authorized",
    note: "Always an authorized assessment with impact, disclosure and verified fixes.",
  },
  {
    id: "ta",
    title: "Leave out teaching assistant work",
  },
];
const LETTER = [
  {
    id: "short",
    title: "Keep it to one page",
    note: "Four or five paragraphs.",
  },
  {
    id: "stack",
    title: "Don’t repeat the company’s technology list",
    note: "Say what you built and how it fits instead.",
  },
  {
    id: "greeting",
    title: "Greet the team when no contact is named",
    note: "“Dear Hiring Team” or “Sehr geehrte Damen und Herren”.",
  },
  {
    id: "start",
    title: "Say you can start immediately",
  },
];

function Rules() {
  const { state, set } = usePreview();
  const later = useLater();
  const [title, setTitle] = useState("Software Engineer");
  const [languages, setLanguages] = useState([
    { name: "Arabic", level: "Native", detail: "" },
    { name: "English", level: "C1", detail: "IELTS C1" },
    { name: "German", level: "B2", detail: "" },
  ]);
  const [exceptions, setExceptions] = useState<Record<string, Exception[]>>({
    German: [{ when: "asked", level: "C2" }],
  });
  const [degree, setDegree] = useState("msc");
  const [studentDates, setStudentDates] = useState("2025 – Present");
  const [otherDates, setOtherDates] = useState("2024 – 2026");
  const [hideStudent, setHideStudent] = useState(true);
  const [switches, setSwitches] = useState<Record<string, boolean>>(
    Object.fromEntries([...WRITING, ...LETTER].map((rule) => [rule.id, true])),
  );
  const [reference, setReference] = useState("borderless");
  const [own, setOwn] = useState([
    {
      text: "Never mention the bachelor's next to the AUTOSAR project.",
      on: true,
    },
    { text: "Show the M.Sc. thesis as almost finished.", on: true },
  ]);
  const [draft, setDraft] = useState("");
  const [folder, setFolder] = useState("{Company} {Position}");
  const [cvFile, setCvFile] = useState("{FirstName}{LastName}CV");
  const [letterFile, setLetterFile] = useState(
    "{FirstName}{LastName}CoverLetter",
  );
  const fill = (pattern: string) =>
    pattern
      .replaceAll("{Company}", "E.ON Grid Solutions")
      .replaceAll("{Position}", "Software Developer Java")
      .replaceAll("{FirstName}", "Mohamed")
      .replaceAll("{LastName}", "Hassan");

  useEffect(() => {
    if (state.rulesImport !== "reading") return;
    later(() => set({ rulesImport: "done" }), 1800);
  }, [state.rulesImport]); // eslint-disable-line react-hooks/exhaustive-deps

  const ownRules = state.ownRules === "some" ? own : [];

  return (
    <div className="sp-stack">
      <Section
        title="On every CV"
        note="Fixed details Falcon never changes from job to job."
      >
        <Field
          label="Title under your name"
          hint="Printed exactly like this on every CV and cover letter."
        >
          <input
            className="sp-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        {!title.trim() && (
          <Notice tone="warn" title="Add the title printed under your name" />
        )}

        <Group
          label="Language levels"
          hint="The level shown on your CV. Add an exception when a job needs a different level."
        >
          <ul className="sp-list">
            {languages.map((language, index) => (
              <li key={language.name} className="sp-language">
                <div className="sp-language-main">
                  <span>
                    <strong>{language.name}</strong>
                    {language.detail && <small>{language.detail}</small>}
                  </span>
                  <span className="sp-language-actions">
                    <span className="sp-level">
                      <Dropdown
                        appearance="setup"
                        label={`${language.name} level`}
                        value={language.level}
                        options={[...LEVELS]}
                        onChange={(level) =>
                          setLanguages(
                            languages.map((item, i) =>
                              i === index ? { ...item, level } : item,
                            ),
                          )
                        }
                      />
                    </span>
                    {language.level !== "Native" && (
                      <button
                        type="button"
                        className="sp-ghost sp-compact-action"
                        onClick={() =>
                          setExceptions({
                            ...exceptions,
                            [language.name]: [
                              ...(exceptions[language.name] ?? []),
                              { when: "fluent", level: "C1" },
                            ],
                          })
                        }
                      >
                        <Plus size={13} /> Exception
                      </button>
                    )}
                  </span>
                </div>
                {(exceptions[language.name] ?? []).map((rule, position) => {
                  const update = (patch: Partial<Exception>) =>
                    setExceptions({
                      ...exceptions,
                      [language.name]: exceptions[language.name].map(
                        (item, i) =>
                          i === position ? { ...item, ...patch } : item,
                      ),
                    });
                  return (
                    <div className="sp-exception" key={position}>
                      <span className="sp-exception-word">When</span>
                      <span className="sp-exception-when">
                        <Dropdown
                          appearance="setup"
                          label="Condition"
                          value={rule.when}
                          options={CONDITIONS}
                          onChange={(when) => update({ when })}
                        />
                      </span>
                      <span className="sp-exception-word">show</span>
                      <span className="sp-level">
                        <Dropdown
                          appearance="setup"
                          label="Level"
                          value={rule.level}
                          options={LEVELS.filter((level) => level !== "Native")}
                          onChange={(level) => update({ level })}
                        />
                      </span>
                      <button
                        type="button"
                        className="sp-icon"
                        aria-label="Remove this exception"
                        onClick={() =>
                          setExceptions({
                            ...exceptions,
                            [language.name]: exceptions[language.name].filter(
                              (_, i) => i !== position,
                            ),
                          })
                        }
                      >
                        <X size={15} />
                      </button>
                    </div>
                  );
                })}
              </li>
            ))}
          </ul>
        </Group>

        <Group
          label="Degree dates by role"
          hint="Student roles need you enrolled. Other roles can show the planned end date."
        >
          <div className="sp-degree">
            <Dropdown
              appearance="setup"
              label="Degree"
              value={degree}
              options={[
                {
                  value: "msc",
                  label: "Master of Science in Data Science",
                },
                {
                  value: "bsc",
                  label: "Computer Engineer Dual Bachelor Degrees",
                },
              ]}
              onChange={setDegree}
            />
            <div className="sp-pair">
              <Field
                label="Student roles"
                hint="Werkstudent, internship, thesis"
              >
                <input
                  className="sp-input"
                  value={studentDates}
                  onChange={(event) => setStudentDates(event.target.value)}
                />
              </Field>
              <Field label="All other roles" hint="Full time and part time">
                <input
                  className="sp-input"
                  value={otherDates}
                  onChange={(event) => setOtherDates(event.target.value)}
                />
              </Field>
            </div>
            <ul className="sp-list sp-toggles-list">
              <Toggle
                title="Hide student wording for other roles"
                note="No “enrolled” or “currently studying” in the profile or letter."
                on={hideStudent}
                onChange={setHideStudent}
              />
            </ul>
          </div>
        </Group>
      </Section>

      <Section title="Writing" note="How Falcon words your CV and letters.">
        <ul className="sp-list sp-toggles-list">
          {WRITING.map((rule) => (
            <Toggle
              key={rule.id}
              title={rule.title}
              note={rule.note}
              fixed={rule.fixed}
              on={switches[rule.id]}
              onChange={(on) => setSwitches({ ...switches, [rule.id]: on })}
            />
          ))}
        </ul>
        <p className="sp-legend">
          <Lock size={13} /> To keep one entry word for word, lock it in your CV
          details.
        </p>
      </Section>

      <Section title="Cover letters">
        <ul className="sp-list sp-toggles-list">
          {LETTER.map((rule) => (
            <Toggle
              key={rule.id}
              title={rule.title}
              note={rule.note}
              on={switches[rule.id]}
              onChange={(on) => setSwitches({ ...switches, [rule.id]: on })}
            />
          ))}
        </ul>
        <Group
          label="Reference to mention and attach"
          hint="Falcon names it in every letter and adds the PDF to the application."
        >
          <Dropdown
            appearance="setup"
            label="Reference letter"
            value={reference}
            options={[
              { value: "borderless", label: "Arbeitszeugnis Borderless.pdf" },
              { value: "none", label: "No reference" },
            ]}
            onChange={setReference}
          />
        </Group>
      </Section>

      <Section
        title="Your own rules"
        note="Rules from the conversation, imports or typed here. Falcon follows the ones switched on."
      >
        {state.rulesImport === "reading" && (
          <div className="sp-busy" role="status">
            <RefreshCw size={15} className="sp-spin" aria-hidden="true" />
            Reading rules from instructions.md…
          </div>
        )}
        {state.rulesImport === "done" && (
          <Notice title="3 rules imported from instructions.md">
            They are switched off until you check them.
          </Notice>
        )}
        {state.rulesImport === "failed" && (
          <Notice tone="error" title="Falcon couldn’t read that file">
            Choose a text or Markdown file with one rule per line.
          </Notice>
        )}
        {ownRules.length || state.rulesImport === "done" ? (
          <ul className="sp-list sp-toggles-list">
            {ownRules.map((rule, index) => (
              <li
                key={rule.text}
                className={cx("sp-toggle-row", rule.on && "is-on")}
              >
                <span>
                  <strong>{rule.text}</strong>
                </span>
                <span className="sp-icon-toggles">
                  <Switch
                    on={rule.on}
                    label={rule.text}
                    onChange={(on) =>
                      setOwn(
                        own.map((item, i) =>
                          i === index ? { ...item, on } : item,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="sp-icon"
                    aria-label="Remove this rule"
                    onClick={() => setOwn(own.filter((_, i) => i !== index))}
                  >
                    <Trash2 size={15} />
                  </button>
                </span>
              </li>
            ))}
            {state.rulesImport === "done" &&
              [
                "Use British spelling in English letters.",
                "Mention Dortmund when the job is in NRW.",
                "Keep the profile under five lines.",
              ].map((text) => (
                <li key={text} className="sp-toggle-row">
                  <span>
                    <strong>{text}</strong>
                    <small>Imported</small>
                  </span>
                  <Switch on={false} label={text} onChange={() => {}} />
                </li>
              ))}
          </ul>
        ) : (
          <Empty title="No rules of your own yet">
            Type one below, import a file, or let the conversation in the next
            step suggest some.
          </Empty>
        )}
        <form
          className="sp-compose"
          data-own-enter
          onSubmit={(event) => {
            event.preventDefault();
            if (!draft.trim()) return;
            setOwn([...own, { text: draft.trim(), on: true }]);
            if (state.ownRules !== "some") set({ ownRules: "some" });
            setDraft("");
          }}
        >
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Write a rule, such as “Never mention my GPA”"
            aria-label="Write a rule"
          />
          <button
            className="sp-icon sp-send"
            aria-label="Add rule"
            disabled={!draft.trim()}
          >
            <Plus size={16} />
          </button>
        </form>
        <div>
          <button
            type="button"
            className="sp-ghost sp-compact-action"
            disabled={state.rulesImport === "reading"}
            onClick={() => set({ rulesImport: "reading" })}
          >
            <FileUp size={14} /> Import rules from a file
          </button>
        </div>
      </Section>

      <Section
        title="Files"
        note="Where Falcon saves each application and what it names the PDFs."
      >
        <div className="sp-pair">
          <Field label="Folder for each job">
            <input
              className="sp-input"
              value={folder}
              onChange={(event) => setFolder(event.target.value)}
            />
          </Field>
          <Field label="CV file name">
            <input
              className="sp-input"
              value={cvFile}
              onChange={(event) => setCvFile(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Cover letter file name">
          <input
            className="sp-input"
            value={letterFile}
            onChange={(event) => setLetterFile(event.target.value)}
          />
        </Field>
        <div className="sp-path" aria-label="Example">
          <small>Example</small>
          <code>
            Applications\{fill(folder)}\{fill(cvFile)}.pdf
          </code>
          <code>
            Applications\{fill(folder)}\{fill(letterFile)}.pdf
          </code>
        </div>
      </Section>
    </div>
  );
}

/* 6 · Conversation */
function Conversation() {
  const { state, set } = usePreview();
  const later = useLater();
  const opening = {
    from: "falcon",
    text: "Hi! A few questions about things your CV doesn’t say. Which German level should your applications state?",
  };
  const history = [
    opening,
    { from: "you", text: "B2 by default. C2 only when I ask for it." },
    {
      from: "falcon",
      text: "Got it, I suggested that as a rule below. Did you work directly with your freelance clients?",
    },
  ];
  const [messages, setMessages] = useState(
    state.chat === "new" ? [opening] : history,
  );
  useEffect(() => {
    setMessages(state.chat === "new" ? [opening] : history);
  }, [state.chat === "new"]); // eslint-disable-line react-hooks/exhaustive-deps
  const [proposals, setProposals] = useState([
    "German level is B2 unless I ask for C2.",
    "The title under my name is always Software Engineer.",
  ]);
  const [facts, setFacts] = useState([
    "I worked directly with my freelance clients and supported them after launch.",
    "The eJad internship continued my BLE graduation project into the Volvo prototype.",
  ]);
  const [examples, setExamples] = useState([
    "When asked for a hard bug: tracing a BLE timing issue between ECUs and the app.",
  ]);
  const [draft, setDraft] = useState("");
  const busy = state.chat === "thinking" || state.chat === "limit";
  const send = (text: string) => {
    if (!text.trim() || busy) return;
    setMessages([...messages, { from: "you", text: text.trim() }]);
    setDraft("");
    set({ chat: "thinking" });
    later(() => {
      setMessages((current) => [
        ...current,
        {
          from: "falcon",
          text: "Thanks. I noted that as a fact you can check below.",
        },
      ]);
      set({ chat: "idle" });
    }, 1600);
  };
  const isNew = state.chat === "new" && messages.length === 1;

  return (
    <div className="sp-stack">
      <ol className="sp-chat">
        {messages.map((message, index) => (
          <li
            key={index}
            className={message.from === "you" ? "from-you" : "from-falcon"}
          >
            {message.text}
          </li>
        ))}
        {state.chat === "thinking" && (
          <li className="from-falcon sp-typing" aria-label="Falcon is writing">
            <i />
            <i />
            <i />
          </li>
        )}
      </ol>
      {isNew && (
        <div className="sp-suggestions" aria-label="Suggested answers">
          {["B2, and C2 only when I ask", "Use my CV as it is"].map((text) => (
            <button
              type="button"
              key={text}
              className="sp-ghost sp-compact-action"
              onClick={() => send(text)}
            >
              {text}
            </button>
          ))}
        </div>
      )}
      {state.chat === "limit" && (
        <Notice tone="warn" title="Your plan reached its usage limit">
          Falcon can continue at 14:20. Skip this step and come back to it from
          Documents and profile.
        </Notice>
      )}
      <form
        className="sp-compose"
        data-own-enter
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={busy ? "Falcon is busy" : "Answer Falcon"}
          aria-label="Message"
          disabled={state.chat === "limit"}
        />
        <button
          className="sp-icon sp-send"
          aria-label="Send"
          disabled={!draft.trim() || busy}
        >
          <Send size={16} />
        </button>
      </form>

      {!isNew && (
        <>
          <Section
            title="Suggested rules"
            note="Approved rules move to Your rules."
          >
            {proposals.length ? (
              <ul className="sp-list">
                {proposals.map((rule) => (
                  <li key={rule}>
                    <span>
                      <strong>{rule}</strong>
                    </span>
                    <span className="sp-icon-toggles">
                      <button
                        type="button"
                        className="sp-chip-toggle"
                        onClick={() =>
                          setProposals(
                            proposals.filter((item) => item !== rule),
                          )
                        }
                      >
                        <Check size={14} strokeWidth={3} /> Approve
                      </button>
                      <button
                        type="button"
                        className="sp-icon"
                        aria-label="Dismiss"
                        onClick={() =>
                          setProposals(
                            proposals.filter((item) => item !== rule),
                          )
                        }
                      >
                        <X size={15} />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="All suggestions handled" />
            )}
          </Section>
          <Section
            title="Facts Falcon may use"
            note="True things your CV doesn’t say. Falcon uses them in CVs and letters."
          >
            <ul className="sp-list">
              {facts.map((fact) => (
                <li key={fact}>
                  <span>
                    <strong>{fact}</strong>
                  </span>
                  <button
                    type="button"
                    className="sp-icon"
                    aria-label="Remove this fact"
                    onClick={() =>
                      setFacts(facts.filter((item) => item !== fact))
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>
          </Section>
          <Section
            title="Examples for application questions"
            note="Used when a form asks for a personal example, if you allow it in the next step."
          >
            <ul className="sp-list">
              {examples.map((example) => (
                <li key={example}>
                  <span>
                    <strong>{example}</strong>
                  </span>
                  <button
                    type="button"
                    className="sp-icon"
                    aria-label="Remove this example"
                    onClick={() =>
                      setExamples(examples.filter((item) => item !== example))
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}
    </div>
  );
}

/* 7 · Application answers */
function Answers() {
  const [start, setStart] = useState<"Immediately" | "Weeks after an offer">(
    "Immediately",
  );
  const [weeks, setWeeks] = useState(4);
  const [hours, setHours] = useState(20);
  const [salary, setSalary] = useState(55000);
  const [hourly, setHourly] = useState(16);
  const [examples, setExamples] = useState<
    "Ask me each time" | "Use my examples"
  >("Ask me each time");
  const [extra, setExtra] = useState([
    { question: "Willing to relocate", answer: "Yes, within Germany" },
    { question: "Notice period", answer: "None" },
  ]);
  return (
    <div className="sp-stack">
      <div className="sp-row">
        <span>
          <strong>Start date</strong>
          <small>
            {start === "Immediately"
              ? "Available right away"
              : `${weeks} weeks after an offer`}
          </small>
        </span>
        <Segments
          label="Start date"
          value={start}
          options={["Immediately", "Weeks after an offer"] as const}
          onChange={setStart}
        />
      </div>
      {start !== "Immediately" && (
        <div className="sp-row sp-row-sub">
          <span>
            <strong>Weeks until you can start</strong>
          </span>
          <Stepper
            value={weeks}
            onChange={setWeeks}
            min={1}
            max={26}
            unit="weeks"
            label="Weeks"
          />
        </div>
      )}
      <div className="sp-row">
        <span>
          <strong>Weekly hours</strong>
          <small>For student and part time roles</small>
        </span>
        <Stepper
          value={hours}
          onChange={setHours}
          min={5}
          max={40}
          unit="hours"
          label="Hours"
        />
      </div>
      <div className="sp-row">
        <span>
          <strong>Yearly salary</strong>
          <small>Used for full time roles</small>
        </span>
        <Stepper
          value={salary}
          onChange={setSalary}
          min={30000}
          max={120000}
          step={1000}
          unit="€"
          label="Salary"
        />
      </div>
      <div className="sp-row">
        <span>
          <strong>Hourly rate</strong>
          <small>Used for Werkstudent roles</small>
        </span>
        <Stepper
          value={hourly}
          onChange={setHourly}
          min={12}
          max={40}
          unit="€ per hour"
          label="Rate"
        />
      </div>
      <div className="sp-pair">
        <Field label="Enrollment" hint="For student roles that ask.">
          <input
            className="sp-input"
            defaultValue="Enrolled, M.Sc. Data Science, TU Dortmund"
          />
        </Field>
        <Field
          label="Work authorization"
          hint="For forms that ask about your permit."
        >
          <input
            className="sp-input"
            defaultValue="Residence permit, work allowed in Germany"
          />
        </Field>
      </div>
      <div className="sp-row">
        <span>
          <strong>Questions that ask for a personal example</strong>
          <small>
            {examples === "Ask me each time"
              ? "Falcon stops and asks you."
              : "Falcon uses your saved examples when one fits."}
          </small>
        </span>
        <Segments
          label="Personal examples"
          value={examples}
          options={["Ask me each time", "Use my examples"] as const}
          onChange={setExamples}
        />
      </div>
      <Section
        title="More answers"
        note="Anything else forms often ask. Falcon matches them by meaning."
      >
        <ul className="sp-list">
          {extra.map((item, index) => (
            <li key={index} className="sp-qa">
              <input
                className="sp-input"
                aria-label="Question"
                value={item.question}
                onChange={(event) =>
                  setExtra(
                    extra.map((row, i) =>
                      i === index
                        ? { ...row, question: event.target.value }
                        : row,
                    ),
                  )
                }
              />
              <input
                className="sp-input"
                aria-label="Answer"
                value={item.answer}
                onChange={(event) =>
                  setExtra(
                    extra.map((row, i) =>
                      i === index
                        ? { ...row, answer: event.target.value }
                        : row,
                    ),
                  )
                }
              />
              <button
                type="button"
                className="sp-icon"
                aria-label="Remove this answer"
                onClick={() => setExtra(extra.filter((_, i) => i !== index))}
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
        <div>
          <button
            type="button"
            className="sp-ghost sp-compact-action"
            onClick={() => setExtra([...extra, { question: "", answer: "" }])}
          >
            <Plus size={14} /> Add an answer
          </button>
        </div>
      </Section>
    </div>
  );
}

/* 8 · Search */
const KINDS = [
  "Vollzeit",
  "Werkstudent",
  "Praktikum",
  "Abschlussarbeit",
  "Teilzeit",
] as const;
const MODES = ["On site", "Hybrid", "Remote"] as const;
const PLACES = [
  "Dortmund",
  "Bochum",
  "Essen",
  "Düsseldorf",
  "Köln",
  "Münster",
  "Ruhrgebiet",
  "Nordrhein-Westfalen",
  "Deutschland",
];
const EXCLUDED = [
  "Project or product management",
  "Consulting",
  "SAP functional roles",
  "PLC programming",
  "Chip design and verification",
  "PhD positions",
  "Research jobs outside TU Dortmund",
  "Apprenticeships and dual studies",
  "Work rights outside the EU",
];

function Search() {
  const { state, set } = usePreview();
  const [kinds, setKinds] = useState<string[]>(["Vollzeit", "Werkstudent"]);
  const [onlyKinds, setOnlyKinds] = useState(true);
  const [places, setPlaces] = useState([
    {
      name: "Dortmund",
      modes: ["On site", "Hybrid", "Remote"],
      required: false,
    },
    { name: "Deutschland", modes: ["Remote"], required: false },
  ]);
  const [newPlace, setNewPlace] = useState("Essen");
  const [minHours, setMinHours] = useState(15);
  const [maxHours, setMaxHours] = useState(40);
  const [onlyHours, setOnlyHours] = useState(false);
  const [dealbreakers, setDealbreakers] = useState([
    "Shift work",
    "Driving licence required",
  ]);
  const [german, setGerman] = useState("c1");
  const [senior, setSenior] = useState(true);
  const [years, setYears] = useState(2);
  const [excluded, setExcluded] = useState(EXCLUDED);
  const [searchEvery, setSearchEvery] = useState("60");
  const available = PLACES.filter(
    (place) => !places.some((item) => item.name === place),
  );

  return (
    <div className="sp-stack">
      <Group label="Occupations" hint="Falcon searches for each one.">
        <Chips
          label="Add an occupation"
          values={state.occupations}
          onChange={(occupations) => set({ occupations })}
          placeholder="Add another"
          emptyPlaceholder="Type an occupation and press Enter"
        />
      </Group>

      <Group label="Opportunity types">
        <div className="sp-toggles">
          {KINDS.map((kind) => (
            <button
              type="button"
              key={kind}
              aria-pressed={kinds.includes(kind)}
              onClick={() =>
                setKinds(
                  kinds.includes(kind)
                    ? kinds.filter((item) => item !== kind)
                    : [...kinds, kind],
                )
              }
            >
              {kind}
            </button>
          ))}
        </div>
      </Group>
      <ul className="sp-list sp-toggles-list">
        <Toggle
          title="Only these types"
          note="Off keeps other types as possible matches."
          on={onlyKinds}
          onChange={setOnlyKinds}
        />
      </ul>

      <Section title="Places" note="Pick how you can work in each place.">
        {places.length ? (
          <ul className="sp-list">
            {places.map((place, index) => (
              <li key={place.name} className="sp-place">
                <span>
                  <strong>{place.name}</strong>
                  <small>{place.required ? "Required" : "Preferred"}</small>
                </span>
                <span className="sp-place-actions">
                  <span className="sp-toggles sp-toggles-small">
                    {MODES.map((mode) => (
                      <button
                        type="button"
                        key={mode}
                        aria-pressed={place.modes.includes(mode)}
                        onClick={() =>
                          setPlaces(
                            places.map((item, i) =>
                              i === index
                                ? {
                                    ...item,
                                    modes: item.modes.includes(mode)
                                      ? item.modes.filter((m) => m !== mode)
                                      : [...item.modes, mode],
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
                  <span className="sp-switch-label">Required</span>
                  <Switch
                    on={place.required}
                    label={`Require ${place.name}`}
                    onChange={(required) =>
                      setPlaces(
                        places.map((item, i) =>
                          i === index ? { ...item, required } : item,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="sp-icon"
                    aria-label={`Remove ${place.name}`}
                    onClick={() =>
                      setPlaces(places.filter((_, i) => i !== index))
                    }
                  >
                    <X size={15} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="No places yet">Falcon searches all of Germany.</Empty>
        )}
        {available.length > 0 && (
          <div className="sp-add-row">
            <Dropdown
              appearance="setup"
              label="Place"
              value={available.includes(newPlace) ? newPlace : available[0]}
              options={available}
              onChange={setNewPlace}
            />
            <button
              type="button"
              className="sp-ghost sp-compact-action"
              onClick={() => {
                const name = available.includes(newPlace)
                  ? newPlace
                  : available[0];
                setPlaces([
                  ...places,
                  {
                    name,
                    modes: ["On site", "Hybrid", "Remote"],
                    required: false,
                  },
                ]);
              }}
            >
              <Plus size={14} /> Add place
            </button>
          </div>
        )}
        <p className="sp-legend">
          Required places filter out postings elsewhere. Preferred places only
          rank higher.
        </p>
      </Section>

      <Section title="Weekly hours">
        <div className="sp-row">
          <span>
            <strong>Between</strong>
          </span>
          <span className="sp-range">
            <Stepper
              value={minHours}
              onChange={(value) => setMinHours(Math.min(value, maxHours))}
              min={5}
              max={40}
              unit="hours"
              label="Minimum hours"
            />
            <span>and</span>
            <Stepper
              value={maxHours}
              onChange={(value) => setMaxHours(Math.max(value, minHours))}
              min={5}
              max={40}
              unit="hours"
              label="Maximum hours"
            />
          </span>
        </div>
        <ul className="sp-list sp-toggles-list">
          <Toggle
            title="Only within this range"
            note="Off keeps postings outside the range as possible matches."
            on={onlyHours}
            onChange={setOnlyHours}
          />
        </ul>
      </Section>

      <Group
        label="Dealbreakers"
        hint="Falcon filters out postings that ask for any of these."
      >
        <Chips
          label="Add a dealbreaker"
          values={dealbreakers}
          onChange={setDealbreakers}
          placeholder="Add another"
          emptyPlaceholder="Such as shift work"
        />
      </Group>

      <Section
        title="How Falcon sorts"
        note="Postings that match these go to their own list instead of your matches."
      >
        <div className="sp-row">
          <span>
            <strong>Strong German required</strong>
            <small>
              Softer wording like “gute Deutschkenntnisse” or B2 stays a match.
            </small>
          </span>
          <span className="sp-level sp-level-wide">
            <Dropdown
              appearance="setup"
              label="German filter"
              value={german}
              options={[
                { value: "c1", label: "C1 or higher" },
                { value: "c2", label: "C2 only" },
                { value: "never", label: "Never filter" },
              ]}
              onChange={setGerman}
            />
          </span>
        </div>
        <div className="sp-row">
          <span>
            <strong>Too senior</strong>
            <small>Also Senior, Lead, Principal and Architect titles.</small>
          </span>
          <span className="sp-range">
            <span>More than</span>
            <Stepper
              value={years}
              onChange={setYears}
              min={1}
              max={10}
              unit={years === 1 ? "year" : "years"}
              label="Years"
            />
            <Switch
              on={senior}
              onChange={setSenior}
              label="Filter senior roles"
            />
          </span>
        </div>
        <Group label="Never show">
          <Chips
            label="Add an exclusion"
            values={excluded}
            onChange={setExcluded}
            placeholder="Add another"
          />
        </Group>
      </Section>

      <div className="sp-row">
        <span>
          <strong>Search again every</strong>
          <small>Falcon keeps searching while it runs in the tray.</small>
        </span>
        <span className="sp-level sp-level-wide">
          <Dropdown
            appearance="setup"
            label="Search interval"
            value={searchEvery}
            options={[
              { value: "30", label: "30 minutes" },
              { value: "60", label: "Hour" },
              { value: "120", label: "2 hours" },
              { value: "240", label: "4 hours" },
            ]}
            onChange={setSearchEvery}
          />
        </span>
      </div>
    </div>
  );
}

/* 9 · Sources */
function Sources() {
  const { state, set } = usePreview();
  const [token, setToken] = useState("");
  const update = (
    index: number,
    patch: Partial<(typeof state.sources)[number]>,
  ) =>
    set({
      sources: state.sources.map((source, i) =>
        i === index ? { ...source, ...patch } : source,
      ),
    });
  const paidOn = state.sources.some((source) => source.paid && source.on);
  const row = (index: number) => {
    const source = state.sources[index];
    return (
      <li key={source.name} className={cx(source.on && "is-on")}>
        <span>
          <strong>{source.name}</strong>
          <small>{source.note}</small>
        </span>
        <Switch
          on={source.on}
          onChange={(on) => update(index, { on })}
          label={source.name}
        />
        {source.on && source.paid && state.apifyToken && (
          <div className="sp-budget">
            <small>Results per run</small>
            <Stepper
              value={source.budget}
              onChange={(budget) => update(index, { budget })}
              min={10}
              max={500}
              step={10}
              unit="results"
              label="Results"
            />
          </div>
        )}
      </li>
    );
  };
  const free = state.sources.flatMap((source, index) =>
    source.paid ? [] : [index],
  );
  const paid = state.sources.flatMap((source, index) =>
    source.paid ? [index] : [],
  );
  return (
    <div className="sp-stack">
      <Section title="Free">
        <ul className="sp-list sp-sources">{free.map(row)}</ul>
      </Section>
      <Section
        title="Paid through Apify"
        note="Each run costs a little per result. Falcon makes no paid calls until a token and a budget are set."
      >
        <ul className="sp-list sp-sources">{paid.map(row)}</ul>
        {paidOn && !state.apifyToken && (
          <form
            className="sp-token-row"
            data-own-enter
            onSubmit={(event) => {
              event.preventDefault();
              if (token.trim()) set({ apifyToken: true });
            }}
          >
            <KeyRound size={16} aria-hidden="true" />
            <input
              className="sp-input"
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Apify token"
              aria-label="Apify token"
            />
            <button className="sp-primary sp-small" disabled={!token.trim()}>
              Save token
            </button>
          </form>
        )}
        {paidOn && state.apifyToken && (
          <p className="sp-legend">
            <Check size={13} /> Apify token saved in your system’s secret store.
          </p>
        )}
      </Section>
    </div>
  );
}

/* 10 · Inbox */
const REGIONS = [
  ["NW", "Nordrhein-Westfalen"],
  ["BY", "Bayern"],
  ["BW", "Baden-Württemberg"],
  ["BE", "Berlin"],
  ["HH", "Hamburg"],
  ["HE", "Hessen"],
  ["NI", "Niedersachsen"],
  ["SN", "Sachsen"],
] as const;

function Inbox() {
  const { state, set } = usePreview();
  const later = useLater();
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [remind, setRemind] = useState(true);
  const [days, setDays] = useState(5);
  const [region, setRegion] = useState("NW");
  const ready = state.googleClient || (clientId.trim() && secret.trim());
  function connect() {
    set({ gmail: "waiting" });
    later(() => set({ gmail: "connected" }), 1600);
  }
  const view =
    state.gmail === "waiting"
      ? [
          "is-checking",
          "Waiting for Google",
          "Finish the sign in in your browser.",
        ]
      : state.gmail === "connected"
        ? [
            "is-ready",
            "Gmail is connected",
            "Read only. Falcon checks for replies every hour.",
          ]
        : state.gmail === "failed"
          ? [
              "is-missing",
              "Google did not connect the inbox",
              "Falcon needs lasting read only access. Try again and allow it.",
            ]
          : [
              "is-idle",
              "Let Falcon read replies",
              "Falcon matches receipts, rejections and interview invitations to your applications. It never sends mail.",
            ];

  return (
    <div className="sp-stack">
      <div className="sp-stack sp-center">
        <div className={cx("sp-signal", view[0])}>
          <span className="sp-signal-orb">
            {state.gmail === "waiting" ? (
              <RefreshCw size={20} className="sp-spin" />
            ) : state.gmail === "connected" ? (
              <Check size={22} strokeWidth={2.6} />
            ) : state.gmail === "failed" ? (
              <X size={20} />
            ) : (
              <Mail size={21} />
            )}
          </span>
          <strong>{view[1]}</strong>
          <small>{view[2]}</small>
        </div>
      </div>
      {!state.secretStore && state.gmail !== "connected" && (
        <Notice tone="warn" title="Your system’s secret store is unavailable">
          Falcon cannot keep a Gmail sign in safely on this computer, so this
          step stays off.
        </Notice>
      )}
      {state.gmail !== "connected" && state.secretStore && (
        <Section
          title="Google sign in"
          note="Falcon uses your own Google desktop app for read only access."
        >
          {state.googleClient ? (
            <p className="sp-legend">
              <Check size={13} /> Google client saved.
            </p>
          ) : (
            <div className="sp-pair">
              <Field label="Client ID">
                <input
                  className="sp-input"
                  value={clientId}
                  onChange={(event) => setClientId(event.target.value)}
                  placeholder="…apps.googleusercontent.com"
                />
              </Field>
              <Field label="Client secret">
                <input
                  className="sp-input"
                  type="password"
                  value={secret}
                  onChange={(event) => setSecret(event.target.value)}
                />
              </Field>
            </div>
          )}
          <div className="sp-actions sp-actions-start">
            <button
              type="button"
              className="sp-primary sp-small"
              disabled={!ready || state.gmail === "waiting"}
              onClick={connect}
            >
              <Mail size={15} />
              {state.gmail === "failed" ? "Try again" : "Connect Gmail"}
            </button>
            {!state.googleClient && (
              <button type="button" className="sp-ghost sp-compact-action">
                <ExternalLink size={13} /> How to create a client
              </button>
            )}
          </div>
        </Section>
      )}
      {state.gmail === "connected" && (
        <div className="sp-actions">
          <button
            type="button"
            className="sp-quiet"
            onClick={() => set({ gmail: "none" })}
          >
            Disconnect
          </button>
        </div>
      )}
      <Section title="Follow ups">
        <div className="sp-row">
          <span>
            <strong>Remind me to follow up</strong>
            <small>Counted in working days after you apply.</small>
          </span>
          <span className="sp-range">
            <Stepper
              value={days}
              onChange={setDays}
              min={2}
              max={20}
              unit="days"
              label="Days"
            />
            <Switch
              on={remind}
              onChange={setRemind}
              label="Follow up reminders"
            />
          </span>
        </div>
        <div className="sp-row">
          <span>
            <strong>Public holidays</strong>
            <small>Skipped when counting working days.</small>
          </span>
          <span className="sp-level sp-level-wide">
            <Dropdown
              appearance="setup"
              label="Holiday region"
              value={region}
              options={REGIONS.map(([value, label]) => ({ value, label }))}
              onChange={setRegion}
            />
          </span>
        </div>
      </Section>
    </div>
  );
}

export const STEPS: StepDef[] = [
  {
    short: "Tailoring",
    title: "How Falcon tailors",
    note: "Falcon picks and orders your work for each job. It never adds anything that isn’t true.",
    Body: Tailoring,
  },
  {
    short: "Rules",
    title: "Your rules",
    note: "What Falcon follows every time it writes a CV or letter for you.",
    Body: Rules,
  },
  {
    short: "Conversation",
    title: "Talk to Falcon",
    note: "A short interview about what your CV doesn’t say. You approve everything it learns.",
    optional: true,
    Body: Conversation,
  },
  {
    short: "Answers",
    title: "Save common answers",
    note: "Falcon fills these into application forms and asks you when a question doesn’t match.",
    Body: Answers,
  },
  {
    short: "Search",
    title: "What are you looking for?",
    note: "These decide which postings Falcon collects and how it sorts them.",
    Body: Search,
  },
  {
    short: "Sources",
    title: "Where should Falcon look?",
    note: "Free sources run on every search. Paid sources stay off until you set a budget.",
    Body: Sources,
  },
  {
    short: "Inbox",
    title: "Follow the replies",
    note: "Optional. You can connect an inbox later from Connections.",
    optional: true,
    Body: Inbox,
  },
];
