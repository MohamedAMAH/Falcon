import { useEffect, useState } from "react";
import { ONBOARDING_COMPLETE } from "../../shared/types";
import {
  Check,
  ExternalLink,
  KeyRound,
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
import { Dropdown } from "../dropdown";
import { normalizeFields } from "../../shared/occupations";
import { gmailApiDisabledMessage } from "../../shared/gmail-activity";
import { setupApplying } from "../../shared/setup-cv";
import { recommendedSourceBudgets } from "../../shared/source-budgets";
import { FieldPicker } from "../occupation-picker";
import { useSetupDraft, useSetupSecret } from "../setup-draft";
import { SaveActions, SaveButton, type Run } from "../ui";
import {
  CredentialInput,
  CvLanguage,
  fullTimePayTitle,
  Group,
  Notice,
  OpportunityChoices,
  PlaceRanking,
  Section,
  Segments,
  SourceBudget,
  Stepper,
  startDateOptions,
  Switch,
  weekUnit,
  workingStudentPayTitle,
} from "./steps";

/* Setup forms in the setup style, wired to the real settings. Each
   form keeps the id the footer submits, so Continue saves and moves on. */

export const setupFormId = "setup-form";
type Save = (patch: Partial<Settings>) => Promise<void> | void;

const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");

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
  clearable,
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
  clearable: boolean;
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
          {clearable && (
            <button
              type="button"
              className="sp-icon"
              aria-label={`Clear ${label}`}
              onClick={() => onChange(null)}
            >
              <X size={15} />
            </button>
          )}
        </span>
      )}
    </div>
  );
}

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
  const { profile } = settings;
  const tailored =
    setupApplying(profile, setupDrafts?.applying).mode === "tailored";
  const [{ values: answers, cvLanguage, extras: extra }, update] =
    useSetupDraft(
      "answers",
      (inSetup ? setupDrafts?.answers : undefined) ?? {
        values: settings.answers,
        cvLanguage: settings.profile.preferredLanguage,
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
        void onSave({
          ...(inSetup &&
            tailored && {
              profile: { ...profile, preferredLanguage: cvLanguage },
            }),
          answers: values,
        });
      }}
    >
      {inSetup && tailored && (
        <CvLanguage
          value={cvLanguage}
          onChange={(cvLanguage) =>
            update((current) => ({ ...current, cvLanguage }))
          }
        />
      )}
      <div className="sp-row">
        <span>
          <strong>Start date</strong>
          <small>
            {later
              ? `Available in ${weeks} ${weekUnit(weeks)}`
              : "Available right away"}
          </small>
        </span>
        <Segments
          label="Start date"
          value={later ? "Start later" : "Immediately"}
          options={startDateOptions}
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
            <strong>Time until you can start</strong>
          </span>
          <Stepper
            value={weeks}
            onChange={(relativeWeeks) => patch({ relativeWeeks })}
            min={1}
            max={26}
            unit={weekUnit(weeks)}
            label="Weeks"
          />
        </div>
      )}
      <Section title={workingStudentPayTitle}>
        <NumberAnswer
          title="Hourly rate"
          note="Gross hourly pay in euros."
          value={values.hourlySalary}
          fallback={16}
          min={12}
          max={60}
          step={1}
          unit="€ per hour"
          label="hourly rate"
          clearable={!inSetup}
          onChange={(hourlySalary) => patch({ hourlySalary })}
        />
      </Section>
      <Section title={fullTimePayTitle}>
        <NumberAnswer
          title="Yearly salary"
          note="Gross annual pay in euros."
          value={values.annualSalary}
          fallback={55000}
          min={20000}
          max={150000}
          step={1000}
          unit="€"
          label="yearly salary"
          clearable={!inSetup}
          onChange={(annualSalary) => patch({ annualSalary })}
        />
      </Section>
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
  const [{ preferences: prefs, pendingPlace }, update] = useSetupDraft(
    "search",
    (inSetup ? data.setupDrafts?.search : undefined) ?? {
      preferences: data.settings.preferences,
    },
    inSetup ? run : null,
  );
  const [tried, setTried] = useState(false);
  const fields = normalizeFields(prefs.occupations);
  const dirty =
    JSON.stringify(prefs) !== JSON.stringify(data.settings.preferences);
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
        void onSave({ preferences: { ...prefs, occupations: fields } });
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
      <Group
        label="Fields of work"
        hint="Falcon searches for related roles in each field."
      >
        <FieldPicker
          appearance="setup"
          values={fields}
          onChange={(occupations) => patch({ occupations })}
        />
      </Group>

      <OpportunityChoices
        selected={prefs.opportunities}
        onChange={(opportunities) => patch({ opportunities })}
      />

      <PlaceRanking
        places={prefs.places}
        onChange={(places) => patch({ places })}
        pendingPlace={pendingPlace}
        onChoose={(pendingPlace) =>
          update((current) => ({ ...current, pendingPlace }))
        }
      />

      <div className="sp-row">
        <span>
          <strong>Wait between searches</strong>
          <small>
            The wait starts when Falcon finishes collecting postings.
          </small>
        </span>
        <span className="sp-level sp-level-wide">
          <Dropdown
            appearance="setup"
            label="Search interval"
            value={String(prefs.intervalMinutes)}
            options={[
              { value: "30", label: "30 minutes" },
              { value: "60", label: "1 hour" },
              { value: "120", label: "2 hours" },
              { value: "240", label: "4 hours" },
              { value: "1440", label: "1 day" },
              ...(["30", "60", "120", "240", "1440"].includes(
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
    </form>
  );
}

/* 8 · Sources */
export function LiveSources({
  data,
  run,
  onSave,
  onManageApify,
}: {
  data: Snapshot;
  run: Run;
  onSave: Save;
  onManageApify?: () => void;
}) {
  const [sources, setSources] = useSetupDraft(
    "sources",
    data.setupDrafts?.sources ?? data.settings.sources,
    run,
  );
  const [token, setToken] = useSetupSecret("apify", run);
  const [savingToken, setSavingToken] = useState(false);
  const [tried, setTried] = useState(false);
  const hasToken = data.connections.some(({ kind }) => kind === "apify");
  const paidOn = sources.some((source) => source.paid && source.enabled);
  const latest = data.searches[0];
  const update = (id: string, change: Partial<(typeof sources)[number]>) =>
    setSources((current) =>
      current.map((source) =>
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
          onChange={(enabled) =>
            update(source.id, {
              enabled,
              budget:
                enabled && source.paid && source.budget === 0
                  ? (recommendedSourceBudgets[source.id] ?? 0)
                  : source.budget,
            })
          }
          label={source.label}
        />
        {source.enabled && source.paid && (
          <SourceBudget
            id={source.id}
            value={source.budget}
            onChange={(budget) => update(source.id, { budget })}
          />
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
        {onManageApify && (
          <button
            type="button"
            className="sp-ghost sp-compact-action"
            onClick={onManageApify}
          >
            Manage Apify token
          </button>
        )}
        {!onManageApify && paidOn && !hasToken && (
          <div className="sp-stack" data-own-enter>
            <div className="sp-token-row">
              <KeyRound size={16} aria-hidden="true" />
              <CredentialInput
                label="Apify token"
                placeholder="Apify token"
                value={token}
                onChange={setToken}
                preventEnter
              />
            </div>
            <SaveActions>
              <SaveButton
                type="button"
                className="sp-primary sp-small"
                disabled={!token.trim() || savingToken}
                saving={savingToken}
                onClick={async () => {
                  setSavingToken(true);
                  try {
                    if (
                      await run({
                        type: "connection",
                        kind: "apify",
                        label: "Apify",
                        secret: token.trim(),
                      })
                    )
                      setToken("");
                  } finally {
                    setSavingToken(false);
                  }
                }}
              >
                Save token
              </SaveButton>
            </SaveActions>
          </div>
        )}
        {paidOn && hasToken && !onManageApify && (
          <p className="sp-legend">
            <Check size={13} /> Apify token saved in your system’s secret store.
          </p>
        )}
      </Section>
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
