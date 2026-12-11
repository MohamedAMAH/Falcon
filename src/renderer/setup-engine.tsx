import { useState } from "react";
import {
  AlertTriangle,
  CreditCard,
  KeyRound,
  Layers,
  RotateCcw,
} from "lucide-react";
import {
  apiModelIdentity,
  apiModelInfo,
  apiModelOptions,
  apiProviderNames,
  apiProviders,
  apiTasks,
  canUseFallback,
  defaultApiModel,
  readSubscriptionTarget,
  routeEffortLevels,
  supportsApiTask,
  type ApiModelCatalog,
  type ApiProvider,
  type ApiTask,
  type ModelRoute,
  type ModelTarget,
} from "../shared/model-api";
import { MAX_CONCURRENCY } from "../shared/types";
import type { Detection, Provider, SetupDrafts } from "../shared/types";
import { Dropdown } from "./dropdown";
import type { subscriptionModelChoices } from "./model-choices";
import { effortLabel } from "./model-effort";
import { ChoiceTiles, type Choice } from "./setup-applying";
import { Field, KeyWithTest, Question, YesNo } from "./setup/steps";

/* The AI step has four screens, one question each:
   1. choose: what Falcon runs on (subscription, API keys, or both);
   2. connect: only what that choice needs;
   3. jev: the optional Jev pre-filter;
   4. routes: a summary of who does what, with Customize for the cards. */

type EngineDraft = NonNullable<SetupDrafts["engine"]>;
type ApiKeys = Record<ApiProvider, string>;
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
      <Question title="What should Falcon run on?">
        <ChoiceTiles
          label="What should Falcon run on?"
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
      </Question>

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

    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Screen 3: Jev (optional)                                             */
/* ------------------------------------------------------------------ */

const jevTasks = [
  {
    task: "sorting" as const,
    question: "Screen postings with Jev?",
    text: (target: string) =>
      `Drops the clear misfits before ${target} sorts the rest.`,
    sends: "Postings and your CV details go to Jev.",
  },
  {
    task: "inbox" as const,
    question: "Match replies with Jev?",
    text: (target: string) =>
      `Links replies in your inbox to the right application, instead of ${target}.`,
    sends: "Excerpts from emails that look like replies go to Jev.",
  },
];

export function JevChoice({
  value,
  onChange,
  typesafe,
  setTypesafe,
  onTestKey,
  verified,
}: {
  value: EngineDraft;
  onChange: Change;
  typesafe: string;
  setTypesafe: (value: string) => void;
  onTestKey: (key: string) => Promise<boolean>;
  verified: boolean;
}) {
  const on = jevOn(value);
  const target = runsOn(value);
  return (
    <div className="sp-stack sp-applying sp-engine">
      {jevTasks.map(({ task, question, text, sends }) => (
        <Question key={task} title={question} hint={`${text(target)} ${sends}`}>
          <YesNo
            label={question}
            value={Boolean(value.jev?.[task])}
            onChange={(yes) =>
              onChange((current) => ({
                ...current,
                jev: { ...current.jev, [task]: yes },
              }))
            }
          />
        </Question>
      ))}

      <div className={`sp-collapse${on ? " is-open" : ""}`} inert={!on}>
        <div className="sp-collapse-body">
          <div className="sp-engine-jev-key">
            <KeyWithTest
              label="Jev API key"
              value={typesafe}
              onChange={setTypesafe}
              onTest={onTestKey}
              verified={verified}
            />
            <small>
              Jev only does what you turned on above. When it is unsure about
              a posting or a reply, or cannot be reached, {target} takes over,
              so nothing is skipped. Falcon keeps the key in your system’s
              secret store.
            </small>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Screen 2: API keys (required for "API keys", optional otherwise)     */
/* ------------------------------------------------------------------ */

export function ApiKeyFields({
  keys,
  setKey,
  onTest,
  verifiedKeys,
}: {
  keys: ApiKeys;
  setKey: (provider: ApiProvider, key: string) => void;
  onTest: (provider: ApiProvider, key: string) => Promise<boolean>;
  verifiedKeys: ApiKeys;
}) {
  return (
    <div className="sp-stack sp-api-key-fields">
      {apiProviders.map((provider) => (
        <KeyWithTest
          key={provider}
          label={`${apiProviderNames[provider]} key`}
          value={keys[provider]}
          onChange={(key) => setKey(provider, key)}
          onTest={(key) => onTest(provider, key)}
          verified={Boolean(verifiedKeys[provider])}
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
const perMillion = (nanos: number) => `${(nanos / 1000).toFixed(2)}`;
const providerNames: Record<Provider, string> = {
  codex: "Codex",
  claude: "Claude Code",
};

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
    const preferred = provider && defaultApiModel(catalog, provider, task);
    const sub = subscription?.model(task);
    const apiFirst = draft.heavy === "api";
    const primary =
      current &&
      targetValid(current.primary, subscriptions, models, defaultProvider)
        ? current.primary
        : apiFirst ? preferred : sub;
    if (!primary) {
      delete routes[task];
      continue;
    }
    const fallback = current ? current.fallback : draft.heavy === "both" ? preferred : undefined;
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

/* Who does each task, on one page: a table with one row per task. Every
   row shows the model, its effort (when the model has levels), a backup
   and how many jobs run at once, all editable in place. */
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
  onReset,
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
  /** Puts Falcon's own picks back; shown as a link under the table */
  onReset?: () => void;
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

  const rows = tasks.map(({ task, label }) => {
    const options = [
      ...subscriptionOptions,
      ...taskModels(catalog, providers, task).map(({ target, model }) => ({
        value: target,
        label: model.label,
        detail: `${apiProviderNames[model.provider]} · ${perMillion(model.input)} in, ${perMillion(model.output)} out per million tokens`,
      })),
    ];
    const route: ModelRoute = value.routes?.[task] ?? { primary: "subscription" };
    const resolve = (choice: ModelTarget) =>
      choice === "subscription" ? (preferred?.model(task) ?? choice) : choice;
    const primary = resolve(route.primary);
    const fallback = route.fallback && resolve(route.fallback);
    return {
      task,
      label,
      route,
      primary,
      fallback,
      options,
      levels: routeEffortLevels(primary, catalog, detections),
    };
  });
  const showEffort = rows.some(({ levels, route }) => levels.length || route.effort);

  return (
    <div className="sp-stack sp-applying">
      <div
        className={`sp-task-table${showEffort ? " has-effort" : ""}`}
        role="table"
        aria-label="Who does each task"
      >
        <div className="sp-task-row is-head" role="row">
          <span role="columnheader">Task</span>
          <span role="columnheader">Model</span>
          {showEffort && <span role="columnheader">Effort</span>}
          <span role="columnheader">Backup</span>
          <span role="columnheader">At once</span>
        </div>
        {rows.map(({ task, label, route, primary, fallback, options, levels }) => {
          const set = (next: ModelRoute) =>
            onChange((current) => ({
              ...current,
              routes: { ...current.routes, [task]: next },
            }));
          const primaryOptions = options.some(({ value }) => value === primary)
            ? options
            : [...options, unavailable(primary)];
          const backupOptions = [
            { value: "none" as const, label: "No backup" },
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
            <div className="sp-task-row" role="row" key={task}>
              <span className="sp-task-name" role="rowheader">
                <strong>{label}</strong>
                <small>{taskHint[task]}</small>
                {jev && (
                  <em className="sp-route-jev">
                    {task === "sorting" ? "Jev screens first" : "Jev matches first"}
                  </em>
                )}
              </span>
              <span role="cell">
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
              {showEffort && (
                <span role="cell">
                  {levels.length || route.effort ? (
                    <Dropdown
                      appearance="setup"
                      label={`${label} effort`}
                      value={route.effort ?? ""}
                      options={[
                        { value: "", label: "Default" },
                        ...levels.map((level) => ({
                          value: level,
                          label: effortLabel(level),
                        })),
                        ...(route.effort && !levels.includes(route.effort)
                          ? [{ value: route.effort, label: "Unavailable", disabled: true }]
                          : []),
                      ]}
                      onChange={(effort) =>
                        set({ primary, fallback, effort: effort || undefined })
                      }
                    />
                  ) : (
                    <span className="sp-task-none">Default</span>
                  )}
                </span>
              )}
              <span role="cell">
                <Dropdown<ModelTarget | "none">
                  appearance="setup"
                  label={`${label} backup`}
                  value={fallback ?? "none"}
                  options={backupOptions}
                  onChange={(choice) =>
                    set({
                      primary,
                      effort: route.effort,
                      ...(choice !== "none" && { fallback: choice }),
                    })
                  }
                />
              </span>
              <span role="cell">
                {limit ? (
                  <JobsField
                    label={`${label} at once`}
                    value={limits[limit]}
                    max={MAX_CONCURRENCY[limit]}
                    disabled={false}
                    onChange={(next) => onLimit(limit, next)}
                  />
                ) : (
                  <span className="sp-task-none">One at a time</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
      <div className="sp-task-foot">
        <p className="sp-applying-note">
          Up to <strong>{total} jobs at once</strong>. The backup takes over
          when the model is unavailable or reaches its limit.
        </p>
        {onReset && (
          <button
            type="button"
            className="sp-ghost sp-compact-action"
            onClick={onReset}
          >
            <RotateCcw size={13} aria-hidden="true" /> Use Falcon’s picks
          </button>
        )}
      </div>
    </div>
  );
}

/* Setup's "Who does each task": one question per task, answered with a
   model picker, like every other setup page. A backup is only asked when
   the user picked "Both"; effort and jobs at once keep Falcon's defaults
   here and can be changed later on the dashboard. */
const taskQuestions: Record<Exclude<ApiTask, "cv">, { title: string; hint: string }> = {
  sorting: {
    title: "Which model should sort postings?",
    hint: "It checks how well each posting fits you.",
  },
  tailoring: {
    title: "Which model should tailor your CV?",
    hint: "It adapts your CV and cover letter to each job.",
  },
  applying: {
    title: "Which model should fill in applications?",
    hint: "It fills in application forms from your answers.",
  },
  inbox: {
    title: "Which model should match replies?",
    hint: "It links replies in your inbox to your applications.",
  },
};

export function TaskModels({
  value,
  onChange,
  tasks,
  providers,
  catalog,
  detections,
  subscriptions,
  defaultProvider,
  backup,
  limits,
  onLimit,
}: {
  value: EngineDraft;
  onChange: Change;
  tasks: readonly { task: ApiTask; label: string }[];
  providers: ApiProvider[];
  catalog: ApiModelCatalog;
  detections: Partial<Record<Provider, Detection>>;
  subscriptions: Subscriptions;
  defaultProvider: Provider;
  /** Ask for a backup model too ("Both": the API key takes over) */
  backup: boolean;
  limits: Record<LimitField, number>;
  onLimit: (field: LimitField, value: number) => void;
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
  /* What the chosen model costs, in words */
  const modelHint = (target: ModelTarget | undefined) => {
    const api = apiModelInfo(target, catalog);
    if (api)
      return `Billed to your ${apiProviderNames[api.provider]} key: ${perMillion(api.input)} in and ${perMillion(api.output)} out per million tokens.`;
    const plan = readSubscriptionTarget(target, defaultProvider);
    return plan
      ? `Runs on your ${providerNames[plan.provider]} plan, at no extra cost.`
      : "Choose a model for this task.";
  };

  return (
    <div className="sp-stack sp-task-models">
      {tasks.map(({ task, label }) => {
        if (task === "cv") return null;
        const options = [
          ...subscriptionOptions,
          ...taskModels(catalog, providers, task).map(({ target, model }) => ({
            value: target,
            label: `${model.label} · ${apiProviderNames[model.provider]}`,
            detail: `${perMillion(model.input)} in, ${perMillion(model.output)} out per million tokens`,
          })),
        ];
        const route = value.routes?.[task];
        const resolve = (choice: ModelTarget) =>
          choice === "subscription"
            ? (preferred?.model(task) ?? choice)
            : choice;
        const primary = route && resolve(route.primary);
        const fallback = route?.fallback && resolve(route.fallback);
        const levels = routeEffortLevels(primary, catalog, detections);
        const limit =
          task in taskLimit ? taskLimit[task as keyof typeof taskLimit] : undefined;
        const set = (next: ModelRoute) =>
          onChange((current) => ({
            ...current,
            routes: { ...current.routes, [task]: next },
          }));
        const jev =
          (task === "sorting" && value.jev?.sorting) ||
          (task === "inbox" && value.jev?.inbox);
        return (
          <Question
            key={task}
            title={taskQuestions[task].title}
            hint={`${taskQuestions[task].hint}${
              jev
                ? task === "sorting"
                  ? " Jev screens the postings first."
                  : " Jev looks at the replies first."
                : ""
            }`}
          >
            <div className="sp-task-fields">
              <Field label="Model" hint={modelHint(primary)}>
                <Dropdown<ModelTarget | "">
                  appearance="setup"
                  label={`${label} model`}
                  value={primary ?? ""}
                  options={
                    primary && !options.some(({ value }) => value === primary)
                      ? [...options, unavailable(primary)]
                      : options
                  }
                  placeholder="Choose a model"
                  onChange={(choice) =>
                    choice && set({
                      primary: choice,
                      ...(fallback &&
                        canUseFallback(choice, fallback, defaultProvider) && {
                          fallback,
                        }),
                    })
                  }
                />
              </Field>
              <Field
                label="Effort"
                hint={
                  levels.length
                    ? "Higher thinks longer: better answers, but slower."
                    : "This model has no effort setting."
                }
              >
                <Dropdown
                  appearance="setup"
                  label={`${label} effort`}
                  value={route?.effort ?? ""}
                  options={[
                    { value: "", label: "Default" },
                    ...levels.map((level) => ({
                      value: level,
                      label: effortLabel(level),
                    })),
                    ...(route?.effort && !levels.includes(route.effort)
                      ? [{ value: route.effort, label: "Unavailable", disabled: true }]
                      : []),
                  ]}
                  onChange={(effort) =>
                    primary && set({ primary, fallback, effort: effort || undefined })
                  }
                />
              </Field>
              <Field
                label="Jobs at once"
                hint={
                  limit
                    ? `Jobs it works on side by side, 1 to ${MAX_CONCURRENCY[limit]}. More is faster.`
                    : "Always one at a time."
                }
              >
                <JobsField
                  label={`${label} jobs at once`}
                  value={limit ? limits[limit] : 1}
                  max={limit ? MAX_CONCURRENCY[limit] : 1}
                  disabled={!limit}
                  onChange={(next) => limit && onLimit(limit, next)}
                />
              </Field>
              {backup && (
                <Field
                  label="When your plan runs out"
                  hint="This model takes over until your plan resets."
                >
                  <Dropdown<ModelTarget | "none">
                    appearance="setup"
                    label={`${label} backup`}
                    value={fallback ?? "none"}
                    options={[
                      { value: "none" as const, label: "Wait for the plan" },
                      ...options.filter(({ value }) =>
                        primary && canUseFallback(primary, value, defaultProvider),
                      ),
                      ...(fallback &&
                      !options.some(({ value }) => value === fallback)
                        ? [unavailable(fallback)]
                        : []),
                    ]}
                    onChange={(choice) =>
                      primary && set({
                        primary,
                        effort: route?.effort,
                        ...(choice !== "none" && { fallback: choice }),
                      })
                    }
                  />
                </Field>
              )}
            </div>
          </Question>
        );
      })}
    </div>
  );
}

/* A plain number field for jobs at once: digits only, no arrows, kept
   between 1 and the limit when the field is left. */
export function JobsField({
  label,
  value,
  max,
  disabled,
  onChange,
  commitOnBlur = false,
}: {
  label: string;
  value: number;
  max: number;
  disabled: boolean;
  onChange: (value: number) => void;
  commitOnBlur?: boolean;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      className="sp-input sp-input-jobs"
      type="text"
      inputMode="numeric"
      maxLength={String(max).length}
      aria-label={label}
      disabled={disabled}
      value={typed ?? String(value)}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, "");
        setTyped(digits);
        const number = Number(digits);
        if (!commitOnBlur && digits && number >= 1 && number <= max) onChange(number);
      }}
      onKeyDown={(event) => {
        if (commitOnBlur && event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      onBlur={() => {
        const number = Math.min(max, Math.max(1, Number(typed ?? value) || 1));
        setTyped(null);
        if (!commitOnBlur || (typed !== null && number !== value)) onChange(number);
      }}
    />
  );
}
