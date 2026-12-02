import { useState } from "react";
import { ArrowRight, Gauge } from "lucide-react";
import { SaveActions, SaveButton, stamp } from "../ui";
import { cx, useDash } from "./state";
import { Panel } from "./ui";

export function SubscriptionUse() {
  const { go, data } = useDash();
  const provider = data.settings.provider === "codex" ? "Codex" : "Claude Code";
  return (
    <Panel
      title="Subscription"
      note={provider}
      action={
        <button
          type="button"
          className="db-link"
          onClick={() => go("connections", "ai")}
        >
          Models <ArrowRight size={14} />
        </button>
      }
    >
      {data.quota?.length ? (
        <ul className="db-meters">
          {data.quota.map((limit) => {
            const used = Math.min(100, Math.max(0, limit.usedPercent));
            return (
              <li key={limit.label} className={cx(used >= 80 && "is-high")}>
                <span className="db-meter-head">
                  <strong>{limit.label}</strong>
                  <b>{used}%</b>
                </span>
                <span
                  className="db-meter"
                  role="img"
                  aria-label={`${used}% used`}
                >
                  <span style={{ transform: `scaleX(${used / 100})` }} />
                </span>
                {limit.resetsAt && (
                  <small>Resets {stamp(limit.resetsAt)}</small>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="db-metric-note">
          <Gauge size={14} /> Usage limits unavailable.
        </p>
      )}
    </Panel>
  );
}

const berlinDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Berlin",
  dateStyle: "short",
});

export function WeeklyPace() {
  const { data, jobs, run } = useDash();
  const goal = data.weeklyApplicationGoal ?? 10;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const today = new Date(berlinDay.format(new Date()) + "T00:00:00Z");
  const elapsed = (today.getUTCDay() + 6) % 7;
  const monday = new Date(today.getTime() - elapsed * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const sent = data.applications.filter(
    (item) =>
      item.submittedAt &&
      berlinDay.format(new Date(item.submittedAt)) >= monday,
  ).length;
  const ready = jobs.filter((job) => job.stage === "to-apply").length;
  return (
    <section className="db-metric-block" aria-label="This week">
      <h3>
        This week
        <button
          type="button"
          className="db-facet-clear"
          aria-expanded={editing}
          onClick={() => {
            setValue(String(goal));
            setEditing(!editing);
          }}
        >
          {editing ? "Cancel" : "Change goal"}
        </button>
      </h3>
      {editing && (
        <form
          className="db-inline-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              await run({
                type: "weekly-application-goal",
                goal: Number(value),
              })
            )
              setEditing(false);
          }}
        >
          <label>
            <span>Weekly goal</span>{" "}
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]{1,3}"
              required
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </label>
          <SaveActions>
            <SaveButton type="submit" className="db-button db-button-small">
              Save goal
            </SaveButton>
          </SaveActions>
        </form>
      )}
      <p className="db-pace-line">
        <strong>{sent}</strong> of {goal} applications sent
      </p>
      <div
        className="db-meter"
        role="img"
        aria-label={`${sent} sent, goal ${goal}`}
      >
        <span style={{ transform: `scaleX(${Math.min(sent / goal, 1)})` }} />
      </div>
      <p className="db-metric-note">
        {ready} approved {ready === 1 ? "draft" : "drafts"} ready to apply.
      </p>
    </section>
  );
}
