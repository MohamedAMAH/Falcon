import type { Detection, Provider } from "./types.js";

export type ReasoningEffort = string;

export function modelEffortLevels(value: unknown): ReasoningEffort[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value.filter(
        (effort): effort is string =>
          typeof effort === "string" && /^[a-z][a-z0-9_-]{0,31}$/.test(effort),
      ),
    ),
  ];
}

export const apiProviders = ["openai", "anthropic"] as const;
export type ApiProvider = (typeof apiProviders)[number];
export const apiProviderNames: Record<ApiProvider, string> = {
  openai: "OpenAI API",
  anthropic: "Anthropic API",
};

// Older workspaces stored these model IDs without a provider prefix.
// The mapping identifies saved routes and supplies no catalog entries.
const legacyApiProviders = {
  "gpt-6-luna": "openai",
  "gpt-6.2-sol": "openai",
  "claude-haiku-5-5": "anthropic",
  "claude-sonnet-5-5": "anthropic",
} as const satisfies Record<string, ApiProvider>;
type LegacyApiModel = keyof typeof legacyApiProviders;
export type ApiModel = LegacyApiModel | `api:${ApiProvider}:${string}`;
export type ApiModelInfo = {
  id: string;
  provider: ApiProvider;
  label: string;
  family?: string;
  releaseDate?: string;
  alias?: boolean;
  experimental?: boolean;
  // Standard prices in billionths of a US dollar per token.
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
  supportsImages: boolean;
  maxOutput?: number;
  efforts?: readonly ReasoningEffort[];
};
export type ApiModelCatalog = Partial<
  Record<
    ApiProvider,
    {
      updatedAt: number;
      models: ApiModelInfo[];
    }
  >
>;

export function apiModelTarget(provider: ApiProvider, id: string): ApiModel {
  return isLegacyApiModel(id) && legacyApiProviders[id] === provider
    ? id
    : `api:${provider}:${id}`;
}

export function apiModelIdentity(value: unknown) {
  if (isLegacyApiModel(value))
    return { provider: legacyApiProviders[value], id: value };
  if (typeof value !== "string") return;
  const parsed =
    /^api:(openai|anthropic):([A-Za-z0-9][A-Za-z0-9._-]{0,119})$/.exec(value);
  if (parsed) return { provider: parsed[1] as ApiProvider, id: parsed[2] };
}

export function apiModelInfo(
  value: unknown,
  catalog: ApiModelCatalog = {},
): ApiModelInfo | undefined {
  const identity = apiModelIdentity(value);
  if (!identity) return;
  const { provider, id } = identity;
  return catalog[provider]?.models.find((model) => model.id === id);
}

export function apiModelOptions(
  catalog: ApiModelCatalog,
  provider: ApiProvider,
) {
  const models = catalog[provider]?.models ?? [];
  return models.map((model) => ({
    target: apiModelTarget(provider, model.id),
    model,
  }));
}

export const supportsApiTask = (model: ApiModelInfo, task: ApiTask) =>
  task !== "cv" || model.supportsImages;

const preferredApiFamilies: Record<ApiProvider, Record<ApiTask, string>> = {
  openai: {
    cv: "gpt-sol",
    sorting: "gpt-luna",
    tailoring: "gpt-terra",
    applying: "gpt-terra",
    inbox: "gpt-luna",
  },
  anthropic: {
    cv: "claude-sonnet",
    sorting: "claude-haiku",
    tailoring: "claude-sonnet",
    applying: "claude-sonnet",
    inbox: "claude-haiku",
  },
};

export function defaultApiModel(catalog: ApiModelCatalog, provider: ApiProvider, task: ApiTask) {
  const family = preferredApiFamilies[provider][task];
  return apiModelOptions(catalog, provider)
    .filter(({ model }) =>
      model.family === family && model.releaseDate &&
      !model.alias && !model.experimental && supportsApiTask(model, task),
    )
    .sort((a, b) =>
      b.model.releaseDate!.localeCompare(a.model.releaseDate!) ||
      b.model.id.localeCompare(a.model.id, "en", { numeric: true }),
    )[0]?.target;
}

export function routeEffortLevels(
  target: ModelTarget | undefined,
  catalog: ApiModelCatalog | undefined,
  detections: Partial<Record<Provider, Detection>>,
) {
  const api = apiModelInfo(target, catalog);
  if (api) return api.efforts ?? [];
  const subscription = readSubscriptionTarget(target, "codex");
  if (!subscription?.model) return [];
  return detections[subscription.provider]?.models?.find(({ id }) =>
    id === subscription.model,
  )?.efforts ?? [];
}
export type SubscriptionTarget = `sub:${Provider}:${string}`;
export type ModelTarget = "subscription" | SubscriptionTarget | ApiModel;

export const subscriptionProviders = ["codex", "claude"] as const;
export const subscriptionLabels: Record<Provider, string> = {
  codex: "Codex",
  claude: "Claude Code",
};

export const subscriptionTarget = (
  provider: Provider,
  model: string,
): SubscriptionTarget => `sub:${provider}:${model}`;

export function readSubscriptionTarget(
  target: unknown,
  defaultProvider: Provider,
): { provider: Provider; model?: string } | undefined {
  if (target === "subscription") return { provider: defaultProvider };
  if (typeof target !== "string") return;
  const parsed = /^sub:(codex|claude):(.+)$/.exec(target);
  if (parsed) return { provider: parsed[1] as Provider, model: parsed[2] };
}

export function canUseFallback(
  primary: ModelTarget,
  fallback: ModelTarget,
  defaultProvider: Provider,
) {
  const subscription = readSubscriptionTarget(primary, defaultProvider);
  return (
    primary !== fallback &&
    (!subscription ||
      readSubscriptionTarget(fallback, defaultProvider)?.provider !==
        subscription.provider)
  );
}
export const apiTasks = [
  { task: "cv", label: "CV analysis and translation" },
  { task: "sorting", label: "Sorting" },
  { task: "tailoring", label: "Tailoring" },
  { task: "applying", label: "Applying" },
  { task: "inbox", label: "Inbox matching" },
] as const;
export type ApiTask = (typeof apiTasks)[number]["task"];
export const taskModelKey = {
  cv: "cvModels",
  sorting: "models",
  tailoring: "tailoringModels",
  applying: "applyingModels",
  inbox: "inboxModels",
} as const satisfies Record<ApiTask, string>;
export type ModelRoute = {
  primary: ModelTarget;
  fallback?: ModelTarget;
  effort?: ReasoningEffort;
};
export interface ModelApiSettings {
  routes?: Partial<Record<ApiTask, ModelRoute>>;
  spending?: Partial<Record<ApiProvider, { dailyCents?: number; monthlyCents?: number }>>;
}
export interface ModelApiUsage {
  month: string;
  input: number;
  output: number;
  estimatedCostNanos?: number;
  todayCostNanos?: number;
  unpricedTokens?: number;
  blocked?: { message: string; until: string };
}

export function isApiProvider(value: unknown): value is ApiProvider {
  return value === "openai" || value === "anthropic";
}

function isLegacyApiModel(value: unknown): value is LegacyApiModel {
  return typeof value === "string" && Object.hasOwn(legacyApiProviders, value);
}

export function isApiModel(value: unknown): value is ApiModel {
  return apiModelIdentity(value) !== undefined;
}

export function modelRoute(
  settings: ModelApiSettings | undefined,
  task: ApiTask,
): ModelRoute {
  return settings?.routes?.[task] ?? { primary: "subscription" };
}

export function usesApi(route: ModelRoute) {
  return isApiModel(route.primary) || isApiModel(route.fallback);
}

export function routedSubscriptions(
  config: ModelApiSettings | undefined,
  defaultProvider: Provider,
) {
  const used = new Set<Provider>();
  for (const { task } of apiTasks) {
    const { primary, fallback } = modelRoute(config, task);
    for (const target of [primary, fallback]) {
      const selected = readSubscriptionTarget(target, defaultProvider);
      if (selected) used.add(selected.provider);
    }
  }
  return used;
}
