import { animate } from "framer-motion/dom/mini";
import { flushSync } from "react-dom";

export type Slide = "forward" | "back";
export const easeOut = [0.16, 1, 0.3, 1] as const;
export const reduceMotion = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

let finishEntrance: (() => void) | undefined;
let navigation = Promise.resolve();

function setupContent() {
  return document.querySelector<HTMLElement>(".sp-main > .sp-content");
}

export function animateNavigation(update: () => void, direction?: Slide) {
  const next = navigation.then(() => slide(update, direction));
  navigation = next.catch(() => {});
  return next;
}

async function slide(update: () => void, direction?: Slide) {
  finishEntrance?.();
  const outgoing = setupContent();
  if (!direction || reduceMotion() || !outgoing) {
    flushSync(update);
    return;
  }
  const root = document.documentElement;
  const distance =
    Math.min(window.innerWidth * 0.08, 96) * (direction === "forward" ? 1 : -1);
  root.dataset.setupMotion = direction;
  try {
    await animate(
      outgoing,
      { opacity: 0, transform: `translateX(${-distance}px)` },
      { duration: 0.145, ease: [0.4, 0, 0.25, 1] },
    );
    flushSync(update);
    outgoing.style.removeProperty("opacity");
    outgoing.style.removeProperty("transform");
    const incoming = setupContent();
    if (!incoming) {
      delete root.dataset.setupMotion;
      return;
    }
    const animation = animate(
      incoming,
      { opacity: [0, 1], transform: [`translateX(${distance}px)`, "none"] },
      { duration: 0.245, ease: easeOut },
    );
    const cleanup = () => {
      if (finishEntrance !== cleanup) return;
      animation.stop();
      incoming.style.removeProperty("opacity");
      incoming.style.removeProperty("transform");
      delete root.dataset.setupMotion;
      finishEntrance = undefined;
    };
    finishEntrance = cleanup;
    void animation.then(cleanup, cleanup);
  } catch (error) {
    outgoing.style.removeProperty("opacity");
    outgoing.style.removeProperty("transform");
    delete root.dataset.setupMotion;
    throw error;
  }
}
