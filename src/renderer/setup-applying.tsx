import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, FileCheck2, FilePen } from "lucide-react";
import type { ApplyingMode, Profile, SetupDrafts } from "../shared/types";
import { CvLanguage, Question, YesNo } from "./setup/steps";

export type ApplyingDraft = NonNullable<SetupDrafts["applying"]>;

// The cover letter is on unless turned off, so picking a card is enough.
export function applyingChosen(draft: ApplyingDraft) {
  return Boolean(draft.mode);
}

export interface Choice<Value> {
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

/* A row of radio cards. Arrow keys move the choice, as in the provider tiles. */
export function ChoiceTiles<Value extends string | boolean>({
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
                You’ll need: <b>{choice.need}</b>.
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* The first setup screen: how Falcon applies. Once a card is picked, the
   cover letter switch slides in below it, on by default. */
export function ApplyingChoice({
  value,
  onChange,
  cvLanguage,
}: {
  value: ApplyingDraft;
  onChange: (change: (current: ApplyingDraft) => ApplyingDraft) => void;
  /** The saved CV language, shown until the user picks another */
  cvLanguage: Profile["preferredLanguage"];
}) {
  const [animateReveal, setAnimateReveal] = useState(false);

  return (
    <div className="sp-stack sp-applying">
      <Question title="How should Falcon send your CV?">
        <ChoiceTiles
          label="How should Falcon send your CV?"
          size="large"
          choices={modes}
          value={value.mode}
          onChange={(mode) => {
            if (!value.mode) setAnimateReveal(true);
            onChange((current) => ({
              ...current,
              mode,
              coverLetter: current.coverLetter ?? true,
            }));
          }}
        />
      </Question>
      {value.mode && (
        <div
          className={`sp-letter-reveal${animateReveal ? " is-animated" : ""}`}
        >
          <div className="sp-letter-question">
            <Question
              title="Write a cover letter for each job?"
              hint="A one-page letter written for the posting."
            >
              <YesNo
                label="Write a cover letter for each job"
                value={value.coverLetter ?? true}
                onChange={(coverLetter) =>
                  onChange((current) => ({ ...current, coverLetter }))
                }
              />
            </Question>
            {value.mode === "tailored" && (
              <CvLanguage
                value={value.cvLanguage ?? cvLanguage}
                onChange={(language) =>
                  onChange((current) => ({ ...current, cvLanguage: language }))
                }
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
