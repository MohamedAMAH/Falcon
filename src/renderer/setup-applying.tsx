import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, FileCheck2, FilePen, Mail, MailX } from "lucide-react";
import type { ApplyingMode, SetupDrafts } from "../shared/types";

export type ApplyingDraft = NonNullable<SetupDrafts["applying"]>;

export function applyingChosen(draft: ApplyingDraft) {
  return Boolean(draft.mode && draft.coverLetter !== undefined);
}

interface Choice<Value> {
  value: Value;
  title: string;
  text: string;
  need?: string;
  icon: ReactNode;
}

const modes: Choice<ApplyingMode>[] = [
  {
    value: "as-is",
    title: "Send my CV as it is",
    text: "Falcon applies with your PDF, unchanged. The quickest to set up.",
    need: "A PDF of your CV",
    icon: <FileCheck2 size={20} aria-hidden="true" />,
  },
  {
    value: "tailored",
    title: "Tailor it for each job",
    text: "Falcon adapts your CV to every posting in English and German, and you approve each draft.",
    need: "Your CV as a LaTeX .tex file",
    icon: <FilePen size={20} aria-hidden="true" />,
  },
];

const letters: Choice<boolean>[] = [
  {
    value: true,
    title: "Write one for each job",
    text: "A one-page letter written for the posting.",
    icon: <Mail size={18} aria-hidden="true" />,
  },
  {
    value: false,
    title: "No cover letter",
    text: "Falcon sends your CV and documents only.",
    icon: <MailX size={18} aria-hidden="true" />,
  },
];

/* A row of radio cards. Arrow keys move the choice, as in the provider tiles. */
function ChoiceTiles<Value extends string | boolean>({
  label,
  choices,
  value,
  onChange,
  size,
}: {
  label: string;
  choices: Choice<Value>[];
  value: Value | undefined;
  onChange: (value: Value) => void;
  size: "large" | "small";
}) {
  const group = useRef<HTMLDivElement>(null);
  const selected = choices.findIndex((choice) => choice.value === value);

  function key(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      event.key
    ];
    if (!step) return;
    event.preventDefault();
    const next =
      (Math.max(selected, 0) + step + choices.length) % choices.length;
    onChange(choices[next].value);
    group.current?.querySelectorAll<HTMLElement>("[role=radio]")[next]?.focus();
  }

  return (
    <div
      ref={group}
      className={`sp-tiles sp-choice-tiles is-${size}`}
      role="radiogroup"
      aria-label={label}
      onKeyDown={key}
    >
      {choices.map((choice, index) => {
        const checked = choice.value === value;
        return (
          <button
            key={String(choice.value)}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (selected < 0 && index === 0) ? 0 : -1}
            className="sp-tile sp-choice-tile"
            onClick={() => onChange(choice.value)}
          >
            <span className="sp-tile-mark">
              {checked && (
                <Check size={13} strokeWidth={3} aria-hidden="true" />
              )}
            </span>
            <span className="sp-choice-icon">{choice.icon}</span>
            <strong>{choice.title}</strong>
            <span className="sp-choice-text">{choice.text}</span>
            {choice.need && (
              <span className="sp-choice-need">
                You’ll need: <b>{choice.need}</b>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* The first setup screen: how Falcon applies, then whether it writes cover
   letters. The second question slides in once the first is answered. */
export function ApplyingChoice({
  value,
  onChange,
}: {
  value: ApplyingDraft;
  onChange: (change: (current: ApplyingDraft) => ApplyingDraft) => void;
}) {
  const [animateReveal, setAnimateReveal] = useState(false);

  return (
    <div className="sp-stack sp-applying">
      <ChoiceTiles
        label="How Falcon applies"
        size="large"
        choices={modes}
        value={value.mode}
        onChange={(mode) => {
          if (!value.mode) setAnimateReveal(true);
          onChange((current) => ({ ...current, mode }));
        }}
      />
      {value.mode && (
        <div className={`sp-letter-reveal${animateReveal ? " is-animated" : ""}`}>
          <section className="sp-letter-question" aria-labelledby="sp-letter">
            <h2 id="sp-letter">Add a cover letter?</h2>
            <ChoiceTiles
              label="Cover letter"
              size="small"
              choices={letters}
              value={value.coverLetter}
              onChange={(coverLetter) =>
                onChange((current) => ({ ...current, coverLetter }))
              }
            />
          </section>
        </div>
      )}
      <p className="sp-applying-note">
        Falcon shapes the rest of setup around these choices.
      </p>
    </div>
  );
}
