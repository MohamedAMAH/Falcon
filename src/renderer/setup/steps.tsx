import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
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
} from "../../shared/places";
import type { Place, WorkMode } from "../../shared/types";
import { recommendedSourceBudgets } from "../../shared/source-budgets";
import { Dropdown } from "../dropdown";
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
      {hasRankedArea && (
        <p className="sp-area-credit">
          Area boundaries © BKG (2026), dl-de/by-2-0 (data adapted). Cities from
          Destatis.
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
    <Group
      label="Preferred opportunity types"
      hint="Today and Jobs show these types by default. Falcon also saves and sorts other postings it finds."
    >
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

export const STEPS: StepDef[] = [
  {
    short: "Answers",
    title: "Set up your applications",
    note: "Choose a CV language and save answers Falcon can reuse on application forms.",
  },
  {
    short: "Search",
    title: "What are you looking for?",
    note: "These decide which postings Falcon collects and how it sorts them.",
  },
  {
    short: "Sources",
    title: "Where should Falcon look?",
    note: "Free sources run on every search. Paid sources stay off until you set a budget.",
  },
  {
    short: "Inbox",
    title: "Follow the replies",
    note: "Optional. You can connect an inbox later from Connections.",
    optional: true,
  },
];
