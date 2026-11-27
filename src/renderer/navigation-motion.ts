import { flushSync } from "react-dom";

export type Slide = "forward" | "back";
let activeTransition: ViewTransition | undefined;

export async function animateNavigation(update: () => void, direction?: Slide) {
  if (
    !document.startViewTransition ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    flushSync(update);
    return;
  }
  const root = document.documentElement;
  if (direction) root.dataset.setupMotion = direction;
  else delete root.dataset.setupMotion;
  const transition = document.startViewTransition(() => flushSync(update));
  activeTransition = transition;
  void transition.finished
    .catch(() => {})
    .finally(() => {
      if (activeTransition === transition) {
        delete root.dataset.setupMotion;
        activeTransition = undefined;
      }
    });
  await transition.updateCallbackDone;
}
