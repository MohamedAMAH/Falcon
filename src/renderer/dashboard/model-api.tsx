import { useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import {
  apiProviderNames,
  apiProviders,
  apiTasks,
  modelRoute,
  routedSubscriptions,
  subscriptionProviders,
  type ApiProvider,
  type ModelApiSettings,
} from "../../shared/model-api";
import type { Provider } from "../../shared/types";
import { authLabels, authState, providers } from "../setup/setup-connections";
import { CredentialInput, Notice, Section } from "../setup/steps";
import { SaveButton } from "../ui";
import { cx, useDash } from "./state";

const tokens = new Intl.NumberFormat("en-GB", { notation: "compact" });

export function modelApiChanged(
  saved: ModelApiSettings | undefined,
  draft: ModelApiSettings | undefined,
) {
  return apiTasks.some(({ task }) => {
    const before = modelRoute(saved, task);
    const after = modelRoute(draft, task);
    return (
      before.primary !== after.primary ||
      before.fallback !== after.fallback ||
      before.effort !== after.effort
    );
  });
}

/* Every account Falcon can run AI on, one row each: the two subscriptions,
   then the two API keys. */
export function AiAccounts({
  provider,
  config,
  onDefault,
}: {
  provider: Provider;
  config: ModelApiSettings | undefined;
  onDefault: (provider: Provider) => void;
}) {
  const { data, run } = useDash();
  const [checking, setChecking] = useState(false);
  const routed = routedSubscriptions(config, provider);
  const unready = subscriptionProviders.filter((key) => {
    const state = authState(data.providers[key]);
    return routed.has(key) && state !== "subscription" && state !== "pending";
  });

  async function recheck() {
    setChecking(true);
    try {
      await run({ type: "detect" });
    } finally {
      setChecking(false);
    }
  }

  return (
    <Section
      title="Accounts"
      note="The subscriptions and API keys your tasks can run on."
      action={
        <button
          type="button"
          className="sp-ghost sp-compact-action"
          disabled={checking}
          onClick={() => void recheck()}
        >
          <RefreshCw
            size={13}
            className={checking ? "sp-spin" : undefined}
            aria-hidden="true"
          />
          {checking ? "Checking…" : "Check again"}
        </button>
      }
    >
      <ul className="sp-list db-ai-accounts">
        {subscriptionProviders.map((key) => {
          const state = authState(data.providers[key]);
          const ready = state === "subscription";
          return (
            <li key={key}>
              <span className="db-account">
                <strong>
                  {providers[key].name}
                  <em className="db-account-kind">Subscription</em>
                </strong>
                <small>
                  <i
                    className={`sp-status is-${state === "other" ? "api-key" : state}`}
                    aria-hidden="true"
                  />
                  {checking
                    ? "Checking…"
                    : ready
                      ? `Signed in with ${providers[key].account}`
                      : authLabels[state]}
                </small>
              </span>
              <span className="db-account-actions">
                {provider === key ? (
                  <em
                    className="db-account-default"
                    title="Tasks without a chosen subscription model use this account."
                  >
                    Default
                  </em>
                ) : (
                  ready && (
                    <button
                      type="button"
                      className="db-link"
                      onClick={() => onDefault(key)}
                    >
                      Make default
                    </button>
                  )
                )}
              </span>
            </li>
          );
        })}
        {apiProviders.map((key) => (
          <ApiKeyRow key={key} provider={key} />
        ))}
      </ul>
      <details>
        <summary>Estimated API spending limits</summary>
        <p>Set daily or monthly limits in US dollars. Requests reserve an estimate before sending, and the totals use reported token usage. Leave a field blank for no limit.</p>
        {apiProviders.map((key) => <ApiBudget key={key} provider={key} />)}
      </details>
      {!checking &&
        unready.map((key) => {
          const state = authState(data.providers[key]);
          const chosen = providers[key];
          return (
            <Notice
              key={key}
              tone={state === "missing" ? "warn" : "error"}
              title={`${chosen.name} · ${authLabels[state]}`}
              action={
                state === "missing" ? (
                  <button
                    type="button"
                    className="sp-quiet"
                    onClick={() =>
                      void run({ type: "provider-install", provider: key })
                    }
                  >
                    <ExternalLink size={14} aria-hidden="true" /> How to install
                  </button>
                ) : undefined
              }
            >
              {state === "missing" ? (
                "A task runs on it. Install it, sign in with your subscription, then check again."
              ) : state === "unknown" ? (
                "Check again to confirm your subscription sign-in."
              ) : (
                <>
                  A task runs on it. Run <code>{chosen.login}</code> in a
                  terminal and sign in with {chosen.account}, then check again.
                </>
              )}
            </Notice>
          );
        })}
    </Section>
  );
}

function ApiBudget({ provider }: { provider: ApiProvider }) {
  const { data, run } = useDash();
  const config = data.settings.modelApi;
  const saved = config?.spending?.[provider];
  const [values, setValues] = useState({ dailyCents: "", monthlyCents: "" });
  const [editing, setEditing] = useState(false);
  const usage = data.modelApiUsage?.[provider];
  const format = (value: number | undefined) => value === undefined ? "" : (value / 100).toFixed(2);
  const cost = (value: number | undefined) => `$${((value ?? 0) / 1e9).toFixed(3)}`;
  const fields = [["dailyCents", "Daily"], ["monthlyCents", "Monthly"]] as const;
  return (
    <div>
      <h4>{apiProviderNames[provider]}</h4>
      <p>{cost(usage?.todayCostNanos)} today · {cost(usage?.estimatedCostNanos)} this month · UTC</p>
      {editing ? (
        <form onSubmit={async (event) => {
          event.preventDefault();
          const limits = Object.fromEntries(fields.map(([field]) => [
            field, values[field] === "" ? undefined : Math.round(Number(values[field]) * 100),
          ]));
          if (await run({ type: "settings", patch: { modelApi: {
            ...config,
            spending: { ...config?.spending, [provider]: limits },
          } } })) setEditing(false);
        }}>
          {fields.map(([field, label]) => (
            <label key={field}>
              {label} limit (USD)
              <input type="number" min="0" step="0.01" value={values[field]}
                onChange={(event) => setValues({ ...values, [field]: event.currentTarget.value })} />
            </label>
          ))}
          <button type="submit" className="db-button">Save limits</button>
          <button type="button" className="db-button" onClick={() => setEditing(false)}>Cancel</button>
        </form>
      ) : (
        <button type="button" className="db-button" onClick={() => {
          setValues({ dailyCents: format(saved?.dailyCents), monthlyCents: format(saved?.monthlyCents) });
          setEditing(true);
        }}>Edit {apiProviderNames[provider]} limits</button>
      )}
    </div>
  );
}

function ApiKeyRow({ provider }: { provider: ApiProvider }) {
  const { run, data } = useDash();
  const name = apiProviderNames[provider];
  const connected = data.connections.some(({ kind }) => kind === provider);
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState("");
  const [working, setWorking] = useState<"save" | "check" | "remove">();
  const [checked, setChecked] = useState(false);
  const usage = data.modelApiUsage?.[provider];
  const used = usage ? usage.input + usage.output : 0;
  const open = editing || (!connected && Boolean(key));

  async function act(action: "save" | "check" | "remove") {
    setWorking(action);
    setChecked(false);
    try {
      const ok = await run(
        action === "save"
          ? { type: "save-model-api-key", provider, key }
          : action === "check"
            ? { type: "check-model-api-key", provider }
            : { type: "disconnect", id: provider },
      );
      if (ok) {
        setKey("");
        setEditing(false);
        setChecked(action !== "remove");
      }
    } finally {
      setWorking(undefined);
    }
  }

  const status = !connected
    ? "No key"
    : (usage?.blocked?.message ??
      `${checked ? "Key verified" : "Key saved"}${used ? ` · ${tokens.format(used)} tokens this month` : ""}`);

  return (
    <li className={cx(open && "is-editing")}>
      <span className="db-account">
        <strong>
          {name}
          <em className="db-account-kind">API key</em>
        </strong>
        <small role="status">
          <i
            className={cx(
              "sp-status",
              !connected
                ? "is-missing"
                : usage?.blocked
                  ? "is-signed-out"
                  : "is-subscription",
            )}
            aria-hidden="true"
          />
          {status}
        </small>
      </span>
      {!open && (
        <span className="db-account-actions">
          {connected ? (
            <>
              <button
                type="button"
                className="db-link"
                disabled={Boolean(working)}
                onClick={() => void act("check")}
              >
                {working === "check" ? "Checking…" : "Check"}
              </button>
              <button
                type="button"
                className="db-link"
                disabled={Boolean(working)}
                onClick={() => setEditing(true)}
              >
                Replace
              </button>
              <button
                type="button"
                className="db-link"
                disabled={Boolean(working)}
                onClick={() => void act("remove")}
              >
                {working === "remove" ? "Removing…" : "Remove"}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="db-link"
              onClick={() => setEditing(true)}
            >
              Add key
            </button>
          )}
        </span>
      )}
      {open && (
        <div className="db-account-key">
          <CredentialInput
            label={`${name} key`}
            placeholder={provider === "openai" ? "sk-…" : "sk-ant-…"}
            value={key}
            onChange={setKey}
            preventEnter
          />
          <SaveButton
            type="button"
            className="sp-primary sp-small"
            disabled={!key.trim() || Boolean(working)}
            saving={working === "save"}
            onClick={() => void act("save")}
          >
            {working === "save" ? "Checking…" : "Verify and save"}
          </SaveButton>
          <button
            type="button"
            className="db-link"
            disabled={Boolean(working)}
            onClick={() => {
              setEditing(false);
              setKey("");
            }}
          >
            Cancel
          </button>
        </div>
      )}
    </li>
  );
}
