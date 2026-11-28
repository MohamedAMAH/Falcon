import { useState } from "react";
import {
  Check,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { opportunities, places as knownPlaces } from "../../main/defaults";
import type {
  Answers,
  Place,
  Preferences,
  Settings,
  Snapshot,
  WorkMode,
} from "../../shared/types";
import { Dropdown } from "../dropdown";
import type { Run } from "../ui";
import {
  Chips,
  CvLanguage,
  Empty,
  Field,
  Group,
  Notice,
  Section,
  Segments,
  Stepper,
  Switch,
  Toggle,
} from "./steps";

/* Setup steps 4 to 7 in the setup style, wired to the real settings. Each
   form keeps the id the footer submits, so Continue saves and moves on. */

export const setupFormId = "setup-form";
type Save = (patch: Partial<Settings>) => Promise<void> | void;

const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");

const modes: [WorkMode, string][] = [
  ["on-site", "On site"],
  ["hybrid", "Hybrid"],
  ["remote", "Remote"],
];
const regions = ["Ruhrgebiet", "Nordrhein-Westfalen", "Deutschland"];
const holidays: [string, string][] = [
  ["BW", "Baden-Württemberg"],
  ["BY", "Bayern"],
  ["BE", "Berlin"],
  ["BB", "Brandenburg"],
  ["HB", "Bremen"],
  ["HH", "Hamburg"],
  ["HE", "Hessen"],
  ["MV", "Mecklenburg-Vorpommern"],
  ["NI", "Niedersachsen"],
  ["NW", "Nordrhein-Westfalen"],
  ["RP", "Rheinland-Pfalz"],
  ["SL", "Saarland"],
  ["SN", "Sachsen"],
  ["ST", "Sachsen-Anhalt"],
  ["SH", "Schleswig-Holstein"],
  ["TH", "Thüringen"],
];

/* A number answer that can stay empty: forms then ask you instead. */
function NumberAnswer({
  title,
  note,
  value,
  fallback,
  min,
  max,
  step,
  unit,
  label,
  onChange,
}: {
  title: string;
  note: string;
  value: number | null;
  fallback: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  label: string;
  onChange: (value: number | null) => void;
}) {
  return (
    <div className="sp-row">
      <span>
        <strong>{title}</strong>
        <small>
          {value === null
            ? "Not set. Falcon asks you when a form needs it."
            : note}
        </small>
      </span>
      {value === null ? (
        <button
          type="button"
          className="sp-ghost sp-compact-action"
          aria-label={`Set ${label}`}
          onClick={() => onChange(fallback)}
        >
          <Plus size={14} /> Set
        </button>
      ) : (
        <span className="sp-range">
          <Stepper
            value={value}
            onChange={onChange}
            min={min}
            max={max}
            step={step}
            unit={unit}
            label={title}
          />
          <button
            type="button"
            className="sp-icon"
            aria-label={`Clear ${label}`}
            onClick={() => onChange(null)}
          >
            <X size={15} />
          </button>
        </span>
      )}
    </div>
  );
}

/* 4 · Application answers */
export function LiveAnswers({
  settings,
  onSave,
}: {
  settings: Settings;
  onSave: Save;
}) {
  const [answers, setAnswers] = useState<Answers>(settings.answers);
  const [cvLanguage, setCvLanguage] = useState(
    settings.profile.preferredLanguage,
  );
  const [extra, setExtra] = useState(() =>
    Object.entries(settings.answers.extra).map(([question, answer]) => ({
      question,
      answer,
    })),
  );
  const patch = (change: Partial<Answers>) =>
    setAnswers((current) => ({ ...current, ...change }));
  const later = answers.availability === "relative";

  return (
    <form
      id={setupFormId}
      className="sp-stack"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({
          profile: { ...settings.profile, preferredLanguage: cvLanguage },
          answers: {
            ...answers,
            availability: answers.availability || "immediate",
            relativeWeeks: later ? (answers.relativeWeeks ?? 4) : null,
            extra: Object.fromEntries(
              extra
                .filter(
                  ({ question, answer }) => question.trim() && answer.trim(),
                )
                .map(({ question, answer }) => [
                  question.trim(),
                  answer.trim(),
                ]),
            ),
          },
        });
      }}
    >
      <CvLanguage value={cvLanguage} onChange={setCvLanguage} />
      <div className="sp-row">
        <span>
          <strong>Start date</strong>
          <small>
            {later
              ? `${answers.relativeWeeks ?? 4} weeks after an offer`
              : "Available right away"}
          </small>
        </span>
        <Segments
          label="Start date"
          value={later ? "Weeks after an offer" : "Immediately"}
          options={["Immediately", "Weeks after an offer"] as const}
          onChange={(value) =>
            patch({
              availability: value === "Immediately" ? "immediate" : "relative",
              relativeWeeks:
                value === "Immediately" ? null : (answers.relativeWeeks ?? 4),
            })
          }
        />
      </div>
      {later && (
        <div className="sp-row sp-row-sub">
          <span>
            <strong>Weeks until you can start</strong>
          </span>
          <Stepper
            value={answers.relativeWeeks ?? 4}
            onChange={(relativeWeeks) => patch({ relativeWeeks })}
            min={1}
            max={26}
            unit="weeks"
            label="Weeks"
          />
        </div>
      )}
      <NumberAnswer
        title="Weekly hours"
        note="For student and part time roles"
        value={answers.weeklyHours}
        fallback={20}
        min={5}
        max={40}
        step={1}
        unit="hours"
        label="weekly hours"
        onChange={(weeklyHours) => patch({ weeklyHours })}
      />
      <NumberAnswer
        title="Yearly salary"
        note="Used for full time roles"
        value={answers.annualSalary}
        fallback={55000}
        min={20000}
        max={150000}
        step={1000}
        unit="€"
        label="yearly salary"
        onChange={(annualSalary) => patch({ annualSalary })}
      />
      <NumberAnswer
        title="Hourly rate"
        note="Used for Werkstudent roles"
        value={answers.hourlySalary}
        fallback={16}
        min={12}
        max={60}
        step={1}
        unit="€ per hour"
        label="hourly rate"
        onChange={(hourlySalary) => patch({ hourlySalary })}
      />
      <div className="sp-pair">
        <Field label="Enrollment" hint="For student roles that ask.">
          <input
            className="sp-input"
            value={answers.enrollment}
            placeholder="Enrolled, M.Sc. Data Science, TU Dortmund"
            onChange={(event) => patch({ enrollment: event.target.value })}
          />
        </Field>
        <Field
          label="Work authorization"
          hint="For forms that ask about your permit."
        >
          <input
            className="sp-input"
            value={answers.authorization}
            placeholder="Residence permit, work allowed in Germany"
            onChange={(event) => patch({ authorization: event.target.value })}
          />
        </Field>
      </div>
      {settings.profile.examples.length === 1 && (
        <div className="sp-row">
          <span>
            <strong>Questions that ask for a personal example</strong>
            <small>
              {answers.examples === "ask"
                ? "Falcon stops and asks you."
                : "Falcon uses your saved examples when one fits."}
            </small>
          </span>
          <Segments
            label="Personal examples"
            value={
              answers.examples === "ask"
                ? "Ask me each time"
                : "Use my examples"
            }
            options={["Ask me each time", "Use my examples"] as const}
            onChange={(value) =>
              patch({ examples: value === "Ask me each time" ? "ask" : "use" })
            }
          />
        </div>
      )}
      <Section
        title="More answers"
        note="Anything else forms often ask. Falcon matches them by meaning."
      >
        {extra.length > 0 && (
          <ul className="sp-list">
            {extra.map((item, index) => (
              <li key={index} className="sp-qa">
                <input
                  className="sp-input"
                  aria-label="Question"
                  placeholder="Question"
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
                  placeholder="Answer"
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
        )}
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
    </form>
  );
}

/* 7 · Search */
export function LiveSearch({
  settings,
  onSave,
}: {
  settings: Settings;
  onSave: Save;
}) {
  const [prefs, setPrefs] = useState<Preferences>(settings.preferences);
  const [holidayRegion, setHolidayRegion] = useState(settings.holidayRegion);
  const [newPlace, setNewPlace] = useState("");
  const [tried, setTried] = useState(false);
  const patch = (change: Partial<Preferences>) =>
    setPrefs((current) => ({ ...current, ...change }));
  const available = knownPlaces.filter(
    (name) => !prefs.places.some((place) => place.name === name),
  );
  const chosen = available.includes(newPlace) ? newPlace : available[0];
  const updatePlace = (index: number, change: Partial<Place>) =>
    patch({
      places: prefs.places.map((place, i) =>
        i === index ? { ...place, ...change } : place,
      ),
    });
  const minHours = prefs.hoursMin ?? 5;
  const maxHours = prefs.hoursMax ?? 40;

  return (
    <form
      id={setupFormId}
      className="sp-stack"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!prefs.occupations.length) return;
        void onSave({ preferences: prefs, holidayRegion });
      }}
    >
      {tried && !prefs.occupations.length && (
        <Notice tone="error" title="Add at least one occupation to continue" />
      )}
      <Group label="Occupations" hint="Falcon searches for each one.">
        <Chips
          label="Add an occupation"
          values={prefs.occupations}
          onChange={(occupations) => patch({ occupations })}
          placeholder="Add another"
          emptyPlaceholder="Type an occupation and press Enter"
        />
      </Group>

      <Group label="Opportunity types">
        <div className="sp-toggles">
          {opportunities.map((kind) => (
            <button
              type="button"
              key={kind}
              aria-pressed={prefs.opportunities.includes(kind)}
              onClick={() =>
                patch({
                  opportunities: prefs.opportunities.includes(kind)
                    ? prefs.opportunities.filter((item) => item !== kind)
                    : [...prefs.opportunities, kind],
                })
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
          on={prefs.opportunityRequired}
          onChange={(opportunityRequired) => patch({ opportunityRequired })}
        />
      </ul>

      <Section title="Places" note="Pick how you can work in each place.">
        {prefs.places.length ? (
          <ul className="sp-list">
            {prefs.places.map((place, index) => (
              <li key={place.name} className="sp-place">
                <span>
                  <strong>{place.name}</strong>
                  <small>{place.required ? "Required" : "Preferred"}</small>
                </span>
                <span className="sp-place-actions">
                  <span className="sp-toggles sp-toggles-small">
                    {modes.map(([mode, label]) => (
                      <button
                        type="button"
                        key={mode}
                        aria-pressed={place.modes.includes(mode)}
                        onClick={() =>
                          updatePlace(index, {
                            modes: place.modes.includes(mode)
                              ? place.modes.filter((item) => item !== mode)
                              : [...place.modes, mode],
                          })
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </span>
                  <span className="sp-switch-label">Required</span>
                  <Switch
                    on={place.required}
                    label={`Require ${place.name}`}
                    onChange={(required) => updatePlace(index, { required })}
                  />
                  <button
                    type="button"
                    className="sp-icon"
                    aria-label={`Remove ${place.name}`}
                    onClick={() =>
                      patch({
                        places: prefs.places.filter((_, i) => i !== index),
                      })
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
        {chosen && (
          <div className="sp-add-row">
            <Dropdown
              appearance="setup"
              label="Place"
              value={chosen}
              options={available}
              onChange={setNewPlace}
            />
            <button
              type="button"
              className="sp-ghost sp-compact-action"
              onClick={() =>
                patch({
                  places: [
                    ...prefs.places,
                    {
                      name: chosen,
                      kind: regions.includes(chosen)
                        ? "region"
                        : "municipality",
                      modes: ["on-site", "hybrid", "remote"],
                      required: false,
                    },
                  ],
                })
              }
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
              onChange={(value) =>
                patch({ hoursMin: Math.min(value, maxHours) })
              }
              min={1}
              max={40}
              unit="hours"
              label="Minimum hours"
            />
            <span>and</span>
            <Stepper
              value={maxHours}
              onChange={(value) =>
                patch({ hoursMax: Math.max(value, minHours) })
              }
              min={1}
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
            on={prefs.hoursRequired}
            onChange={(hoursRequired) =>
              patch({
                hoursRequired,
                hoursMin: prefs.hoursMin ?? minHours,
                hoursMax: prefs.hoursMax ?? maxHours,
              })
            }
          />
        </ul>
      </Section>

      <Group
        label="Dealbreakers"
        hint="Falcon filters out postings that ask for any of these."
      >
        <Chips
          label="Add a dealbreaker"
          values={prefs.dealbreakers}
          onChange={(dealbreakers) => patch({ dealbreakers })}
          placeholder="Add another"
          emptyPlaceholder="Such as shift work"
        />
      </Group>

      <div className="sp-row">
        <span>
          <strong>Search again every</strong>
          <small>Falcon keeps searching while it runs in the tray.</small>
        </span>
        <span className="sp-level sp-level-wide">
          <Dropdown
            appearance="setup"
            label="Search interval"
            value={String(prefs.intervalMinutes)}
            options={[
              { value: "30", label: "30 minutes" },
              { value: "60", label: "Hour" },
              { value: "120", label: "2 hours" },
              { value: "240", label: "4 hours" },
              ...(["30", "60", "120", "240"].includes(
                String(prefs.intervalMinutes),
              )
                ? []
                : [
                    {
                      value: String(prefs.intervalMinutes),
                      label: `${prefs.intervalMinutes} minutes`,
                    },
                  ]),
            ]}
            onChange={(value) => patch({ intervalMinutes: Number(value) })}
          />
        </span>
      </div>
      <div className="sp-row">
        <span>
          <strong>Public holidays</strong>
          <small>Follow up reminders skip these days.</small>
        </span>
        <span className="sp-level sp-level-wide">
          <Dropdown
            appearance="setup"
            label="Holiday region"
            value={holidayRegion}
            options={holidays.map(([value, label]) => ({ value, label }))}
            onChange={setHolidayRegion}
          />
        </span>
      </div>
    </form>
  );
}

/* 8 · Sources */
export function LiveSources({
  data,
  run,
  onSave,
}: {
  data: Snapshot;
  run: Run;
  onSave: Save;
}) {
  const [sources, setSources] = useState(data.settings.sources);
  const [token, setToken] = useState("");
  const [savingToken, setSavingToken] = useState(false);
  const [tried, setTried] = useState(false);
  const hasToken = data.connections.some(({ kind }) => kind === "apify");
  const paidOn = sources.some((source) => source.paid && source.enabled);
  const latest = data.searches[0];
  const update = (id: string, change: Partial<(typeof sources)[number]>) =>
    setSources(
      sources.map((source) =>
        source.id === id ? { ...source, ...change } : source,
      ),
    );
  const row = (source: (typeof sources)[number]) => {
    const progress = latest?.results.find((item) => item.source === source.id);
    return (
      <li key={source.id} className={cx(source.enabled && "is-on")}>
        <span>
          <strong>{source.label}</strong>
          <small>
            {source.paid ? "Through Apify · paid per result" : "Free"}
            {progress && ` · last search ${progress.count} postings`}
          </small>
        </span>
        <Switch
          on={source.enabled}
          onChange={(enabled) => update(source.id, { enabled })}
          label={source.label}
        />
        {source.enabled && source.paid && (
          <div className="sp-budget">
            <small>Results per run</small>
            <Stepper
              value={source.budget}
              onChange={(budget) => update(source.id, { budget })}
              min={0}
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

  return (
    <form
      id={setupFormId}
      className="sp-stack"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!sources.some((source) => source.enabled)) return;
        void onSave({ sources });
      }}
    >
      {tried && !sources.some((source) => source.enabled) && (
        <Notice tone="error" title="Turn on at least one source to continue" />
      )}
      <Section title="Free">
        <ul className="sp-list sp-sources">
          {sources.filter((source) => !source.paid).map(row)}
        </ul>
      </Section>
      <Section
        title="Paid through Apify"
        note="Each run costs a little per result. Falcon makes no paid calls until a token and a budget are set."
      >
        <ul className="sp-list sp-sources">
          {sources.filter((source) => source.paid).map(row)}
        </ul>
        {paidOn && !hasToken && (
          <div className="sp-token-row" data-own-enter>
            <KeyRound size={16} aria-hidden="true" />
            <input
              className="sp-input"
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Apify token"
              aria-label="Apify token"
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
            />
            <button
              type="button"
              className="sp-primary sp-small"
              disabled={!token.trim() || savingToken}
              onClick={async () => {
                setSavingToken(true);
                const saved = await run({
                  type: "connection",
                  kind: "apify",
                  label: "Apify",
                  secret: token.trim(),
                });
                if (saved) setToken("");
                setSavingToken(false);
              }}
            >
              {savingToken && <RefreshCw size={14} className="sp-spin" />}
              Save token
            </button>
          </div>
        )}
        {paidOn && hasToken && (
          <p className="sp-legend">
            <Check size={13} /> Apify token saved in your system’s secret store.
          </p>
        )}
      </Section>
    </form>
  );
}

/* 9 · Inbox */
export function LiveInbox({ data, run }: { data: Snapshot; run: Run }) {
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const inboxes = data.connections.filter(({ kind }) => kind === "gmail");
  const connected = inboxes.length > 0;
  const view = waiting
    ? [
        "is-checking",
        "Waiting for Google",
        "Finish the sign in in your browser.",
      ]
    : connected
      ? [
          "is-ready",
          "Gmail is connected",
          "Read only. Falcon checks for replies every hour.",
        ]
      : failed
        ? [
            "is-missing",
            "Google did not connect the inbox",
            "Check the client ID and secret, then try again.",
          ]
        : [
            "is-idle",
            "Let Falcon read replies",
            "Falcon matches receipts, rejections and interview invitations to your applications. It never sends mail.",
          ];

  async function connect() {
    setWaiting(true);
    setFailed(false);
    const ok = await run({
      type: "gmail-connect",
      clientId: clientId.trim(),
      clientSecret: secret.trim(),
    });
    setWaiting(false);
    setFailed(!ok);
    if (ok) {
      setClientId("");
      setSecret("");
    }
  }

  return (
    <div className="sp-stack">
      <div className="sp-stack sp-center">
        <div className={cx("sp-signal", view[0])}>
          <span className="sp-signal-orb">
            {waiting ? (
              <RefreshCw size={20} className="sp-spin" />
            ) : connected ? (
              <Check size={22} strokeWidth={2.6} />
            ) : failed ? (
              <X size={20} />
            ) : (
              <Mail size={21} />
            )}
          </span>
          <strong>{view[1]}</strong>
          <small>{view[2]}</small>
        </div>
      </div>
      {connected ? (
        <ul className="sp-list">
          {inboxes.map((inbox) => (
            <li key={inbox.id}>
              <span>
                <strong>{inbox.label}</strong>
                <small>Read only Gmail</small>
              </span>
              <button
                type="button"
                className="sp-ghost sp-compact-action"
                onClick={() => void run({ type: "disconnect", id: inbox.id })}
              >
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Section
          title="Google sign in"
          note="Falcon uses your own Google desktop app for read only access."
        >
          <div className="sp-pair" data-own-enter>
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
          <div className="sp-actions sp-actions-start">
            <button
              type="button"
              className="sp-primary sp-small"
              disabled={!clientId.trim() || !secret.trim() || waiting}
              onClick={() => void connect()}
            >
              <Mail size={15} />
              {failed ? "Try again" : "Connect Gmail"}
            </button>
          </div>
        </Section>
      )}
    </div>
  );
}
