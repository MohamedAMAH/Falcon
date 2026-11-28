import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import type { Answers, Settings } from "../../shared/types";
import { Field, Section, Segments, Stepper } from "./steps";

export const setupFormId = "setup-form";
type Save = (patch: Partial<Settings>) => Promise<void> | void;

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

/* 6 · Application answers */
export function LiveAnswers({
  settings,
  onSave,
}: {
  settings: Settings;
  onSave: Save;
}) {
  const [answers, setAnswers] = useState<Answers>(settings.answers);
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
            answers.examples === "ask" ? "Ask me each time" : "Use my examples"
          }
          options={["Ask me each time", "Use my examples"] as const}
          onChange={(value) =>
            patch({ examples: value === "Ask me each time" ? "ask" : "use" })
          }
        />
      </div>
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
