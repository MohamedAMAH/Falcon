import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { ago, verdictLabel, type DashboardJob, type Verdict } from "./data";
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
      <i className="db-fdot is-place" aria-hidden />
      {place.tone === "p-other" ? "Other" : place.name}
    </span>
  );
}

export function PostingSummary({
  job,
  showNewDot = true,
}: {
  job: DashboardJob;
  showNewDot?: boolean;
}) {
  const employerAndLocation = [job.company, job.city]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <span className="db-posting-title">
        {showNewDot && job.isNew && <i className="db-dot" aria-label="New" />}
        <strong title={job.title}>{job.title}</strong>
      </span>
      {employerAndLocation && (
        <small className="db-posting-employer" title={employerAndLocation}>
          {employerAndLocation}
        </small>
      )}
      <span className="db-posting-meta">
        <VerdictTag verdict={job.verdict} />
        <small title="First seen by Falcon">{ago(job.hoursAgo)}</small>
      </span>
    </>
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

/* Sliding highlight for a .db-seg group: it moves to whichever button is
   pressed or selected, and follows the group when it resizes. */
export function SegPill() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const pill = ref.current;
    const group = pill?.parentElement;
    if (!pill || !group) return;
    const place = (animate: boolean) => {
      const active = group.querySelector<HTMLElement>(
        'button[aria-pressed="true"], button[aria-selected="true"]',
      );
      if (!active) {
        pill.style.opacity = "0";
        return;
      }
      if (!animate) pill.style.transition = "none";
      pill.style.opacity = "1";
      pill.style.width = `${active.offsetWidth}px`;
      pill.style.height = `${active.offsetHeight}px`;
      pill.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
      if (!animate) {
        void pill.offsetWidth;
        pill.style.transition = "";
      }
    };
    place(false);
    const changes = new MutationObserver(() => place(true));
    changes.observe(group, {
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-pressed", "aria-selected"],
      childList: true,
      characterData: true,
    });
    const size = new ResizeObserver(() => place(false));
    size.observe(group);
    return () => {
      changes.disconnect();
      size.disconnect();
    };
  }, []);
  return <span ref={ref} className="db-seg-pill" aria-hidden="true" />;
}
