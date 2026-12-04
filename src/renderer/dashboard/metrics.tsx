import { useState } from "react";
import { ArrowRight, Gauge } from "lucide-react";
import { SaveActions, SaveButton, stamp } from "../ui";
import { cx, useDash } from "./state";
import { Panel } from "./ui";

/* Bought credits for the paid services. They do not renew; they run down
   until you add more. Leave out Jev when it is off. */
export interface Credits {
  apify?: { usedUsd: number; totalUsd: number };
  jev?: { used: number; total: number };
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const count = new Intl.NumberFormat("en-GB");

function Meter({
  label,
  value,
  used,
  note,
}: {
  label: string;
  value: string;
  used: number;
  note?: string;
}) {
  const percent = Math.round(Math.min(1, Math.max(0, used)) * 100);
  return (
    <li className={cx(percent >= 80 && "is-high")}>
      <span className="db-meter-head">
        <strong>{label}</strong>
        <b>{value}</b>
      </span>
      <span className="db-meter" role="img" aria-label={`${percent}% used`}>
        <span style={{ transform: `scaleX(${percent / 100})` }} />
      </span>
      {note && <small>{note}</small>}
    </li>
  );
}

/* Everything Falcon spends: the AI subscription limits, then the credits
   bought for Apify and Jev. */
export function SubscriptionUse({ credits }: { credits?: Credits } = {}) {
  const { go, data } = useDash();
  const provider = data.settings.provider === "codex" ? "Codex" : "Claude Code";
  const apify = credits?.apify;
  const jev = credits?.jev;
  return (
    <Panel
      title="Usage"
      note={[provider, apify && "Apify", jev && "Jev"]
        .filter(Boolean)
        .join(" · ")}
      action={
        <button
          type="button"
          className="db-link"
          onClick={() => go("connections", "ai")}
        >
          Manage <ArrowRight size={14} />
        </button>
      }
    >
      <h3 className="db-usage-label">{provider} subscription</h3>
      {data.quota?.length ? (
        <ul className="db-meters">
          {data.quota.map((limit) => (
            <Meter
              key={limit.label}
              label={limit.label}
              value={`${Math.round(limit.usedPercent)}%`}
              used={limit.usedPercent / 100}
              note={
                limit.resetsAt ? `Resets ${stamp(limit.resetsAt)}` : undefined
              }
            />
          ))}
        </ul>
      ) : (
        <p className="db-metric-note">
          <Gauge size={14} /> Usage limits unavailable.
        </p>
      )}
      {(apify || jev) && (
        <>
          <h3 className="db-usage-label">Credits</h3>
          <ul className="db-meters">
            {apify && (
              <Meter
                label="Apify"
                value={`${usd.format(apify.usedUsd)} of ${usd.format(apify.totalUsd)}`}
                used={apify.usedUsd / Math.max(apify.totalUsd, 0.01)}
                note={`${usd.format(Math.max(0, apify.totalUsd - apify.usedUsd))} left for LinkedIn, Indeed and StepStone`}
              />
            )}
            {jev && (
              <Meter
                label="Jev"
                value={`${count.format(jev.used)} of ${count.format(jev.total)}`}
                used={jev.used / Math.max(jev.total, 1)}
                note={`${count.format(Math.max(0, jev.total - jev.used))} credits left for sorting and email matching`}
              />
            )}
          </ul>
        </>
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
