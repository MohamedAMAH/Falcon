import { useState, type ReactNode } from "react";
import { ArrowRight, Gauge } from "lucide-react";
import { SaveActions, SaveButton, stamp } from "../ui";
import { cx, useDash } from "./state";
import { Panel } from "./ui";
import { displayQuotaLabel } from "../../shared/quota";
import {
  apiModelIdentity,
  apiProviderNames,
  apiProviders,
  apiTasks,
  modelRoute,
  routedSubscriptions,
  subscriptionLabels,
  subscriptionProviders,
} from "../../shared/model-api";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function Meter({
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

export function ProviderUsage({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <div className="db-usage-group">
      <h3 className="db-usage-label">{name}</h3>
      {children}
    </div>
  );
}

export function SpendingLimit({
  used,
  limit,
  currency = "USD",
  cycleNote,
}: {
  used: number;
  limit: number;
  currency?: string;
  cycleNote?: string;
}) {
  const format = currency === "USD"
    ? usd
    : new Intl.NumberFormat(undefined, { style: "currency", currency });
  const remaining = limit - used;
  const note = remaining > 0
    ? `${format.format(remaining)} remaining`
    : "Spending limit reached";
  return (
    <ul className="db-meters">
      <Meter
        label="Spending limit"
        value={`${format.format(used)} of ${format.format(limit)}`}
        used={limit > 0 ? used / limit : Number(used > 0)}
        note={cycleNote ? `${note} · ${cycleNote}` : note}
      />
    </ul>
  );
}

/* What Falcon's own requests to an API cost this month, worked out from
   the provider's prices. Shown as an estimate, without token counts. */
export function FalconSpend({
  amount,
  partial = false,
}: {
  amount: number;
  partial?: boolean;
}) {
  const month = new Intl.DateTimeFormat("en-GB", { month: "long" }).format(
    new Date(),
  );
  return (
    <div className="db-spend">
      <span className="db-meter-head">
        <strong>Estimated for {month}</strong>
        <b>≈ {amount > 0 && amount < 0.01 ? "<$0.01" : usd.format(amount)}</b>
      </span>
      {partial && <small>Partial: some models have no known price.</small>}
    </div>
  );
}

function UsageNote({ children }: { children: ReactNode }) {
  return (
    <p className="db-metric-note">
      <Gauge size={14} aria-hidden="true" />
      {children}
    </p>
  );
}

export function SubscriptionUse() {
  const { go, data } = useDash();
  const { modelApi, provider, jev, sources } = data.settings;
  const routed = routedSubscriptions(modelApi, provider);
  const subscriptions = subscriptionProviders.filter((provider) => routed.has(provider));
  const apiTargets = apiTasks.flatMap(({ task }) => {
    const { primary, fallback } = modelRoute(modelApi, task);
    return [apiModelIdentity(primary)?.provider, apiModelIdentity(fallback)?.provider];
  });
  const selectedApis = apiProviders.filter((provider) => apiTargets.includes(provider));
  const apifyVisible = sources.some(({ paid, enabled }) => paid && enabled);
  const jevConnected = data.connections.some(({ kind }) => kind === "typesafe");
  const apify = data.apifyUsage;
  const jevTokens = data.jevInputTokens ?? 0;
  const jevVisible = jev?.sorting || jev?.inbox;
  const hasAi = subscriptions.length > 0 || selectedApis.length > 0;
  const manage = !hasAi && apifyVisible
    ? "apify"
    : !hasAi && jevVisible
      ? "jev"
      : "ai";
  return (
    <Panel
      title="Usage"
      className="db-usage-card"
      action={
        <button
          type="button"
          className="db-link"
          onClick={() => go("connections", manage)}
        >
          Manage <ArrowRight size={14} />
        </button>
      }
    >
      <div className="db-usage-body db-scroll">
        {subscriptions.map((provider) => {
          const signedIn = data.providers[provider]?.signIn === "subscription";
          const windows = signedIn
            ? provider === "codex" ? data.quota : data.claudeUsage?.windows
            : null;
          const credits = signedIn && provider === "claude" ? data.claudeUsage?.credits : undefined;
          return (
            <ProviderUsage name={`${subscriptionLabels[provider]} subscription`} key={provider}>
              {windows?.length ? (
                <ul className="db-meters">
                  {windows.map((limit, index) => (
                    <Meter
                      key={`${limit.label}/${index}`}
                      label={displayQuotaLabel(limit.label)}
                      value={`${Math.round(limit.usedPercent)}% used`}
                      used={limit.usedPercent / 100}
                      note={limit.resetsAt ? `Resets ${stamp(limit.resetsAt)}` : undefined}
                    />
                  ))}
                </ul>
              ) : (
                <UsageNote>{signedIn ? "Plan limits are currently unavailable." : "Sign in to see plan limits."}</UsageNote>
              )}
              {credits && (
                <div className="db-usage-credits">
                  <h4>Usage credits</h4>
                  {credits.limit === null ? (
                    <small>{new Intl.NumberFormat(undefined, { style: "currency", currency: credits.currency }).format(credits.used)} spent this billing period</small>
                  ) : (
                    <SpendingLimit used={credits.used} limit={credits.limit} currency={credits.currency} />
                  )}
                </div>
              )}
            </ProviderUsage>
          );
        })}
        {selectedApis.map((provider) => {
          const usage = data.modelApiUsage?.[provider];
          const tokens = (usage?.input ?? 0) + (usage?.output ?? 0);
          const connected = data.connections.some(({ kind }) => kind === provider);
          return (
            <ProviderUsage name={apiProviderNames[provider]} key={provider}>
              {!connected ? (
                <UsageNote>Connect an API key to see usage.</UsageNote>
              ) : tokens === 0 ? (
                <FalconSpend amount={0} />
              ) : usage?.estimatedCostNanos === undefined ? (
                <UsageNote>Falcon has no price for this model, so it cannot estimate the cost.</UsageNote>
              ) : (
                <FalconSpend
                  amount={usage.estimatedCostNanos / 1_000_000_000}
                  partial={Boolean(usage.unpricedTokens)}
                />
              )}
              {usage?.blocked && <p className="db-metric-note db-spend-blocked">{usage.blocked.message}</p>}
            </ProviderUsage>
          );
        })}
        {apifyVisible && (
          <ProviderUsage name="Apify">
            {apify && apify.limitUsd !== null ? (
              <SpendingLimit
                used={apify.usedUsd}
                limit={apify.limitUsd}
                cycleNote={apify.cycleEndsAt ? `Cycle ends ${stamp(apify.cycleEndsAt)}` : undefined}
              />
            ) : apify ? (
              <p className="db-metric-note">{usd.format(apify.usedUsd)} spent this billing cycle.</p>
            ) : (
              <UsageNote>Billing-cycle usage is currently unavailable.</UsageNote>
            )}
          </ProviderUsage>
        )}
        {jevVisible && (
          <ProviderUsage name="Jev">
            {!jevConnected ? (
              <UsageNote>Connect Jev to see usage.</UsageNote>
            ) : (
              <FalconSpend amount={jevTokens * 0.042 / 1_000_000} />
            )}
          </ProviderUsage>
        )}
        {!hasAi && !apifyVisible && !jevVisible && (
          <UsageNote>Connect a provider to see usage.</UsageNote>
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
