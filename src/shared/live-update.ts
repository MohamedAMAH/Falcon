import type { JobSummary, LiveUpdate, Snapshot } from "./types.js";

function postingOrder(a: JobSummary, b: JobSummary) {
  return (
    (b.postedAt ?? "").localeCompare(a.postedAt ?? "") ||
    b.firstSeen.localeCompare(a.firstSeen) ||
    b.id - a.id
  );
}

export function mergeLiveUpdate(
  previous: Snapshot,
  update: LiveUpdate,
): Snapshot {
  const { changedJobs, changedTasks, oldestRecentTask, ...fields } = update;
  const next = { ...previous, ...fields };
  if (changedJobs) {
    const changes = new Map(changedJobs.map((job) => [job.id, job]));
    let reorder = false;
    const jobs = previous.jobs.map((old) => {
      const job = changes.get(old.id);
      if (!job) return old;
      changes.delete(old.id);
      if (job.postedAt !== old.postedAt) reorder = true;
      return job;
    });
    jobs.push(...changes.values());
    next.jobs = reorder || changes.size ? jobs.sort(postingOrder) : jobs;
    next.jobSources = { ...previous.jobSources, ...update.jobSources };
  }
  if (changedTasks) {
    const tasks = new Map(previous.queues.map((task) => [task.id, task]));
    for (const task of changedTasks) tasks.set(task.id, task);
    next.queues = [...tasks.values()]
      .filter(
        (task) =>
          task.id >= (oldestRecentTask ?? 0) ||
          ["queued", "running", "waiting"].includes(task.state),
      )
      .sort((a, b) => b.id - a.id);
  }
  return next;
}
