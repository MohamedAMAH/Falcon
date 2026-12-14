import { useEffect, useState } from "react";
import { ONBOARDING_COMPLETE } from "../../shared/types";
import {
  Check,
  ExternalLink,
  Mail,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type {
  Answers,
  Command,
  Preferences,
  Settings,
  Snapshot,
} from "../../shared/types";
import {
  fieldFor,
  fieldGroups,
  normalizeFields,
  occupationSearchTerms,
} from "../../shared/occupations";
import { gmailApiDisabledMessage } from "../../shared/gmail-activity";
import { recommendedSourceBudgets } from "../../shared/source-budgets";
import { isEmployer } from "../../shared/employers";
import { useSetupDraft, useSetupSecret } from "./setup-draft";
import type { Run } from "../ui";
import {
  AmountChoices,
  Choices,
  CredentialInput,
  KeyWithTest,
  MultiChoices,
  Notice,
  OpportunityChoices,
  PlaceRanking,
  Question,
  Section,
  YesNo,
} from "./steps";

/* Setup forms in the setup style, wired to the real settings. Each
   form keeps the id the footer submits, so Continue saves and moves on. */

export const setupFormId = "setup-form";

/* How often Falcon searches: common waits, or "Other" for any number of
   hours or days. An older value that is not whole hours stays as its own
   answer. */
const intervalPresets = [
  { value: 30, label: "Every 30 minutes" },
  { value: 60, label: "Every hour" },
  { value: 120, label: "Every 2 hours" },
  { value: 1440, label: "Once a day" },
];
const DAY = 1440;
function IntervalChoices({
  value,
  onChange,
}: {
  value: number;
  onChange: (minutes: number) => void;
}) {
  const preset = intervalPresets.some((option) => option.value === value);
  const wholeHours = value % 60 === 0;
  const [other, setOther] = useState(!preset && wholeHours);
  const [unit, setUnit] = useState<"hours" | "days">(
    value % DAY === 0 && value > DAY ? "days" : "hours",
  );
  const amount = unit === "days" ? value / DAY : value / 60;
  const [typed, setTyped] = useState(
    Number.isInteger(amount) ? String(amount) : "",
  );
  const max = unit === "days" ? 30 : 72;
  const minutes = (count: number, as: "hours" | "days") =>
    count * (as === "days" ? DAY : 60);
  const current = other
    ? "other"
    : preset || !wholeHours
      ? String(value)
      : "other";
  return (
    <>
      <Choices
        label="Search interval"
        value={current}
        options={[
          ...intervalPresets.map((option) => ({
            value: String(option.value),
            label: option.label,
          })),
          ...(!preset && !wholeHours
            ? [{ value: String(value), label: `Every ${value} minutes` }]
            : []),
          { value: "other", label: "Other" },
        ]}
        onChange={(answer) => {
          if (answer === "other") {
            // Start somewhere the presets do not already cover.
            let count = Number(typed) || 3;
            if (
              intervalPresets.some(
                (option) => option.value === minutes(count, unit),
              )
            )
              count = unit === "days" ? 2 : 3;
            setTyped(String(count));
            setOther(true);
            onChange(minutes(Math.min(count, max), unit));
            return;
          }
          setOther(false);
          onChange(Number(answer));
        }}
      />
      {/* Always mounted, so it slides open and closed */}
      <div
        className={`sp-collapse sp-interval-other${current === "other" ? " is-open" : ""}`}
        inert={current !== "other"}
      >
        <div className="sp-collapse-body">
          <span className="sp-amount">
            Every
            <input
              className="sp-input sp-input-amount sp-input-interval"
              type="text"
              inputMode="numeric"
              maxLength={2}
              aria-label={`Search every so many ${unit}`}
              value={typed}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, "");
                setTyped(digits);
                const count = Number(digits);
                if (count >= 1 && count <= max) onChange(minutes(count, unit));
              }}
              onBlur={() => {
                const count = Math.min(max, Math.max(1, Number(typed) || 1));
                setTyped(String(count));
                onChange(minutes(count, unit));
              }}
            />
            <Choices
              label="Unit"
              layout="small"
              options={[
                { value: "hours", label: "Hours" },
                { value: "days", label: "Days" },
              ]}
              value={unit}
              onChange={(next) => {
                const count = Math.min(
                  next === "days" ? 30 : 72,
                  Math.max(1, Number(typed) || 1),
                );
                setUnit(next);
                setTyped(String(count));
                onChange(minutes(count, next));
              }}
            />
          </span>
        </div>
      </div>
    </>
  );
}

/* One plain sentence per job source */
const sourceNotes: Record<string, string> = {
  arbeitnow: "Startups and tech, often English-friendly.",
  ba: "The Federal Employment Agency. Official listings in every industry.",
  xing: "The German professional network. Strong for German-speaking roles.",
  stellenwerk:
    "University job boards: working student jobs, internships and graduate roles.",
  linkedin: "The biggest pool of international and English-speaking roles.",
  indeed: "Broad coverage, including smaller companies.",
  stepstone: "Germany's largest job board. Many corporate and mid-size roles.",
};
type Save = (patch: Partial<Settings>) => Promise<void> | void;

const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");

/* Application answers */
export function LiveAnswers({
  data,
  run,
  onSave,
  onDirtyChange,
}: {
  data: Snapshot;
  run: Run;
  onSave: Save;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { settings, setupDrafts } = data;
  const inSetup = settings.step < ONBOARDING_COMPLETE;
  const [{ values: answers, extras: extra }, update] = useSetupDraft(
    "answers",
    (inSetup ? setupDrafts?.answers : undefined) ?? {
      values: settings.answers,
      extras: Object.entries(settings.answers.extra).map(
        ([question, answer]) => ({ question, answer }),
      ),
    },
    inSetup ? run : null,
  );
  const patch = (change: Partial<Answers>) =>
    update((current) => ({
      ...current,
      values: { ...current.values, ...change },
    }));
  const setExtra = (extras: typeof extra) =>
    update((current) => ({ ...current, extras }));
  const later = answers.availability === "relative";
  const weeks = answers.relativeWeeks ?? 4;
  const values: Answers = {
    ...answers,
    useAdvertisedHourlyPay: answers.useAdvertisedHourlyPay ?? true,
    useAdvertisedAnnualPay: answers.useAdvertisedAnnualPay ?? true,
    ...(inSetup && {
      hourlySalary: answers.hourlySalary ?? 14,
      annualSalary: answers.annualSalary ?? 46000,
    }),
    availability: answers.availability || "immediate",
    relativeWeeks: later ? weeks : null,
    extra: Object.fromEntries(
      extra
        .filter(({ question, answer }) => question.trim() && answer.trim())
        .map(({ question, answer }) => [question.trim(), answer.trim()]),
    ),
  };
  const savedAnswers = {
    ...settings.answers,
    useAdvertisedHourlyPay: settings.answers.useAdvertisedHourlyPay ?? true,
    useAdvertisedAnnualPay: settings.answers.useAdvertisedAnnualPay ?? true,
    availability: settings.answers.availability || "immediate",
    relativeWeeks:
      settings.answers.availability === "relative"
        ? (settings.answers.relativeWeeks ?? 4)
        : null,
  };
  const dirty = JSON.stringify(values) !== JSON.stringify(savedAnswers);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  return (
    <form
      id={setupFormId}
      className="sp-stack"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({ answers: values });
      }}
    >
      <Question
        title="When can you start?"
        hint="Forms that ask for a start date get this answer."
      >
        <AmountChoices
          label="Start date"
          presets={[2, 4, 12]}
          value={later ? weeks : null}
          none="Right away"
          fallback={6}
          format={(weeks) =>
            weeks === 4
              ? "In a month"
              : weeks === 12
                ? "In 3 months"
                : `In ${weeks} weeks`
          }
          unit="weeks from now"
          min={1}
          max={26}
          onChange={(relativeWeeks) =>
            patch(
              relativeWeeks === null
                ? { availability: "immediate", relativeWeeks: null }
                : { availability: "relative", relativeWeeks },
            )
          }
        />
      </Question>
      <Question
        title="What hourly rate do you ask for?"
        hint="For working student and part-time jobs. Gross pay in euros."
      >
        <AmountChoices
          label="Hourly rate"
          presets={[14, 16, 18, 20, 22]}
          value={values.hourlySalary}
          none={inSetup ? undefined : "Ask me"}
          fallback={16}
          format={(rate) => `€${rate}`}
          unit="€ per hour"
          min={12}
          max={60}
          onChange={(hourlySalary) => patch({ hourlySalary })}
        />
        <Question
          title="Use the advertised hourly rate?"
          hint="If the advertised minimum meets your rate, Falcon uses the middle of the range when asked."
        >
          <YesNo
            label="Use the advertised hourly rate"
            value={values.useAdvertisedHourlyPay ?? true}
            onChange={(useAdvertisedHourlyPay) =>
              patch({ useAdvertisedHourlyPay })
            }
          />
        </Question>
      </Question>
      <Question
        title="What yearly salary do you ask for?"
        hint="For full-time jobs. Gross pay in euros."
      >
        <AmountChoices
          label="Yearly salary"
          presets={[46000, 50000, 55000, 60000]}
          value={values.annualSalary}
          none={inSetup ? undefined : "Ask me"}
          fallback={50000}
          format={(salary) => `€${salary.toLocaleString("en-GB")}`}
          unit="€ per year"
          min={20000}
          max={150000}
          onChange={(annualSalary) => patch({ annualSalary })}
        />
        <Question
          title="Use the advertised yearly salary?"
          hint="If the advertised minimum meets your salary, Falcon uses the middle of the range when asked."
        >
          <YesNo
            label="Use the advertised yearly salary"
            value={values.useAdvertisedAnnualPay ?? true}
            onChange={(useAdvertisedAnnualPay) =>
              patch({ useAdvertisedAnnualPay })
            }
          />
        </Question>
      </Question>
      {settings.profile.examples.length === 1 && (
        <Question
          title="When a form asks for a personal example?"
          hint="Falcon can use your saved examples, or stop and ask you."
        >
          <Choices
            label="Personal examples"
            options={[
              { value: "use", label: "Use my examples" },
              { value: "ask", label: "Ask me each time" },
            ]}
            value={answers.examples}
            onChange={(examples) => patch({ examples })}
          />
        </Question>
      )}
      <Question
        title="Anything else forms often ask?"
        hint="Add a question and your answer. Falcon matches them by meaning."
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
      </Question>
    </form>
  );
}

/* 7 · Search */
export function LiveSearch({
  data,
  run,
  onSave,
  onDirtyChange,
}: {
  data: Snapshot;
  run: Run;
  onSave: Save;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const inSetup = data.settings.step < ONBOARDING_COMPLETE;
  const [{ preferences: prefs }, update] = useSetupDraft(
    "search",
    (inSetup ? data.setupDrafts?.search : undefined) ?? {
      preferences: data.settings.preferences,
    },
    inSetup ? run : null,
  );
  const [tried, setTried] = useState(false);
  const fields = normalizeFields(prefs.occupations);
  const secondaryFields = normalizeFields(prefs.secondaryOccupations ?? []);
  const dismissed = new Map<string, number>();
  for (const { decision } of data.jobs) {
    const occupation = decision?.assessment?.occupation;
    if (
      decision?.method === "user" &&
      decision.verdict === "Filtered out" &&
      (!decision.feedback || ["Wrong specialty", "Too much consulting"].includes(decision.feedback)) &&
      occupation &&
      !fields.includes(occupation) &&
      !prefs.avoidOccupations?.includes(occupation)
    )
      dismissed.set(occupation, (dismissed.get(occupation) ?? 0) + 1);
  }
  const suggestions = [...dismissed].filter(
    ([id, count]) => count >= 3 && fieldFor(id),
  );
  const preferences = {
    ...data.settings.preferences,
    occupations: fields,
    secondaryOccupations: prefs.secondaryOccupations === undefined ? undefined : secondaryFields,
    strictLocation: prefs.strictLocation,
    preferEarlyCareer: prefs.preferEarlyCareer,
    avoidOccupations: prefs.avoidOccupations,
    opportunities: prefs.opportunities,
    places: prefs.places,
  };
  const dirty =
    JSON.stringify(preferences) !== JSON.stringify(data.settings.preferences);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  const patch = (change: Partial<Preferences>) =>
    update((current) => ({
      ...current,
      preferences: { ...current.preferences, ...change },
    }));

  return (
    <form
      id={setupFormId}
      className="sp-stack"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!fields.length) return;
        void onSave({ preferences });
      }}
    >
      {tried && !fields.length && (
        <Notice
          tone="error"
          title={
            inSetup
              ? "Choose at least one field to continue"
              : "Choose at least one field to save your preferences"
          }
        />
      )}
      <Question
        title="What work do you want to find?"
        hint={`Choose individual specialties. ${fields.length} selected with ${occupationSearchTerms(fields).length} search phrases before source limits.`}
      >
        {fieldGroups.map((group) => (
          <details
            data-own-enter
            key={group.id}
            open={
              group.fields.some(({ id }) => fields.includes(id)) || undefined
            }
          >
            <summary>{group.label}</summary>
            <MultiChoices
              label={group.label}
              layout="grid"
              options={group.fields.map(({ id, label, hint }) => ({
                value: id,
                label,
                hint,
              }))}
              values={fields.filter((id) =>
                group.fields.some((item) => item.id === id),
              )}
              onChange={(chosen) =>
                patch({
                  occupations: [
                    ...fields.filter(
                      (id) => !group.fields.some((item) => item.id === id),
                    ),
                    ...chosen,
                  ],
                  avoidOccupations: prefs.avoidOccupations?.filter(
                    (id) => !chosen.includes(id),
                  ),
                  secondaryOccupations: prefs.secondaryOccupations?.filter(
                    (id) => !chosen.includes(id),
                  ),
                })
              }
            />
          </details>
        ))}
      </Question>
      <details data-own-enter>
        <summary>Secondary specialties</summary>
        <Question
          title="What other work would you consider?"
          hint="Falcon recognizes these specialties in jobs it collects. Primary specialties drive search queries."
        >
          <MultiChoices
            label="Secondary specialties"
            layout="grid"
            options={fieldGroups.flatMap(({ fields: options }) => options)
              .filter(({ id }) => !fields.includes(id) && !prefs.avoidOccupations?.includes(id))
              .map(({ id, label, hint }) => ({ value: id, label, hint }))}
            values={secondaryFields}
            onChange={(secondaryOccupations) => patch({ secondaryOccupations })}
          />
        </Question>
      </details>
      {suggestions.map(([id, count]) => (
        <button
          type="button"
          className="db-button"
          key={id}
          onClick={() =>
            patch({ avoidOccupations: [...(prefs.avoidOccupations ?? []), id] })
          }
        >
          Deprioritize {fieldFor(id)?.label} · {count} postings you excluded
        </button>
      ))}
      <details data-own-enter>
        <summary>Work to avoid</summary>
        <Question
          title="Which work should Falcon deprioritize?"
          hint="Applies to the main responsibilities. A developer at a consultancy can still be a direct match."
        >
          <MultiChoices
            label="Work to avoid"
            layout="grid"
            options={fieldGroups
              .flatMap((group) => group.fields)
              .filter(({ id }) => !fields.includes(id))
              .map(({ id, label, hint }) => ({ value: id, label, hint }))}
            values={prefs.avoidOccupations ?? []}
            onChange={(avoidOccupations) => patch({
              avoidOccupations,
              secondaryOccupations: prefs.secondaryOccupations?.filter((id) => !avoidOccupations.includes(id)),
            })}
          />
        </Question>
      </details>

      <OpportunityChoices
        selected={prefs.opportunities}
        onChange={(opportunities) => patch({ opportunities })}
      />

      <PlaceRanking
        places={prefs.places}
        onChange={(places) => patch({ places })}
      />
      <label>
        <input type="checkbox" checked={!!prefs.strictLocation}
          onChange={(event) => patch({ strictLocation: event.currentTarget.checked })} />
        Keep recommendations within my selected locations and work arrangements
      </label>
      <label>
        <input type="checkbox" checked={!!prefs.preferEarlyCareer}
          onChange={(event) => patch({ preferEarlyCareer: event.currentTarget.checked })} />
        Deprioritize postings with explicitly senior titles
      </label>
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
  const [sources, setSources] = useSetupDraft(
    "sources",
    data.setupDrafts?.sources ?? data.settings.sources,
    run,
  );
  const [token, setToken] = useSetupSecret("apify", run);
  const [intervalMinutes, setIntervalMinutes] = useState(
    data.settings.preferences.intervalMinutes,
  );
  const [tried, setTried] = useState(false);
  const hasToken = data.connections.some(({ kind }) => kind === "apify");
  const paidOn = sources.some((source) => source.paid && source.enabled);
  const needsApifyToken = paidOn && !hasToken;
  const latest = data.searches[0];
  const name = (source: (typeof sources)[number]) =>
    source.label.replace(/ through Apify$/, "");
  type Group = "paid" | "free" | "employers";
  const belongsTo = (source: (typeof sources)[number], group: Group) =>
    isEmployer(source.id)
      ? group === "employers"
      : source.paid
        ? group === "paid"
        : group === "free";
  const choose = (group: Group, ids: string[]) =>
    setSources((current) =>
      current.map((source) => {
        if (!belongsTo(source, group)) return source;
        const enabled = ids.includes(source.id);
        return {
          ...source,
          enabled,
          budget:
            enabled && source.paid && source.budget === 0
              ? (recommendedSourceBudgets[source.id] ?? 0)
              : source.budget,
        };
      }),
    );
  const group = (kind: Group, label: string) => {
    const list = sources.filter((source) => belongsTo(source, kind));
    return (
      <MultiChoices
        label={label}
        layout="grid"
        options={list.map((source) => {
          const progress = latest?.results.find(
            (item) => item.source === source.id,
          );
          return {
            value: source.id,
            label: name(source),
            hint:
              (sourceNotes[source.id] ?? "") +
              (progress ? ` Last search: ${progress.count} postings.` : ""),
          };
        })}
        values={list.filter((source) => source.enabled).map(({ id }) => id)}
        onChange={(ids) => choose(kind, ids)}
      />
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
        void onSave({
          sources,
          preferences: { ...data.settings.preferences, intervalMinutes },
        });
      }}
    >
      {tried && !sources.some((source) => source.enabled) && (
        <Notice tone="error" title="Turn on at least one source to continue" />
      )}
      <Question
        title="Which free sources should Falcon use?"
        hint="They work right away. No account needed."
      >
        {group("free", "Free sources")}
      </Question>
      <Question
        title="Which employers should Falcon watch?"
        hint="Falcon checks their careers sites and keeps their postings from anywhere in Germany."
      >
        {group("employers", "Favorite employers")}
      </Question>
      <Question
        title="Which big job boards should Falcon add?"
        hint="These run through Apify, which charges a little per result. Falcon makes no paid calls until you add a token."
      >
        {group("paid", "Paid sources")}
        {/* Paid extras slide open under the boards, like the rest of setup */}
        <div className="sp-paid-extras">
          {sources
            .filter((source) => source.paid)
            .map((source) => (
              <div
                key={source.id}
                className={cx("sp-collapse", source.enabled && "is-open")}
                inert={!source.enabled}
              >
                <div className="sp-collapse-body">
                  <div className="sp-q-part sp-paid-part">
                    <small>
                      {name(source)}: results per search
                      {recommendedSourceBudgets[source.id] &&
                        `. ${recommendedSourceBudgets[source.id]} is a good start.`}
                    </small>
                    <Choices
                      label={`${name(source)} results per search`}
                      layout="compact"
                      options={[
                        ...new Set([10, 20, 30, 50, 100, source.budget]),
                      ]
                        .filter((amount) => amount > 0)
                        .sort((a, b) => a - b)
                        .map((amount) => ({
                          value: amount,
                          label: String(amount),
                        }))}
                      value={source.budget}
                      onChange={(budget) =>
                        setSources((current) =>
                          current.map((item) =>
                            item.id === source.id ? { ...item, budget } : item,
                          ),
                        )
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          <div
            className={cx("sp-collapse", needsApifyToken && "is-open")}
            inert={!needsApifyToken}
          >
            <div className="sp-collapse-body">
              <div className="sp-q-part sp-paid-part" data-own-enter>
                <KeyWithTest
                  label="Apify token"
                  placeholder="Paste your Apify token"
                  value={token}
                  onChange={setToken}
                  onTest={async (secret) => {
                    const accepted = await run({
                      type: "test-apify-token",
                      secret,
                    });
                    if (accepted) setToken("");
                    return accepted;
                  }}
                />
                <small>Falcon saves it once Apify accepts it.</small>
              </div>
            </div>
          </div>
          <div
            className={cx("sp-collapse", paidOn && hasToken && "is-open")}
            inert={!(paidOn && hasToken)}
          >
            <div className="sp-collapse-body">
              <p className="sp-legend sp-paid-part">
                <Check size={13} /> Apify accepted your token. It is saved in
                your system’s secret store.
              </p>
            </div>
          </div>
        </div>
      </Question>
      <Question
        title="How often should Falcon search?"
        hint="The wait starts when a search finishes. Paid sources spend their results on every search."
      >
        <IntervalChoices
          value={intervalMinutes}
          onChange={setIntervalMinutes}
        />
      </Question>
    </form>
  );
}

/* 9 · Inbox */
function lastCheck(data: Snapshot, label: string) {
  const entry = data.activity.find(({ message }) =>
    message.toLowerCase().includes(label.toLowerCase()),
  );
  if (!entry) return null;
  const when = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(entry.at));
  const text = entry.message
    .replace(label, "")
    .replace(/^\s*could not be checked\.\s*/i, "")
    .trim();
  return { error: entry.error, when, text };
}

export function LiveInbox({
  data,
  run,
  error = "",
}: {
  data: Snapshot;
  run: Run;
  error?: string;
}) {
  const [clientId, setClientId] = useSetupDraft(
    "gmailClientId",
    data.setupDrafts?.gmailClientId ?? "",
    run,
  );
  const [secret, setSecret] = useSetupSecret("gmail", run);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const inboxes = data.connections.filter(({ kind }) => kind === "gmail");
  const connected = inboxes.some((inbox) => !inbox.gmailReconnectReason);
  const needsReconnect = inboxes.some((inbox) => inbox.gmailReconnectReason);
  const apiDisabled = failed && error === gmailApiDisabledMessage;
  const apiRecoveryLabel = clientId.trim()
    ? "Open Gmail API for this client"
    : "Open Gmail API settings";
  const view = waiting
    ? [
        "is-checking",
        "Waiting for Google",
        "Finish the sign in in the browser window Falcon opened. Falcon waits up to three minutes.",
      ]
    : failed
      ? [
          "is-missing",
          apiDisabled ? "The Gmail API is disabled" : "Gmail could not connect",
          apiDisabled
            ? "Open the Gmail API page, confirm the project, and click Enable. Then try again here."
            : error || "Check the steps below, then try again.",
        ]
      : connected
        ? [
            "is-ready",
            "Gmail is connected",
            "Read only. Falcon checks for replies every hour.",
          ]
        : needsReconnect
          ? [
              "is-missing",
              "Reconnect needed",
              "Reconnect Gmail to resume checking for replies.",
            ]
          : [
              "is-idle",
              "Let Falcon read replies",
              "Falcon matches receipts, rejections and interview invitations to your applications. It never sends, deletes or changes mail.",
            ];

  async function connect(id?: string) {
    setWaiting(true);
    setFailed(false);
    const ok = await run(
      id
        ? { type: "gmail-reconnect", id }
        : {
            type: "gmail-connect",
            clientId: clientId.trim(),
            clientSecret: secret.trim(),
          },
    );
    setWaiting(false);
    setFailed(!ok);
    if (ok && !id) {
      setClientId(() => "");
      setSecret("");
    }
  }

  return (
    <div className="sp-stack">
      <div className="sp-stack sp-center">
        <div className={cx("sp-signal", view[0])} role="status">
          <span className="sp-signal-orb">
            {waiting ? (
              <RefreshCw size={20} className="sp-spin" />
            ) : failed || (!connected && needsReconnect) ? (
              <X size={20} />
            ) : connected ? (
              <Check size={22} strokeWidth={2.6} />
            ) : (
              <Mail size={21} />
            )}
          </span>
          <strong>{view[1]}</strong>
          {view[2] && <small>{view[2]}</small>}
        </div>
        {apiDisabled && (
          <button
            type="button"
            className="sp-ghost sp-compact-action"
            onClick={() =>
              void run({ type: "open-gmail-setup", page: "api", clientId })
            }
          >
            {apiRecoveryLabel}
            <ExternalLink size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {inboxes.length > 0 && (
        <ul className="sp-list">
          {inboxes.map((inbox) => {
            const check = lastCheck(data, inbox.label);
            return (
              <li key={inbox.id}>
                <span>
                  <strong>{inbox.label}</strong>
                  <small>
                    {inbox.gmailReconnectReason
                      ? "Reconnect needed"
                      : "Read only Gmail. Checked every hour."}
                  </small>
                  {inbox.gmailReconnectReason && (
                    <small className="sp-inbox-error">
                      {inbox.gmailReconnectReason}
                    </small>
                  )}
                  {!inbox.gmailReconnectReason && check?.error && (
                    <small className="sp-inbox-error">
                      Last check failed · {check.when}. {check.text}
                    </small>
                  )}
                </span>
                <div className="sp-language-actions">
                  {inbox.gmailReconnectReason && (
                    <button
                      type="button"
                      className="sp-ghost sp-compact-action"
                      disabled={waiting}
                      onClick={() => void connect(inbox.id)}
                    >
                      Reconnect
                    </button>
                  )}
                  <button
                    type="button"
                    className="sp-ghost sp-compact-action"
                    disabled={waiting}
                    onClick={() =>
                      void run({ type: "disconnect", id: inbox.id })
                    }
                  >
                    Disconnect
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!connected && (
        <Section
          title="Connect Gmail"
          note="Google’s Personal mode makes a sign-in that works only for your own account. No publishing, test users or verification."
        >
          <div className="sp-gmail-guide">
            <ol>
              <li>
                <strong>Open Google Cloud.</strong> Sign in with the Gmail
                account Falcon should read. The page{" "}
                <strong>Personal mode onboarding</strong> opens.
                <div className="sp-gmail-guide-actions">
                  <GmailSetupLink run={run} page="personal">
                    Open Google Cloud
                  </GmailSetupLink>
                </div>
              </li>
              <li>
                <strong>Fill in the form.</strong>
                <ul>
                  <li>
                    <strong>Select Project:</strong> leave{" "}
                    <strong>Create a new project</strong>. Google names it{" "}
                    <strong>personal-mode-app</strong>.
                  </li>
                  <li>
                    <strong>Application type:</strong> leave{" "}
                    <strong>Desktop app</strong>.
                  </li>
                  <li>
                    <strong>Name:</strong> replace{" "}
                    <strong>personal-mode-app</strong> with{" "}
                    <strong>Falcon</strong>.
                  </li>
                  <li>
                    Leave{" "}
                    <strong>Use this client for an AI-powered agent</strong>{" "}
                    unticked.
                  </li>
                  <li>
                    Tick{" "}
                    <strong>
                      I agree to the Google API Services: User Data Policy
                    </strong>{" "}
                    and click <strong>Continue</strong>.
                  </li>
                </ul>
              </li>
              <li>
                <strong>Copy both values.</strong> In{" "}
                <strong>OAuth client created</strong>, use the copy buttons next
                to <strong>Client ID</strong> and <strong>Client secret</strong>{" "}
                and paste them below. Click <strong>OK</strong> only after that:
                the secret is not shown again.
              </li>
              <li>
                <strong>Connect.</strong> Click <strong>Connect Gmail</strong>,
                choose the same Google account and click <strong>Allow</strong>.
              </li>
            </ol>
          </div>
          <div className="sp-pair" data-own-enter>
            <CredentialInput
              label="Client ID"
              showLabel
              value={clientId}
              onChange={(value) => setClientId(() => value)}
              placeholder="…apps.googleusercontent.com"
            />
            <CredentialInput
              label="Client secret"
              showLabel
              value={secret}
              onChange={setSecret}
            />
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

function GmailSetupLink({
  run,
  page,
  children,
}: {
  run: Run;
  page: Extract<Command, { type: "open-gmail-setup" }>["page"];
  children: string;
}) {
  return (
    <button
      type="button"
      className="sp-ghost sp-compact-action"
      onClick={() => void run({ type: "open-gmail-setup", page })}
    >
      {children}
      <ExternalLink size={14} aria-hidden="true" />
    </button>
  );
}
