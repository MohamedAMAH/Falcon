import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { animate } from "framer-motion/dom/mini";
import { reduceMotion } from "../navigation-motion";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Info,
  MapPin,
  Minus,
  Plus,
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
  type PlaceOption,
} from "../../shared/places";
import type { Place, WorkMode } from "../../shared/types";
import { recommendedSourceBudgets } from "../../shared/source-budgets";
import { PlacePicker } from "./place-picker";
export interface StepDef {
  short: string;
  title: string;
  note: string;
  optional?: boolean;
}

const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");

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
  action,
  children,
}: {
  title: string;
  note?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="sp-section" aria-label={title}>
      <header className={action ? "sp-section-head" : undefined}>
        <div>
          <h2>{title}</h2>
          {note && <p>{note}</p>}
        </div>
        {action}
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
  ) : (
    field
  );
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
      <Choices
        label="Results per run"
        layout="compact"
        options={[...new Set([10, 20, 30, 50, 100, value])]
          .filter((amount) => amount > 0)
          .sort((a, b) => a - b)
          .map((amount) => ({ value: amount, label: String(amount) }))}
        value={value}
        onChange={onChange}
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
  { value: "posting", label: "Same as the posting" },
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
    <Question
      title="Which language should your CV be in?"
      hint="Falcon writes each tailored CV and letter in this language."
    >
      <Choices
        label="CV language"
        options={cvLanguages}
        value={value}
        onChange={onChange}
      />
    </Question>
  );
}

export const workingStudentPayTitle = "Working student / part-time roles";
export const fullTimePayTitle = "Full-time roles";
export const startDateOptions = ["Immediately", "Start later"] as const;
export const weekUnit = (weeks: number) => (weeks === 1 ? "week" : "weeks");

const workModes: [WorkMode, string][] = [
  ["on-site", "On site"],
  ["hybrid", "Hybrid"],
  ["remote", "Remote"],
];
const ordinal = (n: number) =>
  n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
const nationwideKey = placeKey(nationwidePlace);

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

/* The places most people pick, offered as one click answers */
const quickPlaces: [PlaceOption["kind"], string][] = [
  ["municipality", "Berlin"],
  ["municipality", "Hamburg"],
  ["municipality", "München"],
  ["municipality", "Köln"],
  ["municipality", "Frankfurt am Main"],
  ["municipality", "Düsseldorf"],
  ["municipality", "Stuttgart"],
  ["municipality", "Dortmund"],
  ["region", "Ruhrgebiet"],
];
const allPlaces = placeGroups.flatMap(({ options }) => options);
const quickPicks = [
  nationwidePlace,
  ...quickPlaces.flatMap(([kind, name]) => {
    const found = allPlaces.find(
      (option) => option.kind === kind && option.name === name,
    );
    return found ? [found] : [];
  }),
];
const toPlace = (option: PlaceOption): Place => ({
  name: option.name,
  kind: option.kind,
  state: option.state,
  modes: workModes.map(([mode]) => mode),
});

/* Places in order of preference: quick picks, a search for any other place,
   then the chosen places as a numbered list whose order is the ranking. */
export function PlaceRanking({
  places,
  onChange,
}: {
  places: Place[];
  onChange: (places: Place[]) => void;
}) {
  const [expandedPlace, setExpandedPlace] = useState<string>();
  const listId = useId();
  const ranking = useRef<HTMLOListElement>(null);
  const swapPositions = useRef<{ row: HTMLElement; top: number }[]>([]);
  const swaps = useRef(new WeakMap<HTMLElement, { stop(): void }>());
  const added = new Set(places.map(placeKey));
  const hasRankedArea = places.some((place) => areaCityNames(place).length > 0);
  const pickedQuick = quickPicks
    .map(placeKey)
    .filter((key) => added.has(key));
  const add = (option: PlaceOption) => {
    if (!added.has(placeKey(option))) onChange([...places, toPlace(option)]);
  };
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
    if (rows && !reduceMotion()) {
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
      swaps.current.get(row)?.stop();
      row.style.removeProperty("transform");
      const distance = top - row.getBoundingClientRect().top;
      if (Math.abs(distance) < 0.5) continue;
      swaps.current.set(row, animate(
        row,
        { transform: [`translateY(${distance}px)`, "none"] },
        { duration: 0.27, ease: [0.2, 0.75, 0.25, 1] },
      ));
    }
  }, [places]);

  return (
    <Question
      title="Where do you want to work?"
      hint="Pick every place you would work in. Falcon ranks jobs by the order below."
    >
      <MultiChoices
        label="Popular places"
        options={quickPicks.map((option) => ({
          value: placeKey(option),
          label: option === nationwidePlace ? "All of Germany" : option.label,
        }))}
        values={pickedQuick}
        onChange={(keys) => {
          const removed = pickedQuick.filter((key) => !keys.includes(key));
          const next = places.filter(
            (place) => !removed.includes(placeKey(place)),
          );
          for (const key of keys)
            if (!added.has(key)) {
              const option = quickPicks.find((item) => placeKey(item) === key);
              if (option) next.push(toPlace(option));
            }
          onChange(next);
        }}
      />
      {hasAvailablePlaces && (
        <div className="sp-q-part">
          <small>Another place</small>
          <div className="sp-add-row">
            <PlacePicker
              nationwide={nationwidePlace}
              groups={placeGroups}
              added={added}
              onChange={add}
            />
          </div>
        </div>
      )}
      <div className="sp-q-part">
        <small>
          Your order. Put smaller places above any area that covers them.
        </small>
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
                  ) : (
                    !cities.length && hint && ` · ${hint}`
                  )}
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
      </div>
      {hasRankedArea && (
        <p className="sp-area-credit">
          Area boundaries © BKG (2026), dl-de/by-2-0 (data adapted). Cities from
          Destatis.
        </p>
      )}
    </Question>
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
    <Question
      title="Which kinds of jobs do you want?"
      hint="Today and Jobs show these by default. Falcon still saves and sorts the others it finds."
    >
      <div className="sp-type-groups">
        {opportunityGroups.map((group) => (
          <div key={group.label} className="sp-q-part">
            <small>{group.label}</small>
            <MultiChoices
              label={group.label}
              options={group.types.map((type) => ({
                value: type,
                label: opportunityLabel(type),
              }))}
              values={selected.filter((type) => group.types.includes(type))}
              onChange={(values) =>
                onChange([
                  ...selected.filter((type) => !group.types.includes(type)),
                  ...values,
                ])
              }
            />
          </div>
        ))}
      </div>
    </Question>
  );
}

/* ------------------------------------------------------------------ */
/* Questionnaire parts: a question, then answers you click.            */
/* ------------------------------------------------------------------ */

export type ChoiceOption<T> = { value: T; label: string; hint?: string };

/* One question on a setup page: the question, an optional hint, then its
   answers. */
export function Question({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: ReactNode;
  /** Buttons on the right of the title and hint */
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const head = (
    <>
      <h3 id={id} className="sp-q-title">
        {title}
      </h3>
      {hint && <p className="sp-q-hint">{hint}</p>}
    </>
  );
  return (
    <div className="sp-q" role="group" aria-labelledby={id}>
      {action ? (
        <div className="sp-q-head">
          <div>{head}</div>
          <div className="sp-q-actions">{action}</div>
        </div>
      ) : (
        head
      )}
      {children}
    </div>
  );
}

function moveWithArrows(
  event: KeyboardEvent<HTMLDivElement>,
  count: number,
  from: number,
  pick: (index: number) => void,
) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
    event.key
  ];
  if (!step) return;
  event.preventDefault();
  const next = (Math.max(from, 0) + step + count) % count;
  pick(next);
  const radios = event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]");
  radios[next]?.focus();
}

/* Pick one: answers with a round mark. Short answers sit in a row; "grid"
   puts longer ones in two columns; "compact" drops the mark for tight
   spots such as a number of jobs. */
export function Choices<T extends string | number>({
  label,
  options,
  value,
  onChange,
  layout = "row",
}: {
  label: string;
  options: readonly ChoiceOption<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
  layout?: "row" | "grid" | "compact";
}) {
  const selected = options.findIndex((option) => option.value === value);
  return (
    <div
      className={cx("sp-chips", `is-${layout}`)}
      role="radiogroup"
      aria-label={label}
      onKeyDown={(event) =>
        moveWithArrows(event, options.length, selected, (index) =>
          onChange(options[index].value),
        )
      }
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (selected < 0 && index === 0) ? 0 : -1}
            className="sp-chip"
            onClick={() => onChange(option.value)}
          >
            <span className="sp-chip-mark" aria-hidden="true" />
            <span className="sp-chip-body">
              <span>{option.label}</span>
              {option.hint && <small>{option.hint}</small>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* Pick any: the same answers with a square mark. */
export function MultiChoices<T extends string>({
  label,
  options,
  values,
  onChange,
  layout = "row",
}: {
  label: string;
  options: readonly ChoiceOption<T>[];
  values: readonly T[];
  onChange: (values: T[]) => void;
  layout?: "row" | "grid";
}) {
  return (
    <div
      className={cx("sp-chips", `is-${layout}`)}
      role="group"
      aria-label={label}
    >
      {options.map((option) => {
        const checked = values.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            role="checkbox"
            aria-checked={checked}
            className="sp-chip"
            onClick={() =>
              onChange(
                checked
                  ? values.filter((value) => value !== option.value)
                  : [...values, option.value],
              )
            }
          >
            <span className="sp-chip-mark" aria-hidden="true" />
            <span className="sp-chip-body">
              <span>{option.label}</span>
              {option.hint && <small>{option.hint}</small>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* Yes or no, as two answers: No first, as forms usually put it. */
export function YesNo({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Choices
      label={label}
      options={[
        { value: "no", label: "No" },
        { value: "yes", label: "Yes" },
      ]}
      value={value ? "yes" : "no"}
      onChange={(answer) => onChange(answer === "yes")}
    />
  );
}

/* A number picked from common values. "Other" opens one plain field for
   an exact number; `none` adds an answer that leaves the number unset. */
export function AmountChoices({
  label,
  presets,
  value,
  onChange,
  format,
  unit,
  min,
  max,
  none,
  fallback,
}: {
  label: string;
  presets: readonly number[];
  value: number | null;
  onChange: (value: number | null) => void;
  format: (value: number) => string;
  unit: string;
  min: number;
  max: number;
  /** Label of the answer that leaves the number unset, such as "Ask me" */
  none?: string;
  /** The number "Other" starts from when nothing is set */
  fallback: number;
}) {
  const custom = value !== null && !presets.includes(value);
  const [other, setOther] = useState(custom);
  const [typed, setTyped] = useState(value === null ? "" : String(value));
  const current =
    other || custom ? "other" : value === null ? "none" : String(value);
  const options: ChoiceOption<string>[] = [
    ...(none ? [{ value: "none", label: none }] : []),
    ...presets.map((preset) => ({
      value: String(preset),
      label: format(preset),
    })),
    { value: "other", label: "Other" },
  ];
  return (
    <>
      <Choices
        label={label}
        options={options}
        value={current}
        onChange={(answer) => {
          if (answer === "other") {
            const start = value ?? fallback;
            setOther(true);
            setTyped(String(start));
            onChange(start);
            return;
          }
          setOther(false);
          onChange(answer === "none" ? null : Number(answer));
        }}
      />
      {current === "other" && (
        <span className="sp-amount">
          <input
            className="sp-input sp-input-amount"
            type="text"
            inputMode="numeric"
            aria-label={`${label}, exact number`}
            value={typed}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, "").slice(0, 7);
              setTyped(digits);
              const number = Number(digits);
              if (digits && number >= min && number <= max) onChange(number);
            }}
            onBlur={() => {
              const number = Math.min(max, Math.max(min, Number(typed) || min));
              setTyped(String(number));
              onChange(number);
            }}
          />
          <span>{unit}</span>
        </span>
      )}
    </>
  );
}

export const STEPS: StepDef[] = [
  {
    short: "Answers",
    title: "Answers for application forms",
    note: "Falcon fills these in for you when a form asks.",
  },
  {
    short: "Search",
    title: "About the jobs you want",
    note: "Falcon collects and sorts postings from these answers.",
  },
  {
    short: "Sources",
    title: "Where Falcon looks",
    note: "Pick as many as you like. More sources means more jobs.",
  },
  {
    short: "Inbox",
    title: "Following up on replies",
    note: "Optional. You can connect an inbox later from Connections.",
    optional: true,
  },
];
