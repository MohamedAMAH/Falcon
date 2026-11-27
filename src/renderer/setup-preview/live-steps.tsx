import { useState } from "react";
import { Check, RefreshCw, Send, Trash2 } from "lucide-react";
import { currentDocuments } from "../../shared/documents";
import { cvWritingOptions, letterWritingOptions } from "../../shared/tailoring";
import type {
  Command,
  Profile,
  Snapshot,
  TailoringPreferences,
} from "../../shared/types";
import { Dropdown } from "../dropdown";
import type { Run } from "../ui";
import { Group, Section, Stepper, Toggle } from "./steps";

export const tailoringFormId = "setup-tailoring-form";

const languages = [
  { value: "posting", label: "Match the posting" },
  { value: "en", label: "Always English" },
  { value: "de", label: "Always German" },
] as const;

export function LiveTailoring({
  data,
  onSave,
  busy,
}: {
  data: Snapshot;
  onSave: (command: Extract<Command, { type: "finish-tailoring" }>) => void;
  busy: boolean;
}) {
  const { profile } = data.settings;
  const references = currentDocuments(data.documents).filter(
    ({ kind }) =>
      kind === "recommendation" ||
      kind === "employment_reference" ||
      kind === "interim_reference" ||
      kind === "internship_certificate",
  );
  const [pageLimit, setPageLimit] = useState(profile.pageLimit);
  const [preferredLanguage, setPreferredLanguage] = useState(
    profile.preferredLanguage,
  );
  const [tailoring, setTailoring] = useState<TailoringPreferences>(() =>
    profile.tailoring
      ? {
          ...profile.tailoring,
          referenceId: references.find(
            ({ id }) => id === profile.tailoring?.referenceId,
          )?.id,
        }
      : {
          fillLastPage: true,
          coverLetterLanguage: profile.preferredLanguage,
          cvWriting: [],
          coverLetterWriting: ["short", "stack", "greeting"],
        },
  );
  const toggle = (
    key: "cvWriting" | "coverLetterWriting",
    id: string,
    on: boolean,
  ) =>
    setTailoring((current) => ({
      ...current,
      [key]: on
        ? [...current[key], id]
        : current[key].filter((item) => item !== id),
    }));
  return (
    <form
      id={tailoringFormId}
      className="sp-stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy)
          onSave({
            type: "finish-tailoring",
            pageLimit,
            preferredLanguage,
            tailoring,
          });
      }}
    >
      <fieldset className="sp-setup-fieldset sp-stack" disabled={busy}>
        <div className="sp-row">
          <span>
            <strong>CV length</strong>
            <small>Falcon cuts the least relevant content first.</small>
          </span>
          <Stepper
            value={pageLimit}
            onChange={setPageLimit}
            min={1}
            max={10}
            unit={pageLimit === 1 ? "page" : "pages"}
            label="Pages"
          />
        </div>
        <ul className="sp-list sp-toggles-list">
          <Toggle
            title="Fill the last page"
            note="Use the next relevant entry when it fits."
            on={tailoring.fillLastPage}
            onChange={(fillLastPage) =>
              setTailoring({ ...tailoring, fillLastPage })
            }
          />
        </ul>
        <div className="sp-pair">
          <Group label="CV language">
            <Dropdown
              appearance="setup"
              label="CV language"
              value={preferredLanguage}
              options={languages}
              onChange={setPreferredLanguage}
            />
          </Group>
          <Group label="Cover letter language">
            <Dropdown
              appearance="setup"
              label="Cover letter language"
              value={tailoring.coverLetterLanguage}
              options={languages}
              onChange={(coverLetterLanguage) =>
                setTailoring({ ...tailoring, coverLetterLanguage })
              }
            />
          </Group>
        </div>
        <Section title="Writing CV sections">
          <ul className="sp-list sp-toggles-list">
            <Toggle
              title="Use confirmed facts"
              note="Experience, skills, numbers and dates come from your CV and confirmed information."
              fixed
              on
              onChange={() => {}}
            />
            {cvWritingOptions.map(({ id, label }) => (
              <Toggle
                key={id}
                title={label}
                on={tailoring.cvWriting.includes(id)}
                onChange={(on) => toggle("cvWriting", id, on)}
              />
            ))}
          </ul>
        </Section>
        <Section title="Cover letters">
          <ul className="sp-list sp-toggles-list">
            {letterWritingOptions.map(({ id, label }) => (
              <Toggle
                key={id}
                title={label}
                on={tailoring.coverLetterWriting.includes(id)}
                onChange={(on) => toggle("coverLetterWriting", id, on)}
              />
            ))}
          </ul>
          {references.length > 0 && (
            <Group label="Reference to mention and attach">
              <Dropdown
                appearance="setup"
                label="Reference letter"
                value={tailoring.referenceId ?? ""}
                options={[
                  { value: "", label: "No reference" },
                  ...references.map(({ id, filename }) => ({
                    value: id,
                    label: filename,
                  })),
                ]}
                onChange={(referenceId) =>
                  setTailoring({
                    ...tailoring,
                    referenceId: referenceId || undefined,
                  })
                }
              />
            </Group>
          )}
        </Section>
      </fieldset>
    </form>
  );
}

const hints = [
  "For working-student roles, show my expected master’s graduation date.",
  "Include my B2 German when the posting asks for German.",
  "Use completed for my degree once I confirm my graduation.",
];

function RuleCard({
  rule,
  disabled,
  save,
  remove,
}: {
  rule: Profile["rules"][number];
  disabled: boolean;
  save: (rule: Profile["rules"][number]) => void;
  remove: () => void;
}) {
  const [draft, setDraft] = useState(rule.text);
  const text = draft.trim();
  return (
    <li className="sp-rule-card">
      <textarea
        aria-label={`Rule: ${rule.text}`}
        className="sp-input"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        disabled={disabled}
        rows={2}
      />
      <div className="sp-actions">
        <button
          type="button"
          className="sp-ghost sp-compact-action"
          disabled={disabled || !text}
          onClick={() =>
            save({
              ...rule,
              text,
              approved: text !== rule.text || !rule.approved,
            })
          }
        >
          {rule.approved && text === rule.text ? (
            <>
              <Check size={13} /> Approved
            </>
          ) : (
            "Approve"
          )}
        </button>
        {text !== rule.text && (
          <button
            type="button"
            className="sp-quiet"
            disabled={disabled || !text}
            onClick={() => save({ ...rule, text, approved: false })}
          >
            Save edit
          </button>
        )}
        <button
          type="button"
          className="sp-icon"
          disabled={disabled}
          aria-label={`Remove rule: ${rule.text}`}
          onClick={remove}
        >
          <Trash2 size={15} />
        </button>
      </div>
    </li>
  );
}

export function LiveRulesChat({
  profile,
  run,
  busy,
  onBusy,
}: {
  profile: Profile;
  run: Run;
  busy: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  async function send() {
    if (!message.trim() || busy) return;
    onBusy(true);
    setSending(true);
    try {
      if (await run({ type: "chat", text: message })) setMessage("");
    } finally {
      setSending(false);
      onBusy(false);
    }
  }
  async function updateRules(rules: Profile["rules"]) {
    if (busy) return;
    onBusy(true);
    try {
      await run({
        type: "settings",
        patch: { profile: { ...profile, rules } },
      });
    } finally {
      onBusy(false);
    }
  }
  return (
    <div className="sp-rules-grid">
      <div className="sp-stack">
        <ol className="sp-chat" aria-label="Conversation" aria-live="polite">
          {!profile.chat.length && (
            <li className="from-falcon">
              What should Falcon change depending on the role?
            </li>
          )}
          {profile.chat.map(({ role, text }, index) => (
            <li
              key={index}
              className={role === "user" ? "from-you" : "from-falcon"}
            >
              {text}
            </li>
          ))}
          {sending && (
            <li
              className="from-falcon sp-typing"
              aria-label="Falcon is writing"
            >
              <i />
              <i />
              <i />
            </li>
          )}
        </ol>
        <form
          className="sp-compose"
          data-own-enter
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <input
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Tell Falcon what to do"
            aria-label="Message"
            disabled={busy}
          />
          <button
            className="sp-icon sp-send"
            aria-label="Send"
            disabled={!message.trim() || busy}
          >
            <Send size={16} />
          </button>
        </form>
        <div className="sp-suggestions" aria-label="Examples">
          {hints.map((text) => (
            <button
              type="button"
              key={text}
              className="sp-ghost sp-compact-action"
              disabled={busy}
              onClick={() => setMessage(text)}
            >
              {text}
            </button>
          ))}
        </div>
      </div>
      <Section title="Your rules">
        {!profile.rules.length && (
          <p className="sp-legend">
            Rules appear here as Falcon suggests them.
          </p>
        )}
        <ul className="sp-list">
          {profile.rules.map((rule) => (
            <RuleCard
              key={rule.id + rule.text}
              rule={rule}
              disabled={busy}
              save={(updated) =>
                updateRules(
                  profile.rules.map((item) =>
                    item.id === rule.id ? updated : item,
                  ),
                )
              }
              remove={() =>
                updateRules(profile.rules.filter(({ id }) => id !== rule.id))
              }
            />
          ))}
        </ul>
      </Section>
    </div>
  );
}

export function SavingSetup() {
  return (
    <>
      <RefreshCw size={16} className="sp-spin" aria-hidden="true" /> Saving…
    </>
  );
}
