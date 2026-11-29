import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ExternalLink,
  Info,
  KeyRound,
  Mail,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import {
  opportunityGroups,
  opportunityLabel,
  type Opportunity,
} from "../../shared/opportunities";
import {
  areaCityNames,
  coveringPreference,
  nationwidePlace,
  placeGroups,
  placeKey,
  placeLabel,
  placeOption,
  stateCityNames,
} from "../../shared/places";
import type { Place, WorkMode } from "../../shared/types";
import { recommendedSourceBudgets } from "../../shared/source-budgets";
import { Dropdown } from "../dropdown";
import { FieldPicker } from "../occupation-picker";
import { PlacePicker } from "./place-picker";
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
      className={cx(
        "sp-notice",
        `is-${tone}`,
        tone === "error" && !children && !action && "is-compact",
      )}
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

export function CredentialInput({
  label,
  placeholder,
  showLabel = false,
  value,
  onChange,
  preventEnter = false,
}: {
  label: string;
  placeholder?: string;
  showLabel?: boolean;
  value: string;
  onChange: (value: string) => void;
  preventEnter?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const action = `${visible ? "Hide" : "Show"} ${label}`;
  const field = (
    <div className="sp-credential-input">
      <input
        id={id}
        className="sp-input"
        type={visible ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={showLabel ? undefined : label}
        autoComplete="off"
        spellCheck={false}
        onKeyDown={(event) => {
          if (preventEnter && event.key === "Enter") event.preventDefault();
        }}
      />
      <button
        type="button"
        className="sp-icon sp-credential-visibility"
        aria-label={action}
        title={action}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? (
          <EyeOff size={17} aria-hidden="true" />
        ) : (
          <Eye size={17} aria-hidden="true" />
        )}
      </button>
    </div>
  );
  return showLabel ? (
    <div className="sp-field">
      <label className="sp-field-label" htmlFor={id}>
        {label}
      </label>
      {field}
    </div>
  ) : field;
}

export function SourceBudget({
  id,
  value,
  onChange,
}: {
  id: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const recommended = recommendedSourceBudgets[id];
  return (
    <div className="sp-budget">
      <div className="sp-budget-copy">
        <small>Results per run</small>
        {recommended && <small>{recommended} recommended to start</small>}
      </div>
      <Stepper
        value={value}
        onChange={onChange}
        min={0}
        max={500}
        step={10}
        unit="results"
        label="Results"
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

export const workingStudentPayTitle = "Working student / part-time roles";
export const fullTimePayTitle = "Full-time roles";
export const startDateOptions = ["Immediately", "Start later"] as const;
export const weekUnit = (weeks: number) => (weeks === 1 ? "week" : "weeks");

function Answers() {
  const [cvLanguage, setCvLanguage] =
    useState<(typeof cvLanguages)[number]["value"]>("posting");
  const [start, setStart] =
    useState<(typeof startDateOptions)[number]>("Immediately");
  const [weeks, setWeeks] = useState(4);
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
              : `Available in ${weeks} ${weekUnit(weeks)}`}
          </small>
        </span>
        <Segments
          label="Start date"
          value={start}
          options={startDateOptions}
          onChange={setStart}
        />
      </div>
      {start !== "Immediately" && (
        <div className="sp-row sp-row-sub">
          <span>
            <strong>Time until you can start</strong>
          </span>
          <Stepper
            value={weeks}
            onChange={setWeeks}
            min={1}
            max={26}
            unit={weekUnit(weeks)}
            label="Weeks"
          />
        </div>
      )}
      <Section title={workingStudentPayTitle}>
        <div className="sp-row">
          <span>
            <strong>Hourly rate</strong>
            <small>Gross hourly pay in euros.</small>
          </span>
          <Stepper
            value={hourly}
            onChange={setHourly}
            min={12}
            max={40}
            step={1}
            unit="€ per hour"
            label="Hourly rate"
          />
        </div>
      </Section>
      <Section title={fullTimePayTitle}>
        <div className="sp-row">
          <span>
            <strong>Yearly salary</strong>
            <small>Gross annual pay in euros.</small>
          </span>
          <Stepper
            value={salary}
            onChange={setSalary}
            min={30000}
            max={120000}
            step={1000}
            unit="€"
            label="Yearly salary"
          />
        </div>
      </Section>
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
const workModes: [WorkMode, string][] = [
  ["on-site", "On site"],
  ["hybrid", "Hybrid"],
  ["remote", "Remote"],
];
const ordinal = (n: number) =>
  n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
const nationwideKey = placeKey(nationwidePlace);
const placeSwapAnimation = "place-rank-swap";

function coverageHint(place: Place, higherChoices: readonly Place[]) {
  const coveredBy = coveringPreference(place, higherChoices);
  if (coveredBy) return `Already covered by ${placeLabel(coveredBy)} above.`;
  if (
    placeKey(place) !== nationwideKey &&
    higherChoices.some((choice) => placeKey(choice) === nationwideKey)
  ) {
    return "Inside Deutschland above. Work modes differ.";
  }
}

/* Places in order of preference: the list order is the ranking. */
export function PlaceRanking({
  places,
  onChange,
  pendingPlace,
  onChoose,
}: {
  places: Place[];
  onChange: (places: Place[]) => void;
  pendingPlace?: string;
  onChoose?: (key: string | undefined) => void;
}) {
  const [localDraft, setDraft] = useState<string>();
  const [expandedPlace, setExpandedPlace] = useState<string>();
  const listId = useId();
  const ranking = useRef<HTMLOListElement>(null);
  const swapPositions = useRef<{ row: HTMLElement; top: number }[]>([]);
  const added = new Set(places.map(placeKey));
  const hasRankedArea = places.some((place) => areaCityNames(place).length > 0);
  const draft = onChoose ? pendingPlace : localDraft;
  const chosen = draft && !added.has(draft) ? placeOption(draft) : undefined;
  const proposedPlace: Place | undefined = chosen && {
    name: chosen.name,
    kind: chosen.kind,
    state: chosen.state,
    modes: workModes.map(([mode]) => mode),
  };
  const proposedCoverage = proposedPlace && coverageHint(proposedPlace, places);
  const choose = onChoose ?? setDraft;
  const hasAvailablePlaces =
    !added.has(nationwideKey) ||
    placeGroups.some(({ options }) =>
      options.some((option) => !added.has(placeKey(option))),
    );
  const update = (index: number, change: Partial<Place>) =>
    onChange(
      places.map((place, i) => (i === index ? { ...place, ...change } : place)),
    );
  const move = (index: number, by: -1 | 1) => {
    const target = index + by;
    if (!places[target]) return;
    const rows = ranking.current?.children;
    if (rows && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      swapPositions.current = [rows[index], rows[target]]
        .filter((row): row is HTMLElement => row instanceof HTMLElement)
        .map((row) => ({ row, top: row.getBoundingClientRect().top }));
    }
    const next = [...places];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  useLayoutEffect(() => {
    const positions = swapPositions.current;
    swapPositions.current = [];
    for (const { row, top } of positions) {
      for (const animation of row.getAnimations()) {
        if (animation.id === placeSwapAnimation) animation.cancel();
      }
      const distance = top - row.getBoundingClientRect().top;
      if (Math.abs(distance) < 0.5) continue;
      row.animate(
        [{ transform: `translateY(${distance}px)` }, { transform: "none" }],
        {
          id: placeSwapAnimation,
          duration: 270,
          easing: "cubic-bezier(.2,.75,.25,1)",
        },
      );
    }
  }, [places]);

  return (
    <Section
      title="Where you want to work"
      note="Put smaller places above any area that covers them."
    >
      <ol ref={ranking} className="sp-list sp-ranking">
        {places.map((place, index) => {
          const key = placeKey(place);
          const hint =
            key === nationwideKey && index > 0
              ? "Nationwide fallback"
              : placeOption(key)?.hint;
          const coverage = coverageHint(place, places.slice(0, index));
          const areaCities = areaCityNames(place);
          const cities = areaCities.length ? areaCities : stateCityNames(place);
          const count = areaCities.length
            ? `${cities.length} cities and towns`
            : `${cities.length} cities`;
          const expanded = expandedPlace === key;
          const cityListId = `${listId}-${index}`;
          return (
            <li
              key={key}
              className={cx(
                "sp-place sp-ranked",
                index === 0 && "is-first",
                expanded && "has-open-cities",
              )}
            >
              <span className="sp-rank" aria-hidden>
                {index + 1}
              </span>
              <span className="sp-place-name">
                <strong>
                  {hint && place.kind === "municipality"
                    ? place.name
                    : placeLabel(place)}
                </strong>
                <small className="sp-ranked-detail">
                  {ordinal(index + 1)} choice
                  {cities.length > 1 ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        className="sp-ranked-city-toggle"
                        aria-label={`${count} in ${placeLabel(place)}`}
                        aria-expanded={expanded}
                        aria-controls={expanded ? cityListId : undefined}
                        onClick={() =>
                          setExpandedPlace(expanded ? undefined : key)
                        }
                      >
                        {count}
                        <ChevronDown size={13} aria-hidden="true" />
                      </button>
                    </>
                  ) : !cities.length && hint && ` · ${hint}`}
                </small>
                {coverage && (
                  <span className="sp-place-coverage">
                    <Info size={13} aria-hidden="true" />
                    {coverage}
                  </span>
                )}
              </span>
              <span className="sp-place-actions">
                <span
                  className="sp-toggles sp-toggles-small"
                  role="group"
                  aria-label={`How you can work in ${placeLabel(place)}`}
                >
                  {workModes.map(([mode, label]) => {
                    const on = place.modes.includes(mode);
                    return (
                      <button
                        type="button"
                        key={mode}
                        aria-pressed={on}
                        disabled={on && place.modes.length === 1}
                        onClick={() =>
                          update(index, {
                            modes: on
                              ? place.modes.filter((item) => item !== mode)
                              : [...place.modes, mode],
                          })
                        }
                      >
                        {label}
                      </button>
                    );
                  })}
                </span>
                <span className="sp-icon-toggles">
                  <button
                    type="button"
                    className="sp-icon"
                    aria-label={`Move ${placeLabel(place)} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ChevronUp size={15} />
                  </button>
                  <button
                    type="button"
                    className="sp-icon"
                    aria-label={`Move ${placeLabel(place)} down`}
                    disabled={index === places.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ChevronDown size={15} />
                  </button>
                  <button
                    type="button"
                    className="sp-icon"
                    aria-label={`Remove ${placeLabel(place)}`}
                    onClick={() => {
                      if (expanded) setExpandedPlace(undefined);
                      onChange(places.filter((_, i) => i !== index));
                    }}
                  >
                    <X size={15} />
                  </button>
                </span>
              </span>
              {expanded && (
                <p id={cityListId} className="sp-ranked-cities">
                  {cities.join(", ")}
                </p>
              )}
            </li>
          );
        })}
        <li className="sp-place sp-ranked">
          <span className="sp-rank" aria-hidden>
            <MapPin size={14} />
          </span>
          <span className="sp-place-name">
            <strong>Other</strong>
            <small>
              {places.length ? "Everywhere else in Germany" : "All of Germany"}
            </small>
          </span>
        </li>
      </ol>
      {hasRankedArea && (
        <p className="sp-area-credit">
          Area boundaries © BKG (2026), dl-de/by-2-0 (data adapted). Cities from Destatis.
        </p>
      )}
      {hasAvailablePlaces && (
        <div className="sp-add-row">
          <PlacePicker
            nationwide={nationwidePlace}
            groups={placeGroups}
            added={added}
            selected={chosen}
            onChange={(option) => choose(placeKey(option))}
          />
          <button
            type="button"
            className="sp-ghost sp-compact-action"
            disabled={!proposedPlace}
            onClick={() => {
              if (!proposedPlace) return;
              onChange([...places, proposedPlace]);
              choose(undefined);
            }}
          >
            <Plus size={14} /> Add as {ordinal(places.length + 1)} choice
          </button>
        </div>
      )}
      {proposedCoverage && (
        <p className="sp-place-coverage" role="status">
          <Info size={13} aria-hidden="true" />
          {proposedCoverage}
        </p>
      )}
    </Section>
  );
}

export function OpportunityChoices({
  selected,
  onChange,
}: {
  selected: Opportunity[];
  onChange: (selected: Opportunity[]) => void;
}) {
  return (
    <Group label="Preferred opportunity types">
      <div className="sp-type-groups">
        {opportunityGroups.map((group) => (
          <div
            key={group.label}
            role="group"
            aria-label={group.label}
            className="sp-field"
          >
            <small>{group.label}</small>
            <div className="sp-toggles">
              {group.types.map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={selected.includes(type)}
                  onClick={() =>
                    onChange(
                      selected.includes(type)
                        ? selected.filter((item) => item !== type)
                        : [...selected, type],
                    )
                  }
                >
                  {opportunityLabel(type)}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Group>
  );
}

function Search() {
  const { state, set } = usePreview();
  const [kinds, setKinds] = useState<Opportunity[]>([
    "Vollzeit",
    "Werkstudent",
  ]);
  const [places, setPlaces] = useState<Place[]>([
    {
      name: "Dortmund",
      kind: "municipality",
      modes: ["on-site", "hybrid", "remote"],
    },
    {
      name: "Ruhrgebiet",
      kind: "region",
      modes: ["on-site", "hybrid", "remote"],
    },
    {
      name: "Düsseldorf",
      kind: "municipality",
      modes: ["hybrid", "remote"],
    },
    {
      name: "Köln",
      kind: "municipality",
      modes: ["hybrid", "remote"],
    },
    {
      name: "Deutschland",
      kind: "region",
      modes: ["remote"],
    },
  ]);
  const [german, setGerman] = useState("c1");
  const [senior, setSenior] = useState(true);
  const [years, setYears] = useState(2);
  const [searchEvery, setSearchEvery] = useState("60");

  return (
    <div className="sp-stack">
      <Group
        label="Fields of work"
        hint="Falcon searches for related roles in each field."
      >
        <FieldPicker
          appearance="setup"
          values={state.occupations}
          onChange={(occupations) => set({ occupations })}
        />
      </Group>

      <OpportunityChoices selected={kinds} onChange={setKinds} />

      <PlaceRanking places={places} onChange={setPlaces} />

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
        {source.on && source.paid && (
          <SourceBudget
            id={source.id}
            value={source.budget}
            onChange={(budget) => update(index, { budget })}
          />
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
            <CredentialInput
              label="Apify token"
              placeholder="Apify token"
              value={token}
              onChange={setToken}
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
function Inbox() {
  const { state, set } = usePreview();
  const later = useLater();
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [remind, setRemind] = useState(true);
  const [days, setDays] = useState(5);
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
              <CredentialInput
                label="Client ID"
                showLabel
                value={clientId}
                onChange={setClientId}
                placeholder="…apps.googleusercontent.com"
              />
              <CredentialInput
                label="Client secret"
                showLabel
                value={secret}
                onChange={setSecret}
              />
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
