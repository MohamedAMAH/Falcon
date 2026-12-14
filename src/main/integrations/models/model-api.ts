import { createHash } from "node:crypto";
import {
  apiModelIdentity,
  apiModelInfo,
  apiProviderNames,
  apiProviders,
  supportsApiTask,
  type ApiModel,
  type ApiModelCatalog,
  type ApiModelInfo,
  type ApiProvider,
  type ApiTask,
  type ModelApiUsage,
  type ReasoningEffort,
} from "../../../shared/model-api.js";
import type { SessionResult } from "../../../shared/types.js";
import { fetchApiModelCatalog } from "./model-catalog.js";
import { checkCredential } from "../../desktop/credential-check.js";
import type { Store } from "../../storage/store.js";

type Json = Record<string, unknown>;
const outputLimits: Record<ApiTask, number> = {
  sorting: 2048,
  inbox: 1024,
  applying: 4096,
  tailoring: 16_384,
  cv: 16_384,
};
const openAiCacheKeys = 4;
const claudeCacheTtl = 5 * 60_000;
const endpoints = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
} as const;
const catalogKey = "model-api-catalog-v2";
const catalogTtl = 24 * 60 * 60_000;
const object = (value: unknown) =>
  value && typeof value === "object" ? (value as Json) : {};
const array = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];
const tokens = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : 0;
const monthOf = (time: number) => new Date(time).toISOString().slice(0, 7);
type UsageEstimate = Pick<
  ModelApiUsage,
  "estimatedCostNanos" | "unpricedTokens"
>;
type ClaudeCacheEntry = { expiresAt: number; pending?: Promise<SessionResult> };

function estimateCost(
  model: ApiModelInfo,
  input: number,
  output: number,
  cached: number,
  written = 0,
) {
  const cacheRead = Math.min(input, cached);
  const cacheWrite = Math.min(input - cacheRead, written);
  // Saved catalogs may predate the five-minute cache write price.
  const writeRate =
    model.cacheWrite ?? model.input * (model.provider === "anthropic" ? 1.25 : 1);
  return Math.round(
    (input - cacheRead - cacheWrite) * model.input +
      cacheRead * (model.cacheRead ?? model.input) +
      cacheWrite * writeRate +
      output * model.output,
  );
}

export class ModelApiUnavailable extends Error {
  constructor(
    message: string,
    readonly retryAt: string,
  ) {
    super(message);
  }
}

function headers(provider: ApiProvider, key: string) {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${key}`,
    ...(provider === "anthropic" && { "anthropic-version": "2026-10-21" }),
  };
}

export function checkModelApiKey(
  provider: ApiProvider,
  key: string,
  transport: typeof fetch = fetch,
) {
  const query = provider === "anthropic" ? "?limit=1" : "";
  return checkCredential(
    `${endpoints[provider]}/models${query}`,
    apiProviderNames[provider],
    "key",
    headers(provider, key),
    transport,
  );
}

function readResponse(provider: ApiProvider, data: Json) {
  const usage = object(data.usage);
  const details = object(usage.input_tokens_details);
  const anthropic = provider === "anthropic";
  const cached = tokens(
    anthropic ? usage.cache_read_input_tokens : details.cached_tokens,
  );
  const written = tokens(
    anthropic ? usage.cache_creation_input_tokens : details.cache_write_tokens,
  );
  const rawInput = tokens(usage.input_tokens);
  const input = anthropic ? rawInput + cached + written : rawInput;
  const output = tokens(usage.output_tokens);
  const blocks = anthropic
    ? array(data.content)
    : array(data.output).flatMap((node) =>
        object(node).type === "message" ? array(object(node).content) : [],
      );
  const text = blocks
    .map(object)
    .filter((block) => block.type === (anthropic ? "text" : "output_text"))
    .map((block) => (typeof block.text === "string" ? block.text : ""))
    .join("");
  return { input, output, cached, written, text };
}

function nextRetry(response: Response, time: number) {
  const header = response.headers.get("retry-after");
  const seconds = Number(header);
  if (header?.trim() && Number.isFinite(seconds) && seconds >= 0)
    return new Date(time + Math.max(1000, seconds * 1000)).toISOString();
  const date = header ? Date.parse(header) : NaN;
  return new Date(date > time ? date : time + 60_000).toISOString();
}

export class ModelApi {
  private readonly catalogRequests = new Map<ApiProvider, Promise<void>>();
  private readonly lastCatalogAttempt = new Map<ApiProvider, number>();
  private readonly earlierEstimates = new Map<ApiProvider, {
    month: string;
    catalog: NonNullable<ApiModelCatalog[ApiProvider]>;
    estimate: UsageEstimate;
  }>();
  private savedCatalog: ApiModelCatalog;
  private readonly cacheTurns = new Map<ApiTask, number>();
  private readonly claudeCaches = new Map<string, ClaudeCacheEntry>();
  private readonly reserved = new Map<string, number>();

  constructor(
    private readonly store: Store,
    private readonly credential: (provider: ApiProvider) => string | null,
    private readonly transport = fetch,
    private readonly clock = Date.now,
  ) {
    this.savedCatalog = store.get<ApiModelCatalog>(catalogKey, {});
  }

  catalog() {
    const time = this.clock();
    return Object.fromEntries(
      Object.entries(this.savedCatalog).filter(([, entry]) => time - entry.updatedAt < catalogTtl),
    ) as ApiModelCatalog;
  }

  async refreshCatalog(providers: readonly ApiProvider[] = apiProviders) {
    await Promise.all(
      providers.map((provider) => this.refreshProviderCatalog(provider)),
    );
    return this.catalog();
  }

  private refreshProviderCatalog(provider: ApiProvider) {
    const pending = this.catalogRequests.get(provider);
    if (pending) return pending;
    const time = this.clock();
    const saved = this.savedCatalog[provider];
    const attempted = this.lastCatalogAttempt.get(provider);
    if (
      (saved && time - saved.updatedAt < catalogTtl) ||
      (attempted !== undefined && time - attempted < 60_000)
    )
      return;
    this.lastCatalogAttempt.set(provider, time);
    const request = fetchApiModelCatalog(provider, this.transport, time)
      .catch(() => undefined)
      .then((catalog) => {
        if (!catalog) return;
        this.savedCatalog = { ...this.savedCatalog, [provider]: catalog };
        this.store.set(catalogKey, this.savedCatalog);
      })
      .finally(() => this.catalogRequests.delete(provider));
    this.catalogRequests.set(provider, request);
    return request;
  }

  checkKey(provider: ApiProvider, key: string) {
    return checkModelApiKey(provider, key, this.transport);
  }

  private readUsage(provider: ApiProvider, month: string) {
    return this.store.get<ModelApiUsage>(
      `model-api-usage:${provider}:${month}`,
      {
        month,
        input: 0,
        output: 0,
      },
    );
  }

  private coolDown(provider: ApiProvider) {
    const block = this.store.get<ModelApiUsage["blocked"]>(
      `model-api-limit:${provider}`,
      undefined,
    );
    if (block && Date.parse(block.until) > this.clock()) return block;
  }

  clearLimit(provider: ApiProvider) {
    this.store.set(`model-api-limit:${provider}`, null);
  }

  private estimateUsage(
    provider: ApiProvider,
    usage: ModelApiUsage,
  ): UsageEstimate {
    if (usage.estimatedCostNanos !== undefined) {
      return {
        estimatedCostNanos: usage.estimatedCostNanos,
        unpricedTokens: usage.unpricedTokens,
      };
    }
    const total = usage.input + usage.output;
    if (!total) return {};
    const catalog = this.savedCatalog[provider];
    if (!catalog) return { unpricedTokens: total };
    const cached = this.earlierEstimates.get(provider);
    if (cached?.month === usage.month && cached.catalog === catalog)
      return cached.estimate;

    // Older builds stored token totals without prices. Price the logged
    // requests by model once and carry the estimate forward on the next request.
    const rows = this.store.modelUsageByMonth(provider, usage.month);
    const models = new Map(catalog.models.map((model) => [model.id, model]));
    let pricedTokens = 0;
    let cost = 0;
    for (const row of rows) {
      const model = models.get(String(row.model));
      if (!model) continue;
      const input = tokens(row.input);
      const output = tokens(row.output);
      pricedTokens += input + output;
      cost += estimateCost(
        model,
        input,
        output,
        tokens(row.cached),
        tokens(row.written),
      );
    }
    const estimate = {
      estimatedCostNanos: pricedTokens > 0 ? cost : undefined,
      unpricedTokens: Math.max(0, total - pricedTokens),
    };
    this.earlierEstimates.set(provider, { month: usage.month, catalog, estimate });
    return estimate;
  }

  usage(provider: ApiProvider): ModelApiUsage {
    const usage = this.readUsage(provider, monthOf(this.clock()));
    const day = new Date(this.clock()).toISOString().slice(0, 10);
    return {
      ...usage,
      ...this.estimateUsage(provider, usage),
      todayCostNanos: this.store.get(`model-api-cost:${provider}:${day}`, 0),
      blocked: this.coolDown(provider),
    };
  }

  private async withClaudeCache(
    key: string,
    send: () => Promise<SessionResult>,
  ): Promise<SessionResult> {
    const now = this.clock();
    for (const [id, entry] of this.claudeCaches) {
      if (!entry.pending && entry.expiresAt <= now) this.claudeCaches.delete(id);
    }
    const existing = this.claudeCaches.get(key);
    if (existing?.pending) {
      // Other jobs can proceed once the first response has had a chance to warm the cache.
      await existing.pending.catch(() => undefined);
      return this.withClaudeCache(key, send);
    }
    if (existing) {
      const result = await send();
      if (result.usage.cached || result.usage.written)
        existing.expiresAt = Math.max(existing.expiresAt, now + claudeCacheTtl);
      return result;
    }

    const pending = send();
    const entry: ClaudeCacheEntry = { expiresAt: now + claudeCacheTtl, pending };
    this.claudeCaches.set(key, entry);
    try {
      return await pending;
    } catch (error) {
      this.claudeCaches.delete(key);
      throw error;
    } finally {
      delete entry.pending;
    }
  }

  async run(
    model: ApiModel,
    prompt: string,
    schema: Json,
    task: ApiTask = "sorting",
    images: readonly Buffer[] = [],
    effort?: ReasoningEffort,
    cachePrefix?: string,
  ): Promise<SessionResult> {
    const identity = apiModelIdentity(model);
    if (!identity) throw new Error("Choose an API model.");
    const { provider, id } = identity;
    const label = apiProviderNames[provider];
    const time = this.clock();
    const block = this.coolDown(provider);
    if (block) throw new ModelApiUnavailable(block.message, block.until);
    const key = this.credential(provider);
    if (!key)
      throw new ModelApiUnavailable(
        `Save an API key for ${label} in Connections.`,
        new Date(time + 15 * 60_000).toISOString(),
      );

    const catalog = await this.refreshCatalog([provider]);
    if (!catalog[provider])
      throw new ModelApiUnavailable(
        `Falcon couldn’t load the model catalog for ${label}.`,
        new Date(time + 60_000).toISOString(),
      );
    const modelInfo = apiModelInfo(model, catalog);
    if (!modelInfo || !supportsApiTask(modelInfo, task))
      throw new ModelApiUnavailable(
        `${id} is unavailable for this task. Choose another model in Connections.`,
        new Date(time + 15 * 60_000).toISOString(),
      );
    const maxOutput = Math.min(
      outputLimits[task],
      modelInfo.maxOutput ?? Infinity,
    );
    const selectedEffort = effort && modelInfo.efforts?.includes(effort)
      ? effort
      : undefined;

    const format = { type: "json_schema", schema };
    const openai = provider === "openai";
    // Keep the existing routing strategy for older models and unsplit prompts.
    const turn = this.cacheTurns.get(task) ?? 0;
    this.cacheTurns.set(task, turn + 1);
    const promptCacheKey = `falcon-${task}-${turn % openAiCacheKeys}`;
    // Claude caches only up to a marked block. The marker closes the part shared by
    // every request, so the varying rest is never written to the cache.
    const shared =
      cachePrefix && prompt.startsWith(cachePrefix) && prompt.length > cachePrefix.length
        ? cachePrefix
        : "";
    // Recent OpenAI models can reuse the end of a developer message. A single
    // user message puts the implicit cache boundary after the variable posting.
    const splitOpenAiPrompt =
      openai &&
      !!shared &&
      /^(?:gpt-6(?:[.-]|$)|gpt-5\.(?:[6-9]|\d{2,})(?:[.-]|$))/.test(id);
    const claudeText = shared
      ? [
          { type: "text", text: shared, cache_control: { type: "ephemeral" } },
          { type: "text", text: prompt.slice(shared.length) },
        ]
      : [{ type: "text", text: prompt }];
    const vision = images.map((image) => ({
      mediaType:
        image[0] === 0xff && image[1] === 0xd8 ? "image/jpeg" : "image/png",
      data: image.toString("base64"),
    }));
    const openAiUserMessage = {
      role: "user",
      content: [
        {
          type: "input_text",
          text: splitOpenAiPrompt ? prompt.slice(shared.length) : prompt,
        },
        ...vision.map(({ mediaType, data }) => ({
          type: "input_image",
          image_url: `data:${mediaType};base64,${data}`,
        })),
      ],
    };
    const body = openai
      ? {
          model: id,
          input: splitOpenAiPrompt
            ? [{ role: "developer", content: shared }, openAiUserMessage]
            : vision.length
              ? [openAiUserMessage]
              : prompt,
          store: false,
          prompt_cache_key: splitOpenAiPrompt ? `falcon-${task}` : promptCacheKey,
          max_output_tokens: maxOutput,
          ...(selectedEffort && { reasoning: { effort: selectedEffort } }),
          text: {
            format: { ...format, name: "falcon_result", strict: true },
          },
        }
      : {
          model: id,
          messages: [
            {
              role: "user",
              content:
                vision.length || shared
                  ? [
                      ...claudeText,
                      ...vision.map(({ mediaType, data }) => ({
                        type: "image",
                        source: { type: "base64", media_type: mediaType, data },
                      })),
                    ]
                  : prompt,
            },
          ],
          max_tokens: maxOutput,
          output_config: { format, ...(selectedEffort && { effort: selectedEffort }) },
        };
    const budgetedInput = Buffer.byteLength(prompt) + Buffer.byteLength(JSON.stringify(schema)) +
      vision.reduce((sum, image) => sum + image.data.length, 0) + 128;
    const reservation = estimateCost(modelInfo, budgetedInput, maxOutput, 0,
      provider === "anthropic" && shared ? budgetedInput : 0);
    const send = () => this.withBudget(provider, reservation, () =>
      this.sendRequest(provider, id, key, task, body, modelInfo),
    );
    if (openai || !shared) return send();
    const cacheKey = createHash("sha256")
      .update(JSON.stringify([key, id, selectedEffort, schema, shared]))
      .digest("hex");
    return this.withClaudeCache(cacheKey, send);
  }

  private async withBudget(provider: ApiProvider, cost: number, send: () => Promise<SessionResult>) {
    const limits = this.store.settings().modelApi?.spending?.[provider];
    const start = new Date(this.clock());
    const day = start.toISOString().slice(0, 10);
    const month = monthOf(start.getTime());
    const usage = limits ? this.usage(provider) : undefined;
    const windows = [
      { key: day, limit: limits?.dailyCents, used: usage?.todayCostNanos ?? 0,
        retry: Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 1), name: "daily" },
      { key: month, limit: limits?.monthlyCents, used: usage?.estimatedCostNanos ?? 0,
        retry: Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1), name: "monthly" },
    ];
    for (const { key, limit, used, retry, name } of windows) {
      if (limit === undefined) continue;
      const reserved = this.reserved.get(provider + key) ?? 0;
      if (limit === 0 || used + reserved + cost > limit * 10_000_000) {
        const until = reserved ? Math.min(retry, start.getTime() + 15_000) : retry;
        throw new ModelApiUnavailable(
          `${apiProviderNames[provider]} would exceed its estimated ${name} spending limit.`,
          new Date(until).toISOString(),
        );
      }
    }
    for (const { key } of windows)
      this.reserved.set(provider + key, (this.reserved.get(provider + key) ?? 0) + cost);
    try {
      return await send();
    } finally {
      for (const { key } of windows) {
        const balance = (this.reserved.get(provider + key) ?? 0) - cost;
        if (balance > 0) this.reserved.set(provider + key, balance);
        else this.reserved.delete(provider + key);
      }
    }
  }

  private async sendRequest(
    provider: ApiProvider,
    id: string,
    key: string,
    task: ApiTask,
    body: Json,
    modelInfo: ApiModelInfo,
  ): Promise<SessionResult> {
    const block = this.coolDown(provider);
    if (block) throw new ModelApiUnavailable(block.message, block.until);
    const label = apiProviderNames[provider];
    const requestTime = new Date(this.clock()).toISOString();
    const month = requestTime.slice(0, 7);
    const usageKey = `model-api-usage:${provider}:${month}`;
    const openai = provider === "openai";
    const path = openai ? "responses" : "messages";
    const response = await this.transport(`${endpoints[provider]}/${path}`, {
      method: "POST",
      headers: headers(provider, key),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(
        task === "cv" || task === "tailoring" ? 180_000 : 60_000,
      ),
      redirect: "error",
    }).catch(() => null);

    if (!response || response.status === 429 || response.status >= 500) {
      const message =
        response?.status === 429
          ? `${label} reached a request or account limit.`
          : `${label} is temporarily unavailable.`;
      const until = response
        ? nextRetry(response, this.clock())
        : new Date(this.clock() + 60_000).toISOString();
      this.store.set(`model-api-limit:${provider}`, { message, until });
      throw new ModelApiUnavailable(message, until);
    }
    if ([401, 402, 403, 404].includes(response.status)) {
      const message = `Check the key, model access, and billing for ${label} in Connections.`;
      const until = new Date(this.clock() + 15 * 60_000).toISOString();
      this.store.set(`model-api-limit:${provider}`, { message, until });
      throw new ModelApiUnavailable(message, until);
    }
    if (!response.ok)
      throw new Error(
        `${label} rejected the request (HTTP ${response.status}).`,
      );

    const data = object(await response.json());
    const { input, output, cached, written, text } = readResponse(provider, data);
    const previous = this.readUsage(provider, month);
    const estimate = this.estimateUsage(provider, previous);
    const actual = estimateCost(modelInfo, input, output, cached, written);
    const dailyKey = `model-api-cost:${provider}:${requestTime.slice(0, 10)}`;
    this.store.atomic(() => {
    this.store.set(usageKey, {
      month,
      input: previous.input + input,
      output: previous.output + output,
      estimatedCostNanos:
        (estimate.estimatedCostNanos ?? 0) +
        actual,
      unpricedTokens: estimate.unpricedTokens ?? 0,
    });
    this.store.set(dailyKey, this.store.get(dailyKey, 0) + actual);
    });
    return {
      id:
        typeof data.id === "string"
          ? data.id
          : response.headers.get("request-id"),
      model: id,
      usage: { input, output, cached, written },
      output: openai
        ? data.status === "completed"
          ? text
          : ""
        : data.stop_reason === "end_turn"
          ? text
          : "",
    };
  }
}
