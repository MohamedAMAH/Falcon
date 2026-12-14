import {
  useCallback,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { DashboardJob } from "../data";

export function JobList({
  jobs,
  reader = false,
  children,
}: {
  jobs: DashboardJob[];
  reader?: boolean;
  children: (job: DashboardJob, index: number) => ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<number | null>(null);
  const key = useCallback((index: number) => jobs[index].id, [jobs]);
  const list = useVirtualizer({
    count: jobs.length,
    getScrollElement: () => viewport.current,
    getItemKey: key,
    estimateSize: () => (reader ? 112 : 80),
    gap: reader ? 6 : 0,
    overscan: 5,
  });
  const rows = list.getVirtualItems();
  useLayoutEffect(() => {
    if (pendingFocus.current === null) return;
    const button = viewport.current?.querySelector<HTMLButtonElement>(
      `[data-job-id="${pendingFocus.current}"] button`,
    );
    if (button) {
      button.focus({ preventScroll: true });
      pendingFocus.current = null;
    }
  });
  function navigate(event: KeyboardEvent) {
    const row = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-index]",
    );
    if (!row || event.altKey || event.ctrlKey || event.metaKey) return;
    const index = Number(row.dataset.index);
    const target =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? jobs.length - 1
          : event.key === "ArrowDown" ||
              (event.key === "Tab" && !event.shiftKey)
            ? index + 1
            : event.key === "ArrowUp" || (event.key === "Tab" && event.shiftKey)
              ? index - 1
              : -1;
    if (target < 0 || target >= jobs.length) return;
    event.preventDefault();
    list.scrollToIndex(target, { align: "auto" });
    const button = viewport.current?.querySelector<HTMLButtonElement>(
      `[data-index="${target}"] button`,
    );
    if (button) button.focus({ preventScroll: true });
    else pendingFocus.current = jobs[target].id;
  }
  return (
    <div
      ref={viewport}
      className={
        reader
          ? "db-list db-windowed"
          : "db-jobrows is-fit db-scroll db-windowed"
      }
      role={reader ? "listbox" : "list"}
      aria-label={reader ? "Jobs" : "New postings"}
      onKeyDown={navigate}
    >
      <div
        role="presentation"
        style={{ height: list.getTotalSize(), position: "relative" }}
      >
        {rows.map((row) => (
          <div
            key={row.key}
            data-index={row.index}
            data-job-id={jobs[row.index].id}
            ref={list.measureElement}
            className="db-window-row"
            role={reader ? "presentation" : "listitem"}
            aria-setsize={reader ? undefined : jobs.length}
            aria-posinset={reader ? undefined : row.index + 1}
            style={{ transform: `translateY(${row.start}px)` }}
          >
            {children(jobs[row.index], row.index)}
          </div>
        ))}
      </div>
    </div>
  );
}
