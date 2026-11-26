import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  Info,
  KeyRound,
  Lock,
  LockOpen,
  Mail,
  Minus,
  Plus,
  RefreshCw,
  Send,
  X,
} from "lucide-react";
import { Picker } from "./Picker";
import { usePreview } from "./PreviewStates";

/* Sample content for the design preview. The Preview states panel stands in
   for what the desktop process would detect. Nothing here is saved. */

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

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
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
  hint?: string;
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
      <Icon size={17} />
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
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
}) {
  return (
    <button
      className="sp-switch"
      role="switch"
      aria-checked={on}
      aria-label={label}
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
        aria-label={`More ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}

/* 4 · Tailoring library */
function Library() {
  const [pages, setPages] = useState(1);
  const [language, setLanguage] = useState("Match the posting");
  const [entries, setEntries] = useState([
    {
      name: "Python AUTOSAR Tool Reverse Engineering",
      kind: "Project",
      locked: true,
    },
    { name: "AI Voice Expense Tracker", kind: "Project", locked: false },
    { name: "Authorized Security Assessment", kind: "Project", locked: false },
  ]);
  return (
    <div className="sp-stack">
      <div className="sp-pair">
        <Group label="CV length">
          <Stepper
            value={pages}
            onChange={setPages}
            min={1}
            max={3}
            unit={pages === 1 ? "page" : "pages"}
            label="Pages"
          />
        </Group>
        <Group label="Letter language">
          <Picker
            label="Letter language"
            value={language}
            options={[
              {
                value: "Match the posting",
                label: "Match the posting",
                note: "German posting, German letter",
                badge: "Recommended",
              },
              {
                value: "English",
                label: "English",
                note: "Always write in English",
              },
              {
                value: "German",
                label: "German",
                note: "Always write in German",
              },
            ]}
            onChange={setLanguage}
          />
        </Group>
      </div>
      <Group label="Extra work Falcon may use">
        <ul className="sp-list">
          {entries.map((entry, index) => (
            <li key={entry.name}>
              <span>
                <strong>{entry.name}</strong>
                <small>
                  {entry.kind}
                  {entry.locked ? " · wording kept exactly" : ""}
                </small>
              </span>
              <button
                className={cx("sp-lock", entry.locked && "is-on")}
                aria-pressed={entry.locked}
                aria-label={`Keep wording of ${entry.name}`}
                onClick={() =>
                  setEntries(
                    entries.map((item, i) =>
                      i === index ? { ...item, locked: !item.locked } : item,
                    ),
                  )
                }
              >
                {entry.locked ? <Lock size={15} /> : <LockOpen size={15} />}
              </button>
            </li>
          ))}
        </ul>
      </Group>
      <button className="sp-add">
        <Plus size={15} />
        Add work
      </button>
    </div>
  );
}

/* 5 · Profile conversation */
function Conversation() {
  const { state, set } = usePreview();
  const later = useLater();
  const [messages, setMessages] = useState([
    { from: "falcon", text: "Which German level should applications state?" },
    { from: "you", text: "B2 by default. C2 only when I ask for it." },
    {
      from: "falcon",
      text: "Saved as a rule for you to approve. Anything about your job title?",
    },
  ]);
  const [rules, setRules] = useState([
    { text: "German level is B2 unless I ask for C2.", approved: true },
    {
      text: "The title under my name is always Software Engineer.",
      approved: false,
    },
  ]);
  const [draft, setDraft] = useState("");
  const busy = state.chat !== "idle";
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
      {state.chat === "limit" && (
        <Notice tone="warn" title="Your plan reached its usage limit">
          Falcon can continue the conversation at 14:20. You can skip this step
          and come back later.
        </Notice>
      )}
      <form
        className="sp-compose"
        data-own-enter
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft.trim() || busy) return;
          setMessages([...messages, { from: "you", text: draft.trim() }]);
          setDraft("");
          set({ chat: "thinking" });
          later(() => {
            setMessages((current) => [
              ...current,
              {
                from: "falcon",
                text: "Noted. I added it as a rule for you to approve.",
              },
            ]);
            set({ chat: "idle" });
          }, 1600);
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
      <Group label="Rules to approve">
        <ul className="sp-list">
          {rules.map((rule, index) => (
            <li key={rule.text}>
              <span>
                <strong>{rule.text}</strong>
              </span>
              <button
                className={cx("sp-chip-toggle", rule.approved && "is-on")}
                aria-pressed={rule.approved}
                onClick={() =>
                  setRules(
                    rules.map((item, i) =>
                      i === index
                        ? { ...item, approved: !item.approved }
                        : item,
                    ),
                  )
                }
              >
                {rule.approved ? (
                  <>
                    <Check size={14} strokeWidth={3} /> Approved
                  </>
                ) : (
                  "Approve"
                )}
              </button>
            </li>
          ))}
        </ul>
      </Group>
    </div>
  );
}

/* 6 · Application answers */
function Answers() {
  const [start, setStart] = useState<"Immediately" | "Later">("Immediately");
  const [weeks, setWeeks] = useState(4);
  const [hours, setHours] = useState(20);
  const [salary, setSalary] = useState(55000);
  const [hourly, setHourly] = useState(16);
  return (
    <div className="sp-stack">
      <div className="sp-row">
        <span>
          <strong>Start date</strong>
          <small>
            {start === "Later"
              ? `In ${weeks} weeks from the application`
              : "Available right away"}
          </small>
        </span>
        <Segments
          label="Start date"
          value={start}
          options={["Immediately", "Later"] as const}
          onChange={setStart}
        />
      </div>
      {start === "Later" && (
        <div className="sp-row sp-row-sub">
          <span>
            <strong>Weeks until you start</strong>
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
          <small>Full time roles</small>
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
          <small>Werkstudent roles</small>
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
      <Field label="Work authorization">
        <input
          className="sp-input"
          defaultValue="Residence permit, work allowed in Germany"
        />
      </Field>
    </div>
  );
}

/* 7 · Search preferences */
const KINDS = [
  "Vollzeit",
  "Werkstudent",
  "Praktikum",
  "Abschlussarbeit",
  "Teilzeit",
] as const;
const MODES = ["On site", "Hybrid", "Remote"] as const;
function Preferences() {
  const { state, set } = usePreview();
  const jobs = state.occupations;
  const [draft, setDraft] = useState("");
  const [kinds, setKinds] = useState<string[]>(["Vollzeit", "Werkstudent"]);
  const [places, setPlaces] = useState([
    { name: "Dortmund", modes: ["On site", "Hybrid", "Remote"] },
    { name: "Deutschland", modes: ["Remote"] },
  ]);
  return (
    <div className="sp-stack">
      <Group label="Occupations">
        <div
          className={cx("sp-chips", !jobs.length && "is-empty")}
          data-own-enter
        >
          {jobs.map((job) => (
            <span key={job} className="sp-chip">
              {job}
              <button
                aria-label={`Remove ${job}`}
                onClick={() =>
                  set({ occupations: jobs.filter((j) => j !== job) })
                }
              >
                <X size={13} />
              </button>
            </span>
          ))}
          <input
            value={draft}
            placeholder={
              jobs.length ? "Add another" : "Type an occupation and press Enter"
            }
            aria-label="Add an occupation"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && draft.trim()) {
                event.preventDefault();
                set({ occupations: [...jobs, draft.trim()] });
                setDraft("");
              }
            }}
          />
        </div>
      </Group>
      <Group label="Opportunity types">
        <div className="sp-toggles">
          {KINDS.map((kind) => (
            <button
              key={kind}
              aria-pressed={kinds.includes(kind)}
              onClick={() =>
                setKinds(
                  kinds.includes(kind)
                    ? kinds.filter((k) => k !== kind)
                    : [...kinds, kind],
                )
              }
            >
              {kind}
            </button>
          ))}
        </div>
      </Group>
      <Group label="Places">
        <ul className="sp-list">
          {places.map((place, index) => (
            <li key={place.name}>
              <span>
                <strong>{place.name}</strong>
              </span>
              <span className="sp-toggles sp-toggles-small">
                {MODES.map((mode) => (
                  <button
                    key={mode}
                    aria-pressed={place.modes.includes(mode)}
                    onClick={() =>
                      setPlaces(
                        places.map((p, i) =>
                          i === index
                            ? {
                                ...p,
                                modes: p.modes.includes(mode)
                                  ? p.modes.filter((m) => m !== mode)
                                  : [...p.modes, mode],
                              }
                            : p,
                        ),
                      )
                    }
                  >
                    {mode}
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </Group>
    </div>
  );
}

/* 8 · Sources */
function Sources() {
  const { state, set } = usePreview();
  const [token, setToken] = useState("");
  const update = (
    index: number,
    patch: Partial<(typeof state.sources)[number]>,
  ) =>
    set({
      sources: state.sources.map((s, i) =>
        i === index ? { ...s, ...patch } : s,
      ),
    });
  const firstPaid = state.sources.findIndex((s) => s.paid && s.on);
  return (
    <div className="sp-stack">
      <ul className="sp-list sp-sources">
        {state.sources.map((source, index) => (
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
            {source.on &&
              source.paid &&
              !state.apifyToken &&
              index === firstPaid && (
                <form
                  className="sp-budget sp-token"
                  data-own-enter
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (token.trim()) set({ apifyToken: true });
                  }}
                >
                  <KeyRound size={16} />
                  <input
                    className="sp-input"
                    type="password"
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                    placeholder="Apify token"
                    aria-label="Apify token"
                  />
                  <button
                    className="sp-primary sp-small"
                    disabled={!token.trim()}
                  >
                    Save
                  </button>
                </form>
              )}
          </li>
        ))}
      </ul>
      {state.sources.some((s) => s.paid && s.on) && !state.apifyToken && (
        <Notice tone="warn" title="Paid sources need an Apify token">
          Falcon makes no paid calls until a token is saved and each source has
          a budget.
        </Notice>
      )}
    </div>
  );
}

/* 9 · Inboxes */
function Inboxes() {
  const { state, set } = usePreview();
  const later = useLater();
  const [waiting, setWaiting] = useState(false);
  function connect() {
    setWaiting(true);
    later(() => {
      setWaiting(false);
      set({ gmail: "connected" });
    }, 1600);
  }
  const tone = waiting
    ? "is-checking"
    : state.gmail === "connected"
      ? "is-ready"
      : state.gmail === "failed"
        ? "is-missing"
        : "is-idle";
  return (
    <div className="sp-stack sp-center">
      <div className={cx("sp-signal", tone)}>
        <span className="sp-signal-orb">
          {waiting ? (
            <RefreshCw size={20} className="sp-spin" />
          ) : state.gmail === "connected" ? (
            <Check size={22} strokeWidth={2.6} />
          ) : state.gmail === "failed" ? (
            <X size={20} />
          ) : (
            <Mail size={21} />
          )}
        </span>
        <strong>
          {waiting
            ? "Waiting for Google"
            : state.gmail === "connected"
              ? "Gmail is connected"
              : state.gmail === "failed"
                ? "Google did not connect the inbox"
                : "Let Falcon read replies"}
        </strong>
        <small>
          {waiting
            ? "Finish the sign in in your browser."
            : state.gmail === "connected"
              ? "Read only. Falcon checks for replies every hour."
              : state.gmail === "failed"
                ? "Falcon needs lasting read only access. Try again and allow it."
                : "Falcon matches receipts, rejections and interview invitations to your applications. It never sends mail."}
        </small>
      </div>
      {!state.secretStore && state.gmail !== "connected" && (
        <Notice tone="warn" title="Your system's secret store is unavailable">
          Falcon cannot keep a Gmail sign in safely on this computer, so this
          step stays off.
        </Notice>
      )}
      <div className="sp-actions">
        {state.gmail === "connected" ? (
          <button className="sp-quiet" onClick={() => set({ gmail: "none" })}>
            Disconnect
          </button>
        ) : (
          <button
            className="sp-primary"
            onClick={connect}
            disabled={!state.secretStore || waiting}
          >
            <Mail size={15} />
            {state.gmail === "failed" ? "Try again" : "Connect Gmail"}
          </button>
        )}
      </div>
    </div>
  );
}

export const STEPS: StepDef[] = [
  {
    short: "Library",
    title: "Shape your documents",
    note: "Set the length and language, and add work Falcon may pick from.",
    Body: Library,
  },
  {
    short: "Conversation",
    title: "Tell Falcon the rules",
    note: "A short interview. Falcon proposes rules, you approve them.",
    optional: true,
    Body: Conversation,
  },
  {
    short: "Answers",
    title: "Save common answers",
    note: "Used for the questions most application forms ask.",
    Body: Answers,
  },
  {
    short: "Search",
    title: "What are you looking for?",
    note: "These decide which postings Falcon collects and sorts.",
    Body: Preferences,
  },
  {
    short: "Sources",
    title: "Where should Falcon look?",
    note: "Free sources run every hour. Paid sources stay off until you set a budget.",
    Body: Sources,
  },
  {
    short: "Inbox",
    title: "Follow the replies",
    note: "Optional. You can connect an inbox later from Connections.",
    optional: true,
    Body: Inboxes,
  },
];
