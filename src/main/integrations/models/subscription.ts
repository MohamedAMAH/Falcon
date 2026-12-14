import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type {
  ClaudeUsage,
  Detection,
  Provider,
  QuotaWindow,
  SessionResult,
  Settings,
  Usage,
  Verdict,
} from "../../../shared/types.js";
import { appInfo } from "../../app-info.js";
import { quotaLabel, quotaPeriod } from "../../../shared/quota.js";
import {
  apiModelIdentity,
  apiModelTarget,
  modelEffortLevels,
  modelRoute,
  readSubscriptionTarget,
  type ApiTask,
  type ApiModel,
  type ReasoningEffort,
} from "../../../shared/model-api.js";
import { ModelApiUnavailable, type ModelApi } from "./model-api.js";
import { now, type Store } from "../../storage/store.js";

type Json = Record<string, unknown>;
export const unknownUsage: Usage = { input: null, cached: null, output: null };
const object = (value: unknown): Json =>
  value && typeof value === "object" ? (value as Json) : {};
const string = (value: unknown) => (typeof value === "string" ? value : null);
const number = (value: unknown) => (typeof value === "number" ? value : null);

function subscriptionEnv() {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (
      /^(?:OPENAI_API_KEY|CODEX_API_KEY|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|CLAUDE_CODE_OAUTH_TOKEN|CLAUDE_CODE_USE_.*|ANTHROPIC_BASE_URL|OPENAI_BASE_URL)$/i.test(
        name,
      )
    )
      delete env[name];
  }
  return env;
}

export function cli(
  program: string,
  args: string[],
  options: { cwd?: string; input?: string; timeout?: number } = {},
) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>(
    (resolve, reject) => {
      const child = spawn(program, args, {
        cwd: options.cwd,
        windowsHide: true,
        env: subscriptionEnv(),
        stdio: ["pipe", "pipe", "pipe"],
      });
      const stdout: string[] = [];
      const stderr: string[] = [];
      let size = 0;
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error("The subscription session timed out."));
      }, options.timeout ?? 300_000);
      function collect(target: string[], chunk: string) {
        size += Buffer.byteLength(chunk);
        if (size > 20_000_000) {
          child.kill();
          reject(
            new Error("The subscription session produced too much output."),
          );
          return;
        }
        target.push(chunk);
      }
      child.stdout
        .setEncoding("utf8")
        .on("data", (chunk) => collect(stdout, chunk));
      child.stderr
        .setEncoding("utf8")
        .on("data", (chunk) => collect(stderr, chunk));
      child.stdin.on("error", () => {});
      child.on("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ code, stdout: stdout.join(""), stderr: stderr.join("") });
      });
      child.stdin.end(options.input ?? "", "utf8");
    },
  );
}

export async function detect(provider: Provider): Promise<Detection> {
  try {
    const result = await cli(
      provider,
      provider === "codex" ? ["login", "status"] : ["auth", "status"],
      { timeout: 12_000 },
    );
    if (provider === "codex") {
      const status = result.stdout + result.stderr;
      if (/using ChatGPT/i.test(status))
        return {
          installed: true,
          signIn: "subscription",
          detail: "Signed in with ChatGPT",
        };
      if (/api key|access token|agent identity/i.test(status))
        return {
          installed: true,
          signIn: "other",
          detail: "Switch to a ChatGPT subscription in Codex",
        };
      if (/not logged|not signed/i.test(status))
        return {
          installed: true,
          signIn: "signed-out",
          detail: "Sign in with codex login",
        };
    } else {
      const status = object(JSON.parse(result.stdout));
      if (status.loggedIn === true && status.authMethod === "claude.ai")
        return {
          installed: true,
          signIn: "subscription",
          detail: "Signed in with Claude",
        };
      if (status.loggedIn === true)
        return {
          installed: true,
          signIn: "other",
          detail: "Switch to a Claude subscription in Claude Code",
        };
      if (status.loggedIn === false)
        return {
          installed: true,
          signIn: "signed-out",
          detail: "Sign in with claude auth login",
        };
    }
    return {
      installed: true,
      signIn: "unknown",
      detail: "Sign-in status unavailable",
    };
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    return {
      installed: !missing,
      signIn: "unknown",
      detail: missing
        ? "Command not found on the system path"
        : "Sign-in status unavailable",
    };
  }
}

function codexRequest(method: string, params?: Json): Promise<Json | null> {
  return new Promise((resolve) => {
    const child = spawn("codex", ["app-server", "--listen", "stdio://"], {
      env: subscriptionEnv(),
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    const reader = createInterface({ input: child.stdout });
    const send = (data: Json) => child.stdin.write(JSON.stringify(data) + "\n");
    let done = false;
    const finish = (result: Json | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      reader.close();
      child.kill();
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), 12_000);
    child.stdin.on("error", () => finish(null));
    child.on("error", () => finish(null));
    child.on("close", () => finish(null));
    reader.on("line", (line) => {
      try {
        const event = object(JSON.parse(line));
        if (event.id === 1) {
          if (event.error) return finish(null);
          send({ method: "initialized" });
          send({ id: 2, method, params });
        }
        if (event.id === 2) {
          if (event.error) return finish(null);
          finish(object(event.result));
        }
      } catch {
        /* The protocol may emit non-JSON diagnostics. */
      }
    });
    send({
      id: 1,
      method: "initialize",
      params: {
        clientInfo: {
          name: "falcon_desktop",
          title: appInfo.productName,
          version: appInfo.version,
        },
        capabilities: null,
      },
    });
  });
}

export async function codexQuota(): Promise<QuotaWindow[] | null> {
  return parseCodexQuota(await codexRequest("account/rateLimits/read"));
}

export async function claudeUsage(): Promise<ClaudeUsage | null> {
  try {
    const result = await cli("claude", [
      "-p", "/usage",
      "--output-format", "stream-json",
      "--verbose",
      "--no-session-persistence",
      "--setting-sources", "",
      "--tools", "",
      "--strict-mcp-config",
      "--mcp-config", '{"mcpServers":{}}',
      "--max-turns", "0",
    ], { cwd: tmpdir(), timeout: 12_000 });
    if (result.code !== 0) return null;
    for (const line of result.stdout.split(/\r?\n/)) {
      try {
        const event = object(JSON.parse(line));
        if (event.type === "assistant" && event.usage_report)
          return parseClaudeUsage(event.usage_report);
      } catch {
        /* Ignore other CLI output. */
      }
    }
  } catch {
    /* Earlier versions of Claude Code may not expose a usage report. */
  }
  return null;
}

export function parseClaudeUsage(report: unknown): ClaudeUsage | null {
  const limits = object(object(report).rate_limits);
  const windows: QuotaWindow[] = [];
  if (Array.isArray(limits.limits)) {
    for (const raw of limits.limits) {
      const { group, percent, resets_at, scope } = object(raw);
      if (typeof percent !== "number" || !Number.isFinite(percent) || percent < 0)
        continue;
      const { model, surface } = object(scope);
      const scoped = [
        string(object(model).display_name),
        string(object(surface).display_name),
      ].filter(Boolean).join(" · ");
      const period = group === "session" ? "5-hour limit" :
        group === "weekly" ? "Weekly limit" : "Usage limit";
      const reset = typeof resets_at === "string" ? Date.parse(resets_at) : NaN;
      windows.push({
        label: quotaLabel(scoped, period),
        usedPercent: percent,
        resetsAt: Number.isFinite(reset) ? new Date(reset).toISOString() : null,
      });
    }
  }
  const extra = object(limits.extra_usage);
  const currency = string(extra.currency)?.toUpperCase();
  const used = number(extra.used_credits);
  let credits: ClaudeUsage["credits"];
  if (
    currency && /^[A-Z]{3}$/.test(currency) &&
    used !== null && Number.isFinite(used) && used >= 0 &&
    (extra.is_enabled === true || used > 0)
  ) {
    const limit = number(extra.monthly_limit);
    const digits = new Intl.NumberFormat("en", { style: "currency", currency })
      .resolvedOptions().maximumFractionDigits ?? 2;
    const units = 10 ** digits;
    credits = {
      used: used / units,
      limit: limit !== null && Number.isFinite(limit) && limit >= 0 ? limit / units : null,
      currency,
    };
  }
  return windows.length || credits ? { windows, credits } : null;
}

export function parseCodexQuota(result: Json | null): QuotaWindow[] | null {
  if (!result) return null;
  const buckets: [string, unknown][] = [
    ["codex", result.rateLimits],
    ...Object.entries(object(result.rateLimitsByLimitId)),
  ];
  const windows = new Map<string, QuotaWindow>();
  for (const [fallbackId, entry] of buckets) {
    const bucket = object(entry);
    const id = string(bucket.limitId) || fallbackId;
    for (const name of ["primary", "secondary"]) {
      const window = object(bucket[name]);
      const usedPercent = number(window.usedPercent);
      if (usedPercent === null) continue;
      const reset = number(window.resetsAt);
      const minutes = number(window.windowDurationMins);
      windows.set(`${id}/${minutes ?? name}`, {
        label: quotaLabel(
          string(bucket.limitName) || id,
          quotaPeriod(minutes, name),
        ),
        usedPercent,
        resetsAt: reset === null ? null : new Date(reset * 1000).toISOString(),
      });
    }
  }
  return windows.size ? [...windows.values()] : null;
}

export async function detectProvider(provider: Provider): Promise<Detection> {
  const detection = await detect(provider);
  if (detection.signIn !== "subscription") return detection;
  try {
    if (provider === "codex") {
      const models = new Map<string, NonNullable<Detection["models"]>[number]>();
      const cursors = new Set<string>();
      let cursor: string | null = null;
      do {
        const result = await codexRequest("model/list", {
          limit: 100,
          cursor,
          includeHidden: false,
        });
        if (!Array.isArray(result?.data)) return detection;
        for (const row of result.data.map(object)) {
          const id = (string(row.model) ?? string(row.id))?.trim();
          if (id && !row.hidden && !models.has(id))
            models.set(id, {
              id,
              label: string(row.displayName)?.trim() || id,
              efforts: modelEffortLevels(
                Array.isArray(row.supportedReasoningEfforts)
                  ? row.supportedReasoningEfforts.map((item) => object(item).reasoningEffort)
                  : undefined,
              ),
            });
        }
        cursor = string(result.nextCursor);
        if (cursor && cursors.has(cursor)) break;
        if (cursor) cursors.add(cursor);
      } while (cursor);
      return { ...detection, models: [...models.values()] };
    }
    // Initialize Claude's streaming interface without sending a user message.
    const reply = await cli(
      "claude",
      [
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--no-session-persistence",
        "--settings",
        '{"hooks":{},"disableAllHooks":true}',
        "--setting-sources",
        "",
        "--strict-mcp-config",
        "--mcp-config",
        '{"mcpServers":{}}',
        "--tools",
        "",
      ],
      {
        input:
          JSON.stringify({
            type: "control_request",
            request_id: "falcon-models",
            request: { subtype: "initialize" },
          }) + "\n",
        timeout: 12_000,
      },
    );
    for (const line of reply.stdout.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let event: Json;
      try {
        event = object(JSON.parse(line));
      } catch {
        continue;
      }
      const response = object(event.response);
      const rows = object(response.response).models;
      if (
        event.type !== "control_response" ||
        response.request_id !== "falcon-models" ||
        !Array.isArray(rows)
      )
        continue;
      const models = new Map<string, NonNullable<Detection["models"]>[number]>();
      for (const row of rows.map(object)) {
        const id = string(row.value)?.trim();
        if (!id || id === "default" || models.has(id)) continue;
        models.set(id, {
          id,
          label: string(row.displayName)?.trim() || id,
          efforts: modelEffortLevels(row.supportedEffortLevels),
        });
      }
      return { ...detection, models: [...models.values()] };
    }
  } catch {
    // Keep the subscription status even when its model list cannot be loaded.
  }
  return detection;
}

export class ModelFailure extends Error {
  constructor(
    message: string,
    public readonly result: SessionResult,
    public readonly rateLimited: boolean,
    public readonly sessionMissing = false,
  ) {
    super(message);
  }
}

export class ModelResponseError extends Error {
  constructor(
    message: string,
    readonly correction: string,
  ) {
    super(message);
  }
}
class SubscriptionUnavailable extends Error {}

export interface SetupTurn {
  directory: string;
  resume?: string;
  images?: Buffer[];
}

export async function subscription(
  settings: Pick<Settings, "provider" | "models"> & { reasoningEffort?: ReasoningEffort },
  prompt: string,
  schema: Json,
  setup?: SetupTurn,
): Promise<SessionResult> {
  const { provider } = settings;
  const effort = settings.reasoningEffort ?? (setup ? "high" : undefined);
  const auth = await detect(provider);
  if (auth.signIn !== "subscription")
    throw new SubscriptionUnavailable(auth.detail);
  const cwd = await mkdtemp(join(tmpdir(), "falcon-session-"));
  try {
    if (setup) await mkdir(setup.directory, { recursive: true });
    const model = settings.models[provider];
    const modelArgs = model ? ["--model", model] : [];
    const schemaFile = join(cwd, "response.json");
    const outputFile = join(cwd, "result.json");
    await writeFile(schemaFile, JSON.stringify(schema));
    const images = setup?.images ?? [];
    const codexImages =
      provider === "codex"
        ? await Promise.all(
            images.map(async (image, index) => {
              const path = join(cwd, `page-${index + 1}.jpg`);
              await writeFile(path, image);
              return path;
            }),
          )
        : [];
    const streaming = provider === "claude" && images.length > 0;
    const args =
      provider === "codex"
        ? [
            "--ask-for-approval",
            "never",
            "exec",
            ...(setup?.resume ? ["resume", setup.resume] : []),
            "--ignore-user-config",
            "--ignore-rules",
            ...(!setup ? ["--ephemeral"] : []),
            ...(effort ? ["-c", `model_reasoning_effort="${effort}"`] : []),
            "--skip-git-repo-check",
            ...(setup?.resume
              ? ["-c", 'sandbox_mode="read-only"']
              : ["--sandbox", "read-only"]),
            "--disable",
            "shell_tool",
            "-c",
            'web_search="disabled"',
            "--json",
            "--output-schema",
            schemaFile,
            "--output-last-message",
            outputFile,
            ...modelArgs,
            ...codexImages.flatMap((path) => ["--image", path]),
            "-",
          ]
        : [
            "-p",
            ...(setup?.resume ? ["--resume", setup.resume] : []),
            ...(!setup ? ["--no-session-persistence"] : []),
            ...(effort ? ["--effort", effort] : []),
            "--settings",
            '{"hooks":{},"disableAllHooks":true}',
            "--setting-sources",
            "",
            "--strict-mcp-config",
            "--mcp-config",
            '{"mcpServers":{}}',
            "--tools",
            "",
            "--output-format",
            streaming ? "stream-json" : "json",
            ...(streaming
              ? ["--input-format", "stream-json", "--verbose"]
              : []),
            "--json-schema",
            JSON.stringify(schema),
            ...modelArgs,
          ];
    const input = streaming
      ? JSON.stringify({
          type: "user",
          message: {
            role: "user",
            content: [
              { type: "text", text: prompt },
              ...images.map((image) => ({
                type: "image",
                source: {
                  type: "base64",
                  media_type: "image/jpeg",
                  data: image.toString("base64"),
                },
              })),
            ],
          },
          parent_tool_use_id: null,
          session_id: "",
        }) + "\n"
      : prompt;
    const data = await cli(provider, args, {
      cwd: setup?.directory ?? cwd,
      input,
    });
    const result: SessionResult = {
      id: null,
      model: model || null,
      usage: { ...unknownUsage },
      output: "",
    };
    if (provider === "codex") {
      for (const line of data.stdout.split(/\r?\n/)) {
        let event: Json;
        try {
          event = object(JSON.parse(line));
        } catch {
          continue;
        }
        if (event.type === "thread.started")
          result.id = string(event.thread_id);
        if (
          event.type === "item.completed" &&
          object(event.item).type === "agent_message"
        )
          result.output = string(object(event.item).text) ?? result.output;
        if (event.type === "turn.completed") {
          const usage = object(event.usage);
          result.usage = {
            input: number(usage.input_tokens),
            cached: number(usage.cached_input_tokens),
            output: number(usage.output_tokens),
          };
        }
      }
      result.model ??= /^model:\s*(\S+)/im.exec(data.stderr)?.[1] ?? null;
      result.output =
        (await readFile(outputFile, "utf8").catch(() => "")).trim() ||
        result.output;
    } else {
      let event: Json = {};
      try {
        if (streaming) {
          for (const line of data.stdout.split(/\r?\n/).filter(Boolean)) {
            const value = object(JSON.parse(line));
            if (value.type === "result") event = value;
          }
        } else event = object(JSON.parse(data.stdout));
      } catch {
        /* Missing structured output. */
      }
      const usage = object(event.usage);
      result.id = string(event.session_id);
      result.model ??= Object.keys(object(event.modelUsage))[0] ?? null;
      result.usage = {
        input: number(usage.input_tokens),
        cached: number(usage.cache_read_input_tokens),
        output: number(usage.output_tokens),
      };
      result.output = event.structured_output
        ? JSON.stringify(event.structured_output)
        : (string(event.result) ?? "");
    }
    if (data.code !== 0) {
      const diagnostic = data.stdout + data.stderr;
      const rateLimited =
        /usage limit|rate.limit|hit your limit|quota exceeded|too many requests/i.test(
          diagnostic,
        );
      const oversize =
        /context.*(?:length|window|exceed)|too many tokens/i.test(diagnostic);
      const startup = diagnostic.match(
        /(?:failed to (?:start|initialize)[^\r\n]{0,110}|windows sandbox[^\r\n]{0,110}|unexpected argument[^\r\n]{0,90})/i,
      )?.[0];
      throw new ModelFailure(
        rateLimited
          ? "The subscription reached a usage limit."
          : oversize
            ? "The model context cannot fit this posting."
            : startup ||
              `The subscription session failed (exit ${data.code ?? "unknown"}).`,
        result,
        rateLimited,
        Boolean(
          setup?.resume &&
          /no (?:conversation|session|thread) found|(?:session|conversation|thread).*(?:not found|does not exist)|could not find (?:the )?(?:session|conversation|thread)/i.test(
            diagnostic,
          ),
        ),
      );
    }
    return result;
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

export type SessionRunner = typeof subscription;

export function subscriptionPausedUntil(store: Store, provider: Provider) {
  const until = store.get<Partial<Record<Provider, string>>>(
    "providerPause",
    {},
  )[provider];
  return until && Date.parse(until) > Date.now() ? until : null;
}

export function subscriptionRoutePause(
  store: Store,
  settings: Settings,
  task: ApiTask,
) {
  const { primary, fallback } = modelRoute(settings.modelApi, task);
  const selected = [primary, fallback].filter((target) => target !== undefined);
  const pauses = selected.map((target) => {
    const subscription = readSubscriptionTarget(target, settings.provider);
    return subscription ? subscriptionPausedUntil(store, subscription.provider) : null;
  });
  return pauses.every((until) => until !== null) ? pauses.sort()[0] : null;
}

export async function requestModel<T>(
  store: Store,
  settings: Settings,
  task: string,
  jobId: number | null,
  prompt: string,
  schema: Json,
  validate: (value: unknown) => T,
  runner: SessionRunner = subscription,
  acceptedVerdict?: (value: T) => Verdict | undefined,
  routing?: {
    task: ApiTask;
    api?: ModelApi;
    images?: readonly Buffer[];
    // The opening of the prompt shared by every request of this task.
    cachePrefix?: string;
  },
): Promise<T> {
  const route = routing && modelRoute(settings.modelApi, routing.task);
  if (!route || (route.primary === "subscription" && !route.fallback))
    return runValidatedModel(
      store,
      settings,
      task,
      jobId,
      prompt,
      schema,
      validate,
      runner,
      acceptedVerdict,
    );

  const delays: ModelApiUnavailable[] = [];
  for (const target of [route.primary, route.fallback]) {
    if (!target) continue;
    const choice = readSubscriptionTarget(target, settings.provider);
    const effort = target === route.primary ? route.effort : undefined;
    try {
      if (choice) {
        const { provider, model } = choice;
        const until = subscriptionPausedUntil(store, provider);
        if (until)
          throw new ModelApiUnavailable(
            "The subscription limit was reached.",
            until,
          );
        return await runValidatedModel(
          store,
          {
            ...settings,
            provider,
            models: model ? { ...settings.models, [provider]: model } : settings.models,
            reasoningEffort: effort,
          },
          task,
          jobId,
          prompt,
          schema,
          validate,
          runner,
          acceptedVerdict,
        );
      }
      const api = routing?.api;
      const identity = apiModelIdentity(target);
      if (!api || !identity)
        throw new Error("Falcon could not open the model API connection.");
      const selected = apiModelTarget(identity.provider, identity.id);
      return await runValidatedModel(
        store,
        settings,
        task,
        jobId,
        prompt,
        schema,
        validate,
        (_settings, input, format) =>
          api.run(
            selected,
            input,
            format,
            routing?.task,
            routing?.images,
            effort,
            routing?.cachePrefix,
          ),
        acceptedVerdict,
        selected,
      );
    } catch (error) {
      if (error instanceof ModelApiUnavailable) {
        delays.push(error);
      } else if (error instanceof SubscriptionUnavailable) {
        delays.push(
          new ModelApiUnavailable(
            error.message,
            new Date(Date.now() + 15 * 60_000).toISOString(),
          ),
        );
      } else if (choice && error instanceof ModelFailure && error.rateLimited) {
        const until = subscriptionPausedUntil(store, choice.provider);
        if (!until) throw error;
        delays.push(
          new ModelApiUnavailable("The subscription limit was reached.", until),
        );
      } else {
        throw error;
      }
    }
  }
  delays.sort((a, b) => a.retryAt.localeCompare(b.retryAt));
  throw delays[0] ?? new Error("Choose a model to run this task.");
}

async function runValidatedModel<T>(
  store: Store,
  settings: Settings & { reasoningEffort?: ReasoningEffort },
  task: string,
  jobId: number | null,
  prompt: string,
  schema: Json,
  validate: (value: unknown) => T,
  runner: SessionRunner,
  acceptedVerdict?: (value: T) => Verdict | undefined,
  apiModel?: ApiModel,
): Promise<T> {
  if (prompt.length > settings.contextChars)
    throw new Error(
      "This complete request exceeds the selected model's configured capacity.",
    );
  let issue = "Malformed output";
  let correction =
    "Return valid JSON and satisfy every stated validation rule.";
  const apiIdentity = apiModelIdentity(apiModel);
  for (const attempt of [1, 2]) {
    let session: SessionResult | undefined;
    const record = (outcome: string, verdict?: Verdict) =>
      store.addSession({
        task,
        provider: apiIdentity?.provider ?? settings.provider,
        jobId,
        model:
          session?.model ??
          apiIdentity?.id ??
          (settings.models[settings.provider] || null),
        attempt,
        sessionId: session?.id ?? null,
        usage: session?.usage ?? unknownUsage,
        outcome,
        verdict,
        at: now(),
      });
    try {
      session = await runner(
        settings,
        attempt === 1
          ? prompt
          : prompt + `\nThe previous response was rejected. ${correction}`,
        schema,
      );
    } catch (error) {
      if (error instanceof ModelFailure) session = error.result;
      record(
        error instanceof ModelApiUnavailable ? error.message : "Session failed",
      );
      if (error instanceof ModelFailure && error.rateLimited) {
        const windows =
          settings.provider === "codex" ? await codexQuota() : null;
        const exhausted =
          windows?.filter(
            (window) =>
              window.usedPercent >= 100 &&
              window.resetsAt &&
              Date.parse(window.resetsAt) > Date.now(),
          ) ?? [];
        const next =
          exhausted
            .map((window) => window.resetsAt!)
            .sort()
            .at(-1) ?? new Date(Date.now() + 15 * 60_000).toISOString();
        const existing = store.get(
          "providerPause",
          {} as Partial<Record<Provider, string>>,
        );
        store.set("providerPause", { ...existing, [settings.provider]: next });
        if (windows) store.set("quota", windows);
      }
      throw error;
    }
    let validated: T;
    try {
      validated = validate(JSON.parse(session.output));
    } catch (error) {
      issue =
        error instanceof ModelResponseError
          ? error.message
          : error instanceof SyntaxError
            ? "Invalid JSON"
            : "Malformed output";
      correction =
        error instanceof ModelResponseError
          ? error.correction
          : "Return a single valid JSON object that satisfies every stated validation rule.";
      record(issue);
      continue;
    }
    record("Accepted", acceptedVerdict?.(validated));
    return validated;
  }
  throw new Error(
    `The second response was rejected (${issue.toLowerCase()}). Retry this item from Activity.`,
  );
}
