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

// Standard global prices in billionths of a US dollar per token.
type ModelPricing = {
  provider: ApiProvider;
  label: string;
  input: number;
  output: number;
};
export const apiModels = {
  "gpt-6-luna": {
    provider: "openai",
    label: "GPT-6 Luna",
    input: 100,
    output: 500,
  },
  "gpt-6.2-sol": {
    provider: "openai",
    label: "GPT-6.2 Sol",
    input: 2000,
    output: 10000,
  },
  "claude-haiku-5-5": {
    provider: "anthropic",
    label: "Claude Haiku 5.5",
    input: 100,
    output: 500,
  },
  "claude-sonnet-5-5": {
    provider: "anthropic",
    label: "Claude Sonnet 5.5",
    input: 2000,
    output: 10000,
  },
} satisfies Record<string, ModelPricing>;

type BundledApiModel = keyof typeof apiModels;
export type ApiModel = BundledApiModel | `api:${ApiProvider}:${string}`;
export type ApiModelInfo = ModelPricing & {
  id: string;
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
  return isBundledApiModel(id) && apiModels[id].provider === provider
    ? id
    : `api:${provider}:${id}`;
}

export function apiModelIdentity(value: unknown) {
  if (isBundledApiModel(value))
    return { provider: apiModels[value].provider, id: value };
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
  return (
    catalog[provider]?.models.find((model) => model.id === id) ??
    (isBundledApiModel(value)
      ? { ...apiModels[value], id, supportsImages: true }
      : undefined)
  );
}

export function apiModelOptions(
  catalog: ApiModelCatalog,
  provider: ApiProvider,
) {
  const models =
    catalog[provider]?.models ??
    (Object.keys(apiModels) as BundledApiModel[])
      .filter((id) => apiModels[id].provider === provider)
      .map((id) => ({ ...apiModels[id], id, supportsImages: true }));
  return models.map((model) => ({
    target: apiModelTarget(provider, model.id),
    model,
  }));
}

export const supportsApiTask = (model: ApiModelInfo, task: ApiTask) =>
  task !== "cv" || model.supportsImages;

export function routeEffortLevels(
  target: ModelTarget,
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
}
export interface ModelApiUsage {
  month: string;
  input: number;
  output: number;
  blocked?: { message: string; until: string };
}

export function isApiProvider(value: unknown): value is ApiProvider {
  return value === "openai" || value === "anthropic";
}

function isBundledApiModel(value: unknown): value is BundledApiModel {
  return typeof value === "string" && Object.hasOwn(apiModels, value);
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

export function firstApiModel(provider: ApiProvider): ApiModel {
  return provider === "openai" ? "gpt-6-luna" : "claude-haiku-5-5";
}
