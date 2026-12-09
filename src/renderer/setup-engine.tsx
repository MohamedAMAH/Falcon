import type { ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  CreditCard,
  KeyRound,
  Layers,
  ListFilter,
  MailCheck,
} from "lucide-react";
import {
  apiModelIdentity,
  apiModelInfo,
  apiModelOptions,
  apiProviderNames,
  apiProviders,
  apiTasks,
  canUseFallback,
  firstApiModel,
  readSubscriptionTarget,
  routeEffortLevels,
  supportsApiTask,
  type ApiModelCatalog,
  type ApiProvider,
  type ApiTask,
  type ModelRoute,
  type ModelTarget,
} from "../shared/model-api";
import { MAX_CONCURRENT_JOBS } from "../shared/types";
import type { Detection, Provider, SetupDrafts } from "../shared/types";
import { Dropdown } from "./dropdown";
import type { subscriptionModelChoices } from "./model-choices";
import { ModelEffortPicker } from "./model-effort";
import { ChoiceTiles, type Choice } from "./setup-applying";
import { CredentialInput, Stepper } from "./setup/steps";

/* The AI step has four screens, one question each:
   1. choose: what Falcon runs on (subscription, API keys, or both);
   2. connect: only what that choice needs;
   3. jev: the optional Jev pre-filter;
   4. routes: a summary of who does what, with Customize for the cards. */

export type EngineDraft = NonNullable<SetupDrafts["engine"]>;
export type ApiKeys = Record<ApiProvider, string>;
type Change = (change: (current: EngineDraft) => EngineDraft) => void;

const jevOn = (draft: EngineDraft) =>
  Boolean(draft.jev?.sorting || draft.jev?.inbox);
export const keyed = (keys: ApiKeys) =>
  apiProviders.filter((provider) => keys[provider].trim());

export function choiceReady(draft: EngineDraft) {
  return Boolean(draft.heavy);
}

export function connectReady(
  draft: EngineDraft,
  keys: ApiKeys,
  subscription: boolean,
) {
  const api = keyed(keys).length > 0;
  if (draft.heavy === "api") return api;
  if (draft.heavy === "both") return api && subscription;
  return subscription;
}

export function jevReady(draft: EngineDraft, typesafe: string) {
  return !jevOn(draft) || Boolean(typesafe.trim());
}

/* What runs the AI, in words for the Jev screen */
const runsOn = (draft: EngineDraft) =>
  draft.heavy === "api" ? "your API key" : "your subscription";

/* ------------------------------------------------------------------ */
/* Screen 1: choose                                                     */
/* ------------------------------------------------------------------ */

const heavyChoices: Choice<"subscription" | "api" | "both">[] = [
  {
    value: "subscription",
    title: "My subscription",
    text: "Falcon runs on your Codex or Claude plan, at no extra cost. Quickest to set up.",
    need: "A Codex or Claude subscription",
    icon: <CreditCard size={20} aria-hidden="true" />,
  },
  {
    value: "api",
    title: "API keys",
    text: "Pay per use with OpenAI or Anthropic. No plan limits.",
    need: "An OpenAI or Anthropic API key",
    icon: <KeyRound size={20} aria-hidden="true" />,
  },
  {
    value: "both",
    title: "Both",
    text: "Your subscription does the work. An API key takes over when your plan runs out.",
    need: "A subscription and an API key",
    icon: <Layers size={20} aria-hidden="true" />,
  },
];

export function EngineChoice({
  value,
  onChange,
}: {
  value: EngineDraft;
  onChange: Change;
}) {
  return (
    <div className="sp-stack sp-applying sp-engine">
      <ChoiceTiles
        label="What Falcon runs on"
        size="large"
        choices={heavyChoices}
        value={value.heavy}
        onChange={(heavy) =>
          onChange((current) =>
            current.heavy === heavy
              ? current
              : // New defaults are picked for the new choice.
                { ...current, heavy, routes: undefined },
          )
        }
      />

      {/* Always mounted, so it slides closed as well as open. */}
      <div
        className={`sp-collapse${value.heavy === "subscription" ? " is-open" : ""}`}
        inert={value.heavy !== "subscription"}
      >
        <div className="sp-collapse-body">
          <div className="sp-notice is-warn sp-engine-note" role="note">
            <span>
              <strong className="sp-notice-title">
                <AlertTriangle size={16} aria-hidden="true" />
                Your plan’s limits can run out
              </strong>
              <small>
                The first search often brings in hundreds of postings, and
                sorting all of them can use up your subscription for hours.
                Tailoring and applying then wait until it resets. Choosing{" "}
                <strong>Both</strong>, or turning on Jev in a moment, takes
                that load off.
              </small>
            </span>
          </div>
        </div>
      </div>

      <p className="sp-applying-note">
        You can change <strong>everything</strong> later.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Screen 3: Jev (optional)                                             */
/* ------------------------------------------------------------------ */

const jevTasks = [
  {
    task: "sorting" as const,
    title: "Screen postings",
    text: (target: string) =>
      `Drops the clear misfits before ${target} sorts the rest.`,
    sends: "postings and your CV details",
    icon: <ListFilter size={20} aria-hidden="true" />,
  },
  {
    task: "inbox" as const,
    title: "Match replies",
    text: (target: string) =>
      `Links replies in your inbox to the right application, instead of ${target}.`,
    sends: "excerpts from emails that look like replies",
    icon: <MailCheck size={20} aria-hidden="true" />,
  },
];

export function JevChoice({
  value,
  onChange,
  typesafe,
  setTypesafe,
}: {
  value: EngineDraft;
  onChange: Change;
  typesafe: string;
  setTypesafe: (value: string) => void;
}) {
  const on = jevOn(value);
  const target = runsOn(value);
  return (
    <div className="sp-stack sp-applying sp-engine">
      <div
        className="sp-tiles sp-choice-tiles is-small"
        role="group"
        aria-label="What Jev handles"
      >
        {jevTasks.map(({ task, title, text, sends, icon }) => {
          const checked = Boolean(value.jev?.[task]);
          return (
            <button
              key={task}
              type="button"
              role="checkbox"
              aria-checked={checked}
              className="sp-tile sp-choice-tile"
              onClick={() =>
                onChange((current) => ({
                  ...current,
                  jev: { ...current.jev, [task]: !checked },
                }))
              }
            >
              <span className="sp-tile-mark">
                {checked && (
                  <Check size={13} strokeWidth={3} aria-hidden="true" />
                )}
              </span>
              <span className="sp-choice-icon">{icon}</span>
              <strong>{title}</strong>
              <span className="sp-choice-text">{text(target)}</span>
              <span className="sp-choice-need">
                Sends TypeSafe: <b>{sends}</b>.
              </span>
            </button>
          );
        })}
      </div>

      <div className={`sp-collapse${on ? " is-open" : ""}`} inert={!on}>
        <div className="sp-collapse-body">
          <div className="sp-engine-jev-key">
            <CredentialInput
              label="TypeSafe API key"
              showLabel
              value={typesafe}
              onChange={setTypesafe}
            />
          </div>
        </div>
      </div>

      <p className="sp-applying-note">
        Pick one, both, or neither. When Jev is unsure, {target} decides.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Screen 2: API keys (required for "API keys", optional otherwise)     */
/* ------------------------------------------------------------------ */

export function ApiKeyFields({
  keys,
  setKey,
}: {
  keys: ApiKeys;
  setKey: (provider: ApiProvider, key: string) => void;
}) {
  return (
    <div className="sp-stack">
      {apiProviders.map((provider) => (
        <CredentialInput
          key={provider}
          label={`${apiProviderNames[provider]} key`}
          showLabel
          value={keys[provider]}
          onChange={(key) => setKey(provider, key)}
          placeholder={provider === "openai" ? "sk-…" : "sk-ant-…"}
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Screen 3: who does what                                              */
/* ------------------------------------------------------------------ */

const taskLimit = {
  sorting: "concurrency",
  tailoring: "tailoringConcurrency",
  applying: "applyingConcurrency",
} as const;
const taskHint: Record<ApiTask, string> = {
  cv: "Reads your CV, extracts relevant information and prepares its translation.",
  sorting: "Checks how well each posting fits.",
  tailoring: "Adapts your CV and cover letter to each job.",
  applying: "Fills in application forms from your answers.",
  inbox: "Links replies to your applications.",
};
const lightTasks: ApiTask[] = ["sorting", "inbox"];
const perMillion = (nanos: number) => `$${(nanos / 1000).toFixed(2)}`;

type Subscriptions = ReturnType<typeof subscriptionModelChoices>;

function taskModels(
  catalog: ApiModelCatalog,
  providers: ApiProvider[],
  task: ApiTask,
) {
  return providers.flatMap((provider) =>
    apiModelOptions(catalog, provider)
      .filter(({ model }) => supportsApiTask(model, task))
      .sort(
        (a, b) =>
          a.model.input - b.model.input ||
          a.model.label.localeCompare(b.model.label),
      ),
  );
}

const targetValid = (
  target: ModelTarget | undefined,
  subscriptions: Subscriptions,
  models: ReturnType<typeof taskModels>,
  defaultProvider: Provider,
) => {
  if (target === undefined) return true;
  const choice = readSubscriptionTarget(target, defaultProvider);
  if (choice)
    return subscriptions.some(
      ({ provider, options }) =>
        provider === choice.provider &&
        (!choice.model || options.some(({ value }) => value === target)),
    );
  return models.some((item) => item.target === target);
};

export function routesReady(
  draft: EngineDraft,
  tasks: readonly { task: ApiTask }[],
  subscriptions: Subscriptions,
  keys: ApiKeys,
  defaultProvider: Provider,
  catalog: ApiModelCatalog,
) {
  const providers = keyed(keys);
  return tasks.every(({ task }) => {
    const route = draft.routes?.[task];
    const models = taskModels(catalog, providers, task);
    return (
      route &&
      (!route.fallback ||
        canUseFallback(route.primary, route.fallback, defaultProvider)) &&
      targetValid(route.primary, subscriptions, models, defaultProvider) &&
      targetValid(route.fallback, subscriptions, models, defaultProvider)
    );
  });
}

export function withDefaultRoutes(
  draft: EngineDraft,
  subscriptions: Subscriptions,
  keys: ApiKeys,
  defaultProvider: Provider,
  catalog: ApiModelCatalog,
): EngineDraft {
  const providers = keyed(keys);
  const provider = providers[0];
  const subscription = subscriptions.find(
    ({ provider }) => provider === defaultProvider,
  );
  const routes = { ...draft.routes };
  for (const { task } of apiTasks) {
    const current = routes[task];
    const models = taskModels(catalog, providers, task);
    const recommended =
      provider &&
      (lightTasks.includes(task)
        ? firstApiModel(provider)
        : provider === "openai"
          ? "gpt-6.2-sol"
          : "claude-sonnet-5-5");
    const preferred =
      models.find(({ target }) => target === recommended)?.target ??
      models[0]?.target;
    const sub = subscription?.model(task);
    const apiFirst = draft.heavy === "api" && preferred !== undefined;
    const primary =
      current &&
      targetValid(current.primary, subscriptions, models, defaultProvider)
        ? current.primary
        : ((apiFirst ? preferred : sub) ?? "subscription");
    const fallback = current ? current.fallback : apiFirst ? sub : preferred;
    routes[task] = {
      primary,
      ...(current?.effort && primary === current.primary && { effort: current.effort }),
      ...(fallback &&
        canUseFallback(primary, fallback, defaultProvider) &&
        targetValid(fallback, subscriptions, models, defaultProvider) && {
          fallback,
        }),
    };
  }
  return { ...draft, routes };
}

type LimitField = (typeof taskLimit)[keyof typeof taskLimit];

export function AiRoutes({
  value,
  onChange,
  tasks,
  providers,
  catalog,
  detections,
  subscriptions,
  defaultProvider,
  limits,
  onLimit,
  note,
}: {
  value: EngineDraft;
  onChange: Change;
  tasks: readonly { task: ApiTask; label: string }[];
  /* API providers whose models can be picked (a key is entered or saved) */
  providers: ApiProvider[];
  catalog: ApiModelCatalog;
  detections: Partial<Record<Provider, Detection>>;
  subscriptions: Subscriptions;
  defaultProvider: Provider;
  limits: Record<LimitField, number>;
  onLimit: (field: LimitField, value: number) => void;
  /* Replaces the "You can change everything later." ending of the note */
  note?: ReactNode;
}) {
  const subscriptionOptions = subscriptions.flatMap(({ options }) => options);
  const preferred = subscriptions.find(
    ({ provider }) => provider === defaultProvider,
  );
  const unavailable = (target: ModelTarget) => ({
    value: target,
    label:
      readSubscriptionTarget(target, defaultProvider)?.model ??
      apiModelInfo(target, catalog)?.label ??
      apiModelIdentity(target)?.id ??
      "Subscription",
    detail: "Unavailable. Check your connection.",
    disabled: true,
  });
  const limitOf = (task: ApiTask) =>
    task in taskLimit ? taskLimit[task as keyof typeof taskLimit] : undefined;
  const total = tasks.reduce((sum, { task }) => {
    const field = limitOf(task);
    return field ? sum + limits[field] : sum;
  }, 0);

  return (
    <div className="sp-stack sp-applying">
      <ul className="sp-routes" aria-label="Who does what">
        {tasks.map(({ task, label }) => {
          const options = [
            ...subscriptionOptions,
            ...taskModels(catalog, providers, task).map(
              ({ target, model }) => ({
                value: target,
                label: model.label,
                detail: `${apiProviderNames[model.provider]} · ${perMillion(model.input)} in, ${perMillion(model.output)} out per million tokens`,
              }),
            ),
          ];
          const route: ModelRoute = value.routes?.[task] ?? {
            primary: "subscription",
          };
          const set = (next: ModelRoute) =>
            onChange((current) => ({
              ...current,
              routes: { ...current.routes, [task]: next },
            }));
          const target = (choice: ModelTarget) =>
            choice === "subscription"
              ? (preferred?.model(task) ?? choice)
              : choice;
          const primary = target(route.primary);
          const fallback = route.fallback && target(route.fallback);
          const effortLevels = routeEffortLevels(primary, catalog, detections);
          const primaryOptions = options.some(({ value }) => value === primary)
            ? options
            : [...options, unavailable(primary)];
          const fallbackOptions = [
            { value: "none" as const, label: "No fallback" },
            ...options.filter(({ value }) =>
              canUseFallback(primary, value, defaultProvider),
            ),
            ...(fallback && !options.some(({ value }) => value === fallback)
              ? [unavailable(fallback)]
              : []),
          ];
          const limit = limitOf(task);
          const jev =
            (task === "sorting" && value.jev?.sorting) ||
            (task === "inbox" && value.jev?.inbox);
          return (
            <li className={effortLevels.length || route.effort ? "sp-route has-effort" : "sp-route"} key={task}>
              <span className="sp-route-task">
                <strong>{label}</strong>
                <small>{taskHint[task]}</small>
                {jev && (
                  <em className="sp-route-jev">
                    {task === "sorting"
                      ? "Jev screens postings first"
                      : "Jev matches replies first"}
                  </em>
                )}
              </span>
              <span className="sp-field sp-route-model">
                <span className="sp-field-label">Model</span>
                <Dropdown<ModelTarget>
                  appearance="setup"
                  label={`${label} model`}
                  value={primary}
                  options={primaryOptions}
                  placeholder="Choose a model"
                  onChange={(choice) =>
                    set({
                      primary: choice,
                      ...(fallback &&
                        canUseFallback(choice, fallback, defaultProvider) && {
                          fallback,
                        }),
                    })
                  }
                />
              </span>
              <ModelEffortPicker
                label={label}
                levels={effortLevels}
                value={route.effort}
                onChange={(effort) => set({ primary, fallback, effort })}
              />
              <span className="sp-field sp-route-fallback">
                <span className="sp-field-label">Fallback</span>
                <Dropdown<ModelTarget | "none">
                  appearance="setup"
                  label={`${label} fallback`}
                  value={fallback ?? "none"}
                  options={fallbackOptions}
                  onChange={(choice) =>
                    set({
                      primary,
                      effort: route.effort,
                      ...(choice !== "none" && { fallback: choice }),
                    })
                  }
                />
              </span>
              <span className="sp-field sp-route-limit">
                <span className="sp-field-label">At once</span>
                {limit ? (
                  <Stepper
                    label={`${label} at once`}
                    value={limits[limit]}
                    min={1}
                    max={MAX_CONCURRENT_JOBS}
                    unit={limits[limit] === 1 ? "job" : "jobs"}
                    onChange={(next) => onLimit(limit, next)}
                  />
                ) : (
                  <small>One at a time</small>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="sp-applying-note">
        Up to <strong>{total} jobs at once</strong>. The fallback takes over
        when the model is unavailable or reaches a limit.{" "}
        {note ?? (
          <>
            You can change <strong>everything</strong> later.
          </>
        )}
      </p>
    </div>
  );
}

/* The routes screen opens on this summary: one row per task with the model
   Falcon picked and its fallback. Customize swaps in the cards above. */
export function RoutesSummary({
  value,
  tasks,
  catalog,
  subscriptions,
  defaultProvider,
  onCustomize,
}: {
  value: EngineDraft;
  tasks: readonly { task: ApiTask; label: string }[];
  catalog: ApiModelCatalog;
  subscriptions: Subscriptions;
  defaultProvider: Provider;
  onCustomize: () => void;
}) {
  const preferred = subscriptions.find(
    ({ provider }) => provider === defaultProvider,
  );
  const subscriptionOptions = subscriptions.flatMap(({ options }) => options);
  const name = (target: ModelTarget, task: ApiTask) => {
    const resolved =
      target === "subscription" ? (preferred?.model(task) ?? target) : target;
    const api = apiModelInfo(resolved, catalog);
    return (
      subscriptionOptions.find(({ value }) => value === resolved)?.label ??
      (api
        ? `${api.label} · ${apiProviderNames[api.provider]}`
        : (readSubscriptionTarget(resolved, defaultProvider)?.model ??
          "Your subscription"))
    );
  };

  return (
    <div className="sp-stack sp-applying">
      <ul className="sp-list sp-route-summary" aria-label="Who does what">
        {tasks.map(({ task, label }) => {
          const route = value.routes?.[task] ?? { primary: "subscription" };
          const jev =
            (task === "sorting" && value.jev?.sorting) ||
            (task === "inbox" && value.jev?.inbox);
          return (
            <li key={task}>
              <span>
                <strong>{label}</strong>
                <small>{taskHint[task]}</small>
              </span>
              <span className="sp-route-pick">
                <b>{name(route.primary, task)}</b>
                <small>
                  {jev && "After Jev"}
                  {jev && route.fallback && " · "}
                  {route.fallback && `Fallback: ${name(route.fallback, task)}`}
                </small>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="sp-route-summary-foot">
        <p className="sp-applying-note">
          Falcon picked these from what you connected. You can change{" "}
          <strong>everything</strong> later.
        </p>
        <button type="button" className="sp-ghost sp-compact-action" onClick={onCustomize}>
          Customize
        </button>
      </div>
    </div>
  );
}
