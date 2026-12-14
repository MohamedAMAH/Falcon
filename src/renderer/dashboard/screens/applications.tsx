import { ClipboardList, Send } from "lucide-react";
import { stages, type Stage } from "../data";
import { cx, useDash } from "../state";
import { Empty, PlaceTag } from "../ui";

const hints: Record<Exclude<Stage, "none">, string> = {
  "to-apply": "Approved drafts",
  applying: "Queued or waiting for input",
  applied: "Submitted, waiting for an answer",
  interview: "Invitations and next rounds",
  offer: "Offers to answer",
  rejected: "Closed",
};

export function Applications() {
  const { jobs, data, openJob, run } = useDash();
  const tracked = jobs.filter((job) => job.stage !== "none");

  return (
    <div className={cx("db-page", !tracked.length && "is-blank")}>
      <header className="db-head">
        <div>
          <h1>Applications</h1>
          <p>
            {tracked.length
              ? `${tracked.length} tracked · Falcon moves them when a receipt, rejection or invitation arrives`
              : "Nothing tracked yet"}
          </p>
        </div>
      </header>

      {!tracked.length ? (
        <div className="db-blank">
          <Empty icon={<ClipboardList size={18} />} title="No applications yet">
            Approve a job's drafts and it lands here under To apply.
          </Empty>
        </div>
      ) : (
        <div className="db-board">
          {stages.map((stage) => {
            const column = tracked.filter((job) => job.stage === stage.id);
            return (
              <section
                key={stage.id}
                className={cx("db-column", `is-${stage.id}`)}
              >
                <header>
                  <h2>
                    <i className={cx("db-pipe-dot", `is-${stage.id}`)} />
                    {stage.label}
                    <b>{column.length}</b>
                  </h2>
                  <small>{hints[stage.id]}</small>
                </header>
                <div className="db-column-body">
                  {column.map((job) => (
                    <article key={job.id} className="db-ticket">
                      <button
                        type="button"
                        className="db-ticket-open"
                        onClick={() =>
                          openJob(
                            job.id,
                            stage.id === "to-apply" ? "drafts" : "application",
                          )
                        }
                      >
                        <strong>{job.company}</strong>
                        <span>{job.title}</span>
                      </button>
                      <span className="db-ticket-meta">
                        <PlaceTag job={job} />
                        <small>{job.kind}</small>
                      </span>
                      {job.stageNote && (
                        <small className="db-ticket-note">
                          {job.stageNote}
                        </small>
                      )}
                      {stage.id === "to-apply" &&
                        job.draft === "approved" &&
                        !job.sorting &&
                        job.verdict !== "filtered" && (
                          <button
                            type="button"
                            className="db-button db-button-small"
                            onClick={() => {
                              const draft = data.drafts.find(
                                (item) => item.jobId === job.id,
                              );
                              if (draft?.approvedAt)
                                void run({
                                  type: "apply",
                                  id: job.id,
                                  draftId: draft.id,
                                  reviewed: true,
                                });
                            }}
                          >
                            <Send size={13} /> Apply and submit
                          </button>
                        )}
                    </article>
                  ))}
                  {!column.length && <p className="db-column-empty">None</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
