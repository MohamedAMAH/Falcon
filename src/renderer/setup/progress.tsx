import { SETUP_STEP } from "../../shared/types";
import type { SetupDrafts } from "../../shared/types";

type AiScreen = NonNullable<NonNullable<SetupDrafts["engine"]>["screen"]>;

/* Every screen Continue moves to, in order. The AI step has four screens,
   so it gets four steps at the bottom. */
export const setupScreens: { step: number; screen?: AiScreen; label: string }[] =
  [
    { step: SETUP_STEP.approach, label: "How you apply" },
    { step: SETUP_STEP.ai, screen: "choose", label: "What runs the AI" },
    { step: SETUP_STEP.ai, screen: "connect", label: "Connect" },
    { step: SETUP_STEP.ai, screen: "jev", label: "Jev" },
    { step: SETUP_STEP.ai, screen: "routes", label: "Who does each task" },
    { step: SETUP_STEP.documents, label: "Your CV" },
    { step: SETUP_STEP.answers, label: "Form answers" },
    { step: SETUP_STEP.search, label: "The jobs you want" },
    { step: SETUP_STEP.sources, label: "Where Falcon looks" },
    { step: SETUP_STEP.browser, label: "Browser" },
    { step: SETUP_STEP.inbox, label: "Replies" },
  ];

export function screenIndex(step: number, aiScreen?: AiScreen) {
  const index = setupScreens.findIndex(
    (item) =>
      item.step === step &&
      (item.screen === undefined || item.screen === (aiScreen ?? "choose")),
  );
  return Math.max(index, 0);
}

/* The steps at the bottom: finished ones can be clicked to go back. */
export function SetupPips({
  current,
  busy,
  onPick,
}: {
  current: number;
  busy: boolean;
  onPick: (index: number) => void;
}) {
  return (
    <ol className="sp-pips" aria-label="Setup progress">
      {setupScreens.map(({ label }, index) => (
        <li
          key={label}
          className={
            index < current
              ? "is-done"
              : index === current
                ? "is-current"
                : undefined
          }
        >
          <button
            type="button"
            disabled={index >= current || busy}
            aria-current={index === current ? "step" : undefined}
            aria-label={`${label}${index < current ? ", done. Return to this step" : index === current ? ", current step" : ""}`}
            title={label}
            onClick={() => onPick(index)}
          />
        </li>
      ))}
    </ol>
  );
}
