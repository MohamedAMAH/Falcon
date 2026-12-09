import { useState } from "react";
import { ArrowRight, Gauge } from "lucide-react";
import { SaveActions, SaveButton, stamp } from "../ui";
import { cx, useDash } from "./state";
import { Panel } from "./ui";
import { displayQuotaLabel } from "../../shared/quota";
import {
  apiProviderNames,
  apiProviders,
  routedSubscriptions,
  subscriptionLabels,
} from "../../shared/model-api";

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

export function SubscriptionUse() {
  const { go, data } = useDash();
  const subscriptions = [...routedSubscriptions(data.settings.modelApi, data.settings.provider)];
  const connectedApis = apiProviders.filter((provider) =>
    data.connections.some(({ kind }) => kind === provider),
  );
  const quota =
    data.providers.codex?.signIn === "subscription"
      ? data.quota
      : null;
  const apifyConnected = data.connections.some(({ kind }) => kind === "apify");
  const jevEnabled = data.settings.jev?.sorting || data.settings.jev?.inbox;
  const apify = data.apifyUsage;
  const jevTokens = data.jevInputTokens ?? 0;
  return (
    <Panel
      title="Usage"
      className="db-usage-card"
      note={[
        ...subscriptions.map((provider) => subscriptionLabels[provider]),
        ...connectedApis.map((api) => apiProviderNames[api]),
        apifyConnected && "Apify",
        jevEnabled && "Jev",
      ]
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
      <div className="db-usage-body db-scroll">
        {subscriptions.map((provider) => (
          <div className="db-usage-group" key={provider}>
            <h3 className="db-usage-label">{subscriptionLabels[provider]} subscription</h3>
            {provider === "codex" && quota?.length ? (
              <ul className="db-meters">
                {quota.map((limit) => (
                  <Meter
                    key={limit.label}
                    label={displayQuotaLabel(limit.label)}
                    value={`${Math.round(limit.usedPercent)}% used`}
                    used={limit.usedPercent / 100}
                    note={
                      limit.resetsAt
                        ? `Resets ${stamp(limit.resetsAt)}`
                        : undefined
                    }
                  />
                ))}
              </ul>
            ) : (
              <p className="db-metric-note">
                <Gauge size={14} />
                {provider === "codex"
                  ? "Usage limits unavailable."
                  : "Check plan limits with /usage in Claude Code."}
              </p>
            )}
          </div>
        ))}
        {apiProviders.map((provider) => {
          const usage = data.modelApiUsage?.[provider];
          const connected = data.connections.some(
            ({ kind }) => kind === provider,
          );
          if (!usage) return null;
          const tokens = usage.input + usage.output;
          if (!connected && !tokens) return null;
          return (
            <div className="db-usage-group" key={provider}>
              <h3 className="db-usage-label">{apiProviderNames[provider]}</h3>
              <p className="db-metric-note">
                {count.format(tokens)} tokens used by Falcon this month.
              </p>
              {usage.blocked && (
                <p className="db-metric-note">{usage.blocked.message}</p>
              )}
            </div>
          );
        })}
        {apifyConnected && (
          <div className="db-usage-group">
            <h3 className="db-usage-label">Apify</h3>
            {apify && apify.limitUsd !== null ? (
              <ul className="db-meters">
                <Meter
                  label="Monthly spend"
                  value={`${usd.format(apify.usedUsd)} of ${usd.format(apify.limitUsd)}`}
                  used={apify.usedUsd / Math.max(apify.limitUsd, 0.01)}
                  note={`${usd.format(Math.max(0, apify.limitUsd - apify.usedUsd))} until the spending cap${apify.cycleEndsAt ? ` · Cycle ends ${stamp(apify.cycleEndsAt)}` : ""}`}
                />
              </ul>
            ) : (
              <p className="db-metric-note">
                {apify
                  ? `${usd.format(apify.usedUsd)} spent this cycle.`
                  : "Monthly usage unavailable."}
              </p>
            )}
          </div>
        )}
        {jevEnabled && (
          <div className="db-usage-group">
            <h3 className="db-usage-label">Jev</h3>
            <p className="db-metric-note">
              {jevTokens
                ? `${count.format(jevTokens)} billable tokens used by Falcon this month.`
                : "No usage recorded by Falcon this month."}
            </p>
          </div>
        )}
      </div>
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
