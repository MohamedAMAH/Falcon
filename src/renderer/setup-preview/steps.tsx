import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Info,
  KeyRound,
  Mail,
  Minus,
  Plus,
  RefreshCw,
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

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="sp-field">
      <label className="sp-field-inner">
        <span className="sp-field-label">{label}</span>
        {children}
      </label>
      {hint && <small>{hint}</small>}
    </div>
  );
}

export function Group({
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

export function Section({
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

export function Notice({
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

export function Segments<T extends string>({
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

export function Switch({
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

export function Stepper({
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
export function Toggle({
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

export function Chips({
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

export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="sp-empty">
      <strong>{title}</strong>
      {children && <small>{children}</small>}
    </div>
  );
}

const cvLanguages = [
  { value: "posting", label: "Match the posting" },
  { value: "en", label: "English" },
  { value: "de", label: "German" },
] as const;

export function CvLanguage({
  value,
  onChange,
}: {
  value: (typeof cvLanguages)[number]["value"];
  onChange: (value: (typeof cvLanguages)[number]["value"]) => void;
}) {
  return (
    <div className="sp-row">
      <span>
        <strong>CV language</strong>
        <small>Used for tailored application documents.</small>
      </span>
      <span className="sp-row-picker">
        <Dropdown
          appearance="setup"
          label="CV language"
          value={value}
          options={cvLanguages}
          onChange={onChange}
        />
      </span>
    </div>
  );
}

function Answers() {
  const [cvLanguage, setCvLanguage] =
    useState<(typeof cvLanguages)[number]["value"]>("posting");
  const [start, setStart] = useState<"Immediately" | "Weeks after an offer">(
    "Immediately",
  );
  const [weeks, setWeeks] = useState(4);
  const [hours, setHours] = useState(20);
  const [salary, setSalary] = useState(55000);
  const [hourly, setHourly] = useState(16);
  const [extra, setExtra] = useState([
    { question: "Willing to relocate", answer: "Yes, within Germany" },
    { question: "Notice period", answer: "None" },
  ]);
  return (
    <div className="sp-stack">
      <CvLanguage value={cvLanguage} onChange={setCvLanguage} />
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
    short: "Answers",
    title: "Set up your applications",
    note: "Choose a CV language and save answers Falcon can reuse on application forms.",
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
