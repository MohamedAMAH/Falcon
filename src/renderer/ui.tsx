import {
  cloneElement,
  createContext,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { animate } from "framer-motion/dom/mini";
import {
  CircleAlert,
  Inbox,
  LoaderCircle,
  RefreshCw,
  Save,
} from "lucide-react";
import type { Command, Snapshot } from "../shared/types";
import { easeOut, reduceMotion } from "./navigation-motion";

declare global {
  interface Window {
    falcon: import("../shared/types").DesktopApi;
  }
}

export type Run = (command: Command) => Promise<boolean>;
export interface ScreenProps {
  data: Snapshot;
  run: Run;
}
export const date = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-GB", { dateStyle: "long" }).format(
        new Date(value),
      )
    : "Date unavailable";
export const stamp = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(value));
export const numeric = (value: string) => (value === "" ? null : Number(value));
export const languageName = { en: "English", de: "German" };
export const FieldContext = createContext<{
  labelId: string;
  noteId?: string;
} | null>(null);

export function SaveActions({ children }: { children: ReactNode }) {
  return (
    <div className="save-actions flex flex-wrap items-center justify-end gap-[8px]">
      {children}
    </div>
  );
}

/* Shows save controls with a short fade and lift, and keeps them on screen
   briefly when they go away so they can fade out instead of vanishing. */
export function SaveReveal({
  show,
  children,
  collapse = false,
}: {
  show: boolean;
  children: ReactNode;
  collapse?: boolean;
}) {
  const [mounted, setMounted] = useState(show);
  const reveal = useRef<HTMLDivElement>(null);
  const last = useRef(children);
  if (show) last.current = children;
  useEffect(() => {
    if (show) {
      setMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), 220);
    return () => window.clearTimeout(timer);
  }, [show]);
  useLayoutEffect(() => {
    const host = reveal.current;
    if (!host || reduceMotion()) return;
    const row = collapse ? host.firstElementChild : host;
    const children = [...(row?.children ?? [])].filter(
      (child): child is HTMLElement => child instanceof HTMLElement,
    );
    if (!children.length) return;
    const resting = "none";
    const hidden = "translateY(4px) scale(0.98)";
    const animation = animate(
      children,
      show
        ? { opacity: [0, 1], transform: [hidden, resting] }
        : { opacity: [null, 0], transform: [null, hidden] },
      { duration: show ? 0.22 : 0.2, ease: easeOut },
    );
    return () => animation.stop();
  }, [collapse, show]);
  if (!show && !mounted && !collapse) return null;
  const content = show ? children : mounted ? last.current : null;
  return (
    <div
      ref={reveal}
      className={`save-reveal ${show ? "is-in" : "is-out"}${collapse ? " can-collapse" : ""}`}
      aria-hidden={show ? undefined : true}
      inert={!show || undefined}
    >
      {collapse ? (
        <div className="save-reveal-content">{content}</div>
      ) : (
        content
      )}
    </div>
  );
}

export function SaveButton({
  children,
  className = "",
  saving = false,
  ...props
}: ComponentPropsWithoutRef<"button"> & {
  saving?: boolean;
}) {
  return (
    <button className={`save-button ${className}`} {...props}>
      {saving ? (
        <RefreshCw size={15} className="sp-spin" aria-hidden="true" />
      ) : (
        <Save size={15} aria-hidden="true" />
      )}
      {children}
    </button>
  );
}

export function Panel({
  title,
  action,
  children,
  className = "",
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <header className="panel-heading">
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Inbox size={21} />
      </span>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}
export function Field({
  label,
  note,
  children,
}: {
  label: string;
  note?: string;
  children: ReactNode;
}) {
  const id = useId();
  const labelId = `${id}-label`;
  const noteId = note ? `${id}-note` : undefined;
  const control =
    isValidElement<{
      "aria-labelledby"?: string;
      "aria-describedby"?: string;
    }>(children) &&
    (children.type === "input" || children.type === "textarea")
      ? cloneElement(children, {
          "aria-labelledby": labelId,
          "aria-describedby": noteId,
        })
      : children;
  return (
    <label className="field">
      <span id={labelId}>{label}</span>
      <FieldContext.Provider value={{ labelId, noteId }}>
        {control}
      </FieldContext.Provider>
      {note && <small id={noteId}>{note}</small>}
    </label>
  );
}
export function ErrorMessage({ message }: { message: string }) {
  return (
    <div className="error" role="alert">
      <CircleAlert size={17} />
      {message}
    </div>
  );
}
export function Loading({ children }: { children: ReactNode }) {
  return (
    <div className="empty" role="status">
      <LoaderCircle className="spin" size={22} />
      {children}
    </div>
  );
}
