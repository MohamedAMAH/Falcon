import type { ReactNode } from "react";
import { verdictLabel, type DashboardJob, type Verdict } from "./data";
import { cx, useDash } from "./state";

export function VerdictTag({ verdict }: { verdict: Verdict }) {
  return (
    <span className={cx("db-verdict", `is-${verdict}`)}>
      <i aria-hidden />
      {verdictLabel[verdict]}
    </span>
  );
}

export function PlaceTag({ job }: { job: DashboardJob }) {
  const { rankedPlaces } = useDash();
  const place = rankedPlaces[job.place];
  return (
    <span
      className={cx("db-place", place.tone)}
      title={`${place.name} · ${place.hint}`}
    >
      {place.tone !== "p-other" && <b>{job.place + 1}</b>}
      {place.tone === "p-other" ? "Other" : place.name}
    </span>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className="db-tag">{children}</span>;
}

export function NewDot({ on }: { on: boolean }) {
  return on ? (
    <span className="db-new" aria-label="New">
      New
    </span>
  ) : null;
}

export function Panel({
  title,
  note,
  action,
  children,
  className,
}: {
  title?: string;
  note?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx("db-panel", className)}>
      {(title || action) && (
        <header className="db-panel-head">
          <span>
            {title && <h2>{title}</h2>}
            {note && <small>{note}</small>}
          </span>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Empty({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="db-empty">
      <span className="db-empty-icon">{icon}</span>
      <strong>{title}</strong>
      {children && <small>{children}</small>}
    </div>
  );
}
