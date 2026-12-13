import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { Store } from "../dist/desktop/main/store.js";
import { Engine } from "../dist/desktop/main/engine.js";
import { checkApifyToken } from "../dist/desktop/main/apify-usage.js";
import { checkJevKey } from "../dist/desktop/main/jev.js";
import {
  checkModelApiKey,
  ModelApi,
  ModelApiUnavailable,
} from "../dist/desktop/main/model-api.js";
import { sortJob } from "../dist/desktop/main/decisions.js";
import { matchMail } from "../dist/desktop/main/mail.js";
import {
  matchApplicationAnswers,
  newApplication,
} from "../dist/desktop/main/applications.js";
import { tailor, translateResume } from "../dist/desktop/main/documents.js";
import { rewriteCvTex } from "../dist/desktop/main/cv-latex.js";
import { parseApiModelCatalog } from "../dist/desktop/main/model-catalog.js";
import {
  requestModel,
  subscriptionRoutePause,
} from "../dist/desktop/main/subscription.js";
import {
  apiModelInfo,
  apiModelOptions,
  apiModelTarget,
  defaultApiModel,
  routeEffortLevels,
  subscriptionTarget,
} from "../dist/desktop/shared/model-api.js";
import { ONBOARDING_COMPLETE } from "../dist/desktop/shared/types.js";
import { posting, sampleProfile } from "./samples.mjs";

const clock = () => Date.parse("2026-12-07T10:00:00Z");
function workspace(t, withCatalog = true) {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  if (withCatalog) {
    const catalog = (provider, ids) => ({
      updatedAt: Date.now(),
      models: ids.map((id) => ({
        provider, id, label: id, input: 100, output: 500, supportsImages: true, efforts: [],
      })),
    });
    store.set("model-api-catalog-v2", {
      openai: catalog("openai", ["gpt-6-luna", "gpt-6.2-sol"]),
      anthropic: catalog("anthropic", ["claude-haiku-5-5", "claude-sonnet-5-5"]),
    });
  }
  return store;
}

test("an unavailable catalog offers no built-in models and makes no inference requests", async (t) => {
  const store = workspace(t, false);
  const requests = [];
  const api = new ModelApi(store, () => "fixture", async (url) => {
    const request = new URL(url);
    requests.push(request.hostname);
    if (request.hostname === "api.openai.com") {
      assert.equal(request.pathname, "/v1/models");
      return Response.json({ data: [] });
    }
    return new Response(null, { status: 503 });
  });
  await api.checkKey("openai", "fixture");
  assert.deepEqual(requests, ["api.openai.com"]);
  assert.deepEqual(apiModelOptions(api.catalog(), "openai"), []);
  assert.equal(apiModelInfo("gpt-6-luna", api.catalog()), undefined);
  await assert.rejects(
    api.run("gpt-6-luna", "Sort this posting.", {}),
    ModelApiUnavailable,
  );
  assert.deepEqual(requests, ["api.openai.com", "models.dev"]);
});

test("the public catalog supplies models, prices, and advertised effort levels without credentials", async (t) => {
  const store = workspace(t, false);
  const model = "discovered-vision";
  const target = apiModelTarget("openai", model);
  const entry = {
    id: model,
    type: "chat",
    name: "Discovered Vision",
    api: { responses: { base_url: "https://provider.test/v1" } },
    capabilities: {
      structured_output: true,
      reasoning: { effort: ["low", "deep", "deep", false] },
    },
    modalities: {
      input: ["text", "image/jpeg", "image/png"],
      output: ["text"],
    },
    limit: { output: 2048 },
    cost: {
      text: {
        input: { price: 2 },
        output: { price: 6 },
      },
    },
  };
  const requests = [];
  let time = clock();
  let offline = false;
  const transport = async (target, init) => {
    const url = new URL(target);
    requests.push(url.pathname);
    if (url.hostname === "models.dev") {
      assert.equal(new Headers(init.headers).get("authorization"), null);
      if (offline) return new Response(null, { status: 503 });
      if (url.pathname.endsWith("/anthropic.json"))
        return Response.json({
          id: "anthropic",
          models: {
            [model]: { ...entry, api: { messages: {} } },
          },
        });
      return Response.json({
        id: "openai",
        models: {
          [model]: entry,
          embeddings: { ...entry, id: "embeddings", type: "embedding" },
          deprecated: { ...entry, id: "deprecated", status: "deprecated" },
          unknown: { ...entry, id: "unknown", cost: {} },
        },
      });
    }
    if (url.hostname === "api.anthropic.com") {
      assert.equal(JSON.parse(init.body).output_config.effort, "deep");
      return claudeResponse({});
    }
    assert.equal(url.hostname, "api.openai.com");
    assert.equal(init.headers.Authorization, "Bearer fixture-key");
    if (url.pathname === "/v1/models")
      return Response.json({ data: [{ id: model }] });
    assert.equal(url.pathname, "/v1/responses");
    const request = JSON.parse(init.body);
    assert.equal(request.model, model);
    assert.equal(request.max_output_tokens, 2048);
    assert.match(request.prompt_cache_key, /^falcon-\w+-[0-3]$/);
    assert.equal(request.reasoning.effort, "deep");
    return openAiResponse({});
  };
  const api = new ModelApi(
    store,
    () => "fixture-key",
    transport,
    () => time,
  );
  await Promise.all([
    api.refreshCatalog(["openai"]),
    api.refreshCatalog(["openai"]),
  ]);
  assert.equal(requests.length, 1);
  const models = api.catalog().openai.models;
  assert.deepEqual(
    models.map(({ id }) => id),
    [model],
  );
  const info = apiModelInfo(target, api.catalog());
  assert.equal(info.supportsImages, true);
  assert.equal(info.input, 2000);
  assert.equal(info.output, 6000);
  assert.deepEqual(routeEffortLevels(target, api.catalog(), {}), ["low", "deep"]);
  assert.deepEqual(routeEffortLevels("gpt-6-luna", api.catalog(), {}), []);
  const restarted = new ModelApi(
    store,
    () => "fixture-key",
    transport,
    () => time,
  );
  assert.equal(restarted.catalog().openai.models[0].id, model);
  await restarted.checkKey("openai", "fixture-key");
  assert.equal(
    (await restarted.run(target, "Read this page.", {}, "cv", [], "deep")).model,
    model,
  );
  assert.deepEqual(requests, [
    "/experimental/v2.0/providers/openai.json",
    "/v1/models",
    "/v1/responses",
  ]);
  await restarted.refreshCatalog(["anthropic"]);
  assert.equal(
    (await restarted.run(apiModelTarget("anthropic", model), "Read this page.", {}, "cv", [], "deep")).model,
    model,
  );
  time += 25 * 60 * 60_000;
  offline = true;
  await restarted.refreshCatalog(["openai"]);
  assert.deepEqual(apiModelOptions(restarted.catalog(), "openai"), []);
});

test("API defaults use the latest eligible release in each task family", () => {
  const entry = {
    type: "chat",
    capabilities: { structured_output: true },
    modalities: { input: ["text", "image"], output: ["text"] },
    cost: { text: { input: { price: 1 }, output: { price: 1 } } },
  };
  const feed = (provider, rows) => ({
    updatedAt: clock(),
    models: parseApiModelCatalog(provider, {
      id: provider,
      models: Object.fromEntries(rows.map(([id, family, release_date, extra]) => [
        id, {
          ...entry, id, family, release_date,
          api: provider === "openai" ? { responses: {} } : { messages: {} },
          ...extra,
        },
      ])),
    }),
  });
  const catalog = {
    openai: feed("openai", [
      ["gpt-6-luna", "gpt-luna", "2026-09-22"],
      ["gpt-6.3-luna", "gpt-luna", "2026-12-01", { experimental: { modes: { fast: {} } } }],
      ["gpt-6.4-luna", "gpt-luna", "2026-12-02", { experimental: true }],
      ["gpt-luna-latest", "gpt-luna", "2026-12-03", { canonical_id: "openai/gpt-6.3-luna" }],
      ["gpt-6.2-sol", "gpt-sol", "2026-11-17"],
      ["gpt-6.3-sol", "gpt-sol", "2026-12-01", {
        modalities: { input: ["text"], output: ["text"] },
      }],
      ["gpt-6.4-sol-healthcare", "gpt-sol", "2026-12-02"],
      ["daybreak", "gpt-sol", "2026-12-03", { description: "An alias for advanced cybersecurity models." }],
      ["gpt-6.1-terra", "gpt-terra", "2026-10-26"],
    ]),
    anthropic: feed("anthropic", [
      ["claude-haiku-5-5", "claude-haiku", "2026-10-07"],
      ["claude-haiku-5-6", "claude-haiku", "2026-12-01"],
      ["claude-sonnet-5-5", "claude-sonnet", "2026-09-28"],
      ["claude-sonnet-5-6", "claude-sonnet", "2026-12-01"],
      ["claude-cyber", "claude-sonnet", "2026-12-02"],
    ]),
  };
  for (const [provider, defaults] of Object.entries({
    openai: ["gpt-6.2-sol", "gpt-6.3-luna", "gpt-6.1-terra", "gpt-6.1-terra", "gpt-6.3-luna"],
    anthropic: ["claude-sonnet-5-6", "claude-haiku-5-6", "claude-sonnet-5-6", "claude-sonnet-5-6", "claude-haiku-5-6"],
  }))
    assert.deepEqual(
      ["cv", "sorting", "tailoring", "applying", "inbox"].map(
        (task) => defaultApiModel(catalog, provider, task),
      ),
      defaults.map((id) => apiModelTarget(provider, id)),
    );
  assert.equal(defaultApiModel({ openai: feed("openai", [
    ["gpt-6.2-sol", "gpt-sol", "2026-11-17"],
  ]) }, "openai", "sorting"), undefined);
  assert.ok(
    Object.values(catalog).every(({ models }) =>
      models.every(({ id }) => !/healthcare|cyber|daybreak/.test(id)),
    ),
  );
});

test("tasks use their selected subscription and can fall back to the other without an API", async (t) => {
  const store = workspace(t);
  const codex = subscriptionTarget("codex", "gpt-6.2-sol");
  const claude = subscriptionTarget("claude", "haiku");
  const settings = {
    ...store.settings(),
    provider: "codex",
    modelApi: {
      routes: {
        sorting: { primary: claude, effort: "high", fallback: codex },
        applying: { primary: codex },
      },
    },
  };
  const executed = [];
  const runner = async ({ provider, models, reasoningEffort }) => {
    executed.push([provider, models[provider], reasoningEffort]);
    return { output: "{}", model: models[provider] };
  };
  const route = (task) =>
    requestModel(
      store,
      settings,
      task,
      null,
      "Run this task.",
      {},
      (result) => result,
      runner,
      undefined,
      { task },
    );
  await route("sorting");
  await route("applying");
  const retry = new Date(Date.now() + 300_000).toISOString();
  store.set("providerPause", { claude: retry });
  assert.equal(subscriptionRoutePause(store, settings, "sorting"), null);
  await route("sorting");
  store.set("providerPause", { codex: retry });
  await assert.rejects(
    route("applying"),
    (error) => error instanceof ModelApiUnavailable && error.retryAt === retry,
  );
  assert.deepEqual(executed, [
    ["claude", "haiku", "high"],
    ["codex", "gpt-6.2-sol", undefined],
    ["codex", "gpt-6.2-sol", undefined],
  ]);
  assert.deepEqual(
    store.sessions().map(({ provider }) => provider),
    ["codex", "codex", "claude"],
  );
});

test("both APIs accept page images and allow longer responses for CV work", async (t) => {
  const store = workspace(t);
  const image = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const api = new ModelApi(
    store,
    () => "fixture",
    async (url, init) => {
      const request = JSON.parse(init.body);
      if (url.includes("openai.com")) {
        assert.equal(request.reasoning, undefined);
        assert.equal(request.input[0].content[0].text, "Read this page.");
        assert.equal(
          request.input[0].content[1].image_url,
          `data:image/jpeg;base64,${image.toString("base64")}`,
        );
        assert.ok(request.max_output_tokens > 1024);
        return openAiResponse({});
      }
      assert.deepEqual(request.messages[0].content[1].source, {
        type: "base64",
        media_type: "image/jpeg",
        data: image.toString("base64"),
      });
      assert.ok(request.max_tokens > 1024);
      assert.equal(request.output_config.effort, undefined);
      return claudeResponse({});
    },
    clock,
  );
  for (const model of ["gpt-6-luna", "claude-sonnet-5-5"])
    assert.equal(
      (await api.run(model, "Read this page.", {}, "cv", [image])).output,
      "{}",
    );
});

test("CV translation, tailoring, and application answers use their selected API models", async (t) => {
  const store = workspace(t);
  const root = await mkdtemp(join(tmpdir(), "falcon-api-documents-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const profile = {
    ...sampleProfile(),
    source: "uploaded-cv",
    coverLetter: false,
    library: [],
  };
  const originalFolder = join(root, "originals", profile.source);
  const original = await PDFDocument.create();
  original.addPage();
  original.addPage();
  await mkdir(originalFolder, { recursive: true });
  await writeFile(join(originalFolder, "resume.pdf"), await original.save());
  store.saveDocument({
    id: profile.source,
    filename: "resume.pdf",
    kind: "cv",
    imported: new Date().toISOString(),
  });
  const settings = {
    ...store.settings(),
    profile,
    modelApi: {
      routes: {
        cv: { primary: "claude-sonnet-5-5" },
        tailoring: { primary: "gpt-6.2-sol" },
        applying: { primary: "claude-haiku-5-5" },
      },
    },
  };
  store.set("settings", settings);
  store.set("providerPause", {
    codex: new Date(Date.now() + 300_000).toISOString(),
  });
  const { jobId } = store.ingest(posting());
  const latex =
    "\\documentclass{article}\n\\begin{document}\nCV\n\\end{document}";
  const api = new ModelApi(
    store,
    () => "fixture",
    async (_url, init) => {
      const request = JSON.parse(init.body);
      if (request.model === "claude-sonnet-5-5") {
        const schema = request.output_config.format.schema;
        return claudeResponse(
          schema.properties.tex ? { tex: latex } : profile.masters.de,
        );
      }
      if (request.model === "gpt-6.2-sol") {
        if (request.text.format.schema.properties.tex)
          return openAiResponse({ tex: latex });
        assert.match(
          JSON.stringify(request.input),
          /source document’s 2 pages/,
        );
        return openAiResponse({
          profile: "Engineering experience.",
          selections: [
            { id: "locked", bullets: ["Original work."], subtitle: "" },
          ],
          libraryHeadings: [],
          coverLetter: [],
          reserveIds: [],
        });
      }
      assert.equal(request.model, "claude-haiku-5-5");
      return claudeResponse({ matches: ["annualSalary"] });
    },
  );
  const subscription = () => assert.fail("This task is configured for an API");
  await translateResume(store, subscription, undefined, true, api);
  assert.equal(store.settings().profile.masters.de.language, "de");
  for (const id of [null, jobId])
    assert.equal(
      await rewriteCvTex(
        store,
        settings,
        "CV LaTeX",
        id,
        "Preserve TeX.",
        latex,
        profile.masters.en,
        subscription,
        api,
      ),
      latex,
    );
  store.enqueue("tailoring", jobId);
  const task = store.claim("tailoring");
  await tailor(store, root, task, settings, {
    modelApi: api,
    runner: subscription,
    transport: async () =>
      new Response(
        "<h1>Software Engineer</h1><p>Build and maintain data pipelines in Python.</p>",
      ),
    render: async () => ({ buffer: Buffer.from("%PDF-fixture"), pages: 2 }),
  });
  assert.equal(store.draftForTask(task.id).status, "ready");
  assert.equal(store.draftForTask(task.id).pages, 2);
  assert.deepEqual(store.draftForTask(task.id).files, ["AlexExampleCV.pdf"]);
  assert.deepEqual(
    await matchApplicationAnswers(
      store,
      settings,
      jobId,
      [{ key: "salary", label: "Expected gross earnings per year" }],
      ["annualSalary"],
      subscription,
      api,
    ),
    ["annualSalary"],
  );
  assert.deepEqual(
    store.sessions().map((session) => session.model),
    [
      "claude-haiku-5-5",
      "gpt-6.2-sol",
      "gpt-6.2-sol",
      "claude-sonnet-5-5",
      "claude-sonnet-5-5",
    ],
  );
});

function openAiResponse(result) {
  return Response.json({
    id: "response-fixture",
    status: "completed",
    output: [
      {
        type: "message",
        content: [{ type: "output_text", text: JSON.stringify(result) }],
      },
    ],
    usage: {
      input_tokens: 1100,
      input_tokens_details: { cached_tokens: 100 },
      output_tokens: 50,
    },
  });
}

function claudeResponse(result) {
  return Response.json({
    id: "message-fixture",
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify(result) }],
    usage: {
      input_tokens: 1000,
      cache_creation_input_tokens: 100,
      cache_read_input_tokens: 200,
      output_tokens: 50,
    },
  });
}

test("API sorting and inbox matching use independent routes and record token usage", async (t) => {
  const store = workspace(t);
  const settings = {
    ...store.settings(),
    modelApi: {
      routes: {
        sorting: { primary: "gpt-6-luna" },
        inbox: { primary: "claude-haiku-5-5" },
      },
    },
  };
  store.set("settings", settings);
  const { jobId } = store.ingest(posting());
  const job = store.job(jobId);
  const application = newApplication(jobId, job.url, null);
  const calls = [];
  const api = new ModelApi(
    store,
    (provider) => `fixture-${provider}`,
    async (url, init) => {
      const request = JSON.parse(init.body);
      calls.push(url);
      if (url === "https://api.openai.com/v1/responses") {
        assert.equal(init.redirect, "error");
        assert.equal(init.headers.Authorization, "Bearer fixture-openai");
        assert.equal(request.model, "gpt-6-luna");
        assert.equal(request.store, false);
        assert.equal(request.text.format.strict, true);
        assert.match(request.input, /Full posting follows/);
        return openAiResponse({
          verdict: "Possible match",
          reason: "Works with data pipelines.",
          passages: [1],
        });
      }
      assert.equal(url, "https://api.anthropic.com/v1/messages");
      assert.equal(init.headers.Authorization, "Bearer fixture-anthropic");
      assert.equal(request.model, "claude-haiku-5-5");
      assert.equal(request.output_config.format.type, "json_schema");
      assert.match(request.messages[0].content, /threadMatch/);
      return claudeResponse({ kind: "interview", jobId });
    },
    clock,
  );
  const cli = () => assert.fail("No subscription call is configured");

  await sortJob(
    store,
    jobId,
    settings,
    settings.preferences,
    cli,
    undefined,
    api,
  );
  const result = await matchMail(
    store,
    {
      id: "email",
      thread: "thread",
      from: "recruiting@example.com",
      date: new Date(clock()).toISOString(),
      subject: "Can we talk?",
      body: "Are you available on Tuesday?",
    },
    [{ job, application }],
    cli,
    undefined,
    api,
  );
  assert.deepEqual(result, { kind: "interview", jobId });
  assert.equal(calls.length, 2);
  assert.equal(store.job(jobId).decision.verdict, "Possible match");
  assert.deepEqual(
    store.sessions().map(({ provider, model }) => [provider, model]),
    [
      ["anthropic", "claude-haiku-5-5"],
      ["openai", "gpt-6-luna"],
    ],
  );
  assert.equal(api.usage("openai").input, 1100);
  assert.equal(api.usage("openai").estimatedCostNanos, 135_000);
  assert.equal(api.usage("anthropic").input, 1300);
  assert.equal(api.usage("anthropic").estimatedCostNanos, 157_500);
});

test("Claude sorting caches the shared prompt opening and prices cache writes", async (t) => {
  const store = workspace(t, false);
  const providerCatalog = {
    id: "anthropic",
    models: {
      "claude-haiku-5-5": {
        id: "claude-haiku-5-5",
        type: "chat",
        api: { messages: {} },
        capabilities: { structured_output: true },
        modalities: { input: ["text"], output: ["text"] },
        cost: {
          text: {
            input: { price: 0.1, cache: { read: 0.01, write: { "5m": 0.125, "1h": 0.2 } } },
            output: { price: 0.5 },
          },
        },
      },
    },
  };
  const settings = {
    ...store.settings(),
    modelApi: { routes: { sorting: { primary: "claude-haiku-5-5" } } },
  };
  store.set("settings", settings);
  const { jobId } = store.ingest(posting());
  const bodies = [];
  const api = new ModelApi(
    store,
    () => "fixture",
    async (url, init) => {
      if (new URL(url).hostname === "models.dev")
        return Response.json(providerCatalog);
      bodies.push(JSON.parse(init.body));
      return claudeResponse({
        verdict: "Possible match",
        reason: "Works with data pipelines.",
        passages: [1],
      });
    },
    clock,
  );
  const cli = () => assert.fail("No subscription call is configured");
  await sortJob(store, jobId, settings, settings.preferences, cli, undefined, api);

  assert.equal(api.catalog().anthropic.models[0].cacheWrite, 125);
  const [shared, rest] = bodies[0].messages[0].content;
  assert.deepEqual(shared.cache_control, { type: "ephemeral" });
  assert.match(shared.text, /Candidate /);
  assert.doesNotMatch(shared.text, /Posting metadata|Software Engineer/);
  assert.equal(rest.cache_control, undefined);
  assert.match(rest.text, /^Posting metadata /);
  assert.equal(store.sessions()[0].usage.written, 100);
  // 1000 uncached + 200 read at 10 + 100 written at 125 + 50 output at 500.
  assert.equal(api.usage("anthropic").estimatedCostNanos, 139_500);

  await api.run("claude-haiku-5-5", "No shared opening.", {});
  assert.equal(bodies[1].messages[0].content, "No shared opening.");
});

test("Claude sorting waits for one request to warm an expired cache before sending the rest", async (t) => {
  const store = workspace(t);
  let time = clock();
  let calls = 0;
  let gate;
  const api = new ModelApi(store, () => "fixture", async () => {
    calls++;
    const pending = gate;
    gate = undefined;
    await pending;
    return claudeResponse({});
  }, () => time);
  const prefix = "Shared sorting instructions and candidate context.\n";
  const sort = (job) => api.run(
    "claude-haiku-5-5", prefix + job, {}, "sorting", [], undefined, prefix,
  );

  for (const [phase, priorCalls] of [["first", 0], ["expired", 3]]) {
    const release = Promise.withResolvers();
    gate = release.promise;
    const jobs = [sort("Posting A"), sort("Posting B"), sort("Posting C")];
    await new Promise((done) => setImmediate(done));
    const callsBeforeRelease = calls;
    release.resolve();
    await Promise.all(jobs);
    assert.equal(callsBeforeRelease, priorCalls + 1, phase);
    assert.equal(calls, priorCalls + 3, phase);
    time += 5 * 60_000;
  }
});

test("Falcon estimates earlier API spend by model and preserves missing pricing across new requests", async (t) => {
  const store = workspace(t);
  const catalog = store.get("model-api-catalog-v2");
  catalog.openai.models[0].cacheRead = 10;
  store.set("model-api-catalog-v2", catalog);
  store.set("model-api-usage:openai:2026-12", { month: "2026-12", input: 1000, output: 50 });
  const add = (model, usage, at) =>
    store.addSession({ provider: "openai", model, usage, at });
  add("gpt-6-luna", { input: 800, output: 50, cached: 200 }, "2026-12-01T10:00:00Z");
  add("unlisted", { input: 200, output: 0 }, "2026-12-01T10:00:00Z");
  add("gpt-6-luna", { input: 1000, output: 0 }, "2026-11-30T10:00:00Z");

  const makeApi = () => new ModelApi(store, () => "fixture", async () => openAiResponse({}), clock);
  const api = makeApi();
  assert.equal(api.usage("openai").estimatedCostNanos, 87_000);
  assert.equal(api.usage("openai").unpricedTokens, 200);
  await api.run("gpt-6-luna", "Sort this posting.", {});
  const usage = makeApi().usage("openai");
  assert.equal(usage.estimatedCostNanos, 213_000);
  assert.equal(usage.unpricedTokens, 200);
  assert.equal(usage.input, 2100);
});

test("credential verification uses read-only provider endpoints", async () => {
  const checks = [
    ["https://api.openai.com/v1/models", checkModelApiKey.bind(null, "openai")],
    [
      "https://api.anthropic.com/v1/models?limit=1",
      checkModelApiKey.bind(null, "anthropic"),
    ],
    ["https://api.typesafe.ai/v1/models", checkJevKey],
    ["https://api.apify.com/v2/users/me", checkApifyToken],
  ];
  for (const [endpoint, check] of checks) {
    let requests = 0;
    await check("fixture", async (url, init) => {
      requests++;
      assert.equal(url, endpoint);
      assert.equal(init.method, undefined);
      assert.equal(init.headers.Authorization, "Bearer fixture");
      assert.equal(init.body, undefined);
      assert.equal(init.redirect, "error");
      return Response.json({});
    });
    assert.equal(requests, 1);
  }

  await assert.rejects(
    checkModelApiKey(
      "openai",
      "fixture",
      async () => new Response(null, { status: 401 }),
    ),
    { message: "OpenAI API rejected the key. Check its permissions." },
  );
  await assert.rejects(
    checkJevKey("fixture", async () => new Response(null, { status: 403 })),
    { message: "Jev rejected the key. Check its permissions." },
  );
  await assert.rejects(
    checkApifyToken("fixture", async () => {
      throw new Error("offline");
    }),
    { message: "Falcon could not reach Apify. Try again." },
  );
});

test("removed spending limits no longer hold saved tasks", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "falcon-obsolete-cap-"));
  const filename = join(root, "falcon.sqlite");
  const old = new Store(filename);
  old.db.exec("PRAGMA user_version=22");
  const routes = { sorting: { primary: "gpt-6-luna" } };
  old.set("settings", {
    ...old.settings(),
    modelApi: { routes, monthlyCapCents: { openai: 1 } },
  });
  old.saveSetupDraft({ engine: { screen: "routes", caps: { openai: 1 } } });
  old.set("model-api-usage:openai:2026-12", {
    month: "2026-12",
    input: 10,
    output: 5,
    costNanos: 100,
  });
  const { jobId } = old.ingest(posting());
  old.enqueue("sorting", jobId);
  const task = old.claim("sorting");
  const until = "2099-01-01T00:00:00.000Z";
  old.settle(
    task.id,
    "waiting",
    "OpenAI API has reached the monthly Falcon spending cap for this request.",
    until,
  );
  old.enqueue("tailoring", jobId);
  const throttled = old.claim("tailoring");
  old.settle(
    throttled.id,
    "waiting",
    "OpenAI API reached a request or account limit.",
    until,
  );
  old.db.close();

  const store = new Store(filename);
  t.after(async () => {
    store.db.close();
    await rm(root, { recursive: true, force: true });
  });
  assert.deepEqual(store.settings().modelApi, { routes });
  assert.deepEqual(store.setupDrafts().engine, { screen: "routes" });
  assert.deepEqual(store.get("model-api-usage:openai:2026-12"), {
    month: "2026-12",
    input: 10,
    output: 5,
  });
  assert.equal(store.activeTask("sorting", jobId).state, "queued");
  assert.equal(store.activeTask("tailoring", jobId).availableAt, until);
});

test("an unavailable API waits or falls back only to the route selected for sorting", async (t) => {
  const store = workspace(t);
  let reachedOpenAi = 0;
  let reachedClaude = 0;
  const api = new ModelApi(
    store,
    () => "fixture",
    async (url) => {
      if (url.includes("openai.com")) {
        reachedOpenAi++;
        return new Response(null, {
          status: 429,
          headers: { "Retry-After": "120" },
        });
      }
      reachedClaude++;
      return claudeResponse({
        verdict: "Strong match",
        reason: "Relevant experience.",
        passages: [1],
      });
    },
  );
  const cli = () =>
    assert.fail("Falcon should never switch to a subscription implicitly");
  const settings = {
    ...store.settings(),
    step: ONBOARDING_COMPLETE,
    modelApi: { routes: { sorting: { primary: "gpt-6-luna" } } },
  };
  store.set("settings", settings);
  const { jobId } = store.ingest(posting());
  store.enqueue("sorting", jobId);
  store.set("providerPause", {
    codex: new Date(Date.now() + 300_000).toISOString(),
  });
  const engine = new Engine(
    store,
    { applying: async () => {}, tailoring: async () => {} },
    {
      paid: false,
      credential: () => null,
      modelApi: api,
      runner: cli,
    },
  );
  engine.tick();
  for (
    let attempt = 0;
    attempt < 20 && store.activeTask("sorting", jobId)?.state === "running";
    attempt++
  ) {
    await new Promise((done) => setImmediate(done));
  }
  const waiting = store.activeTask("sorting", jobId);
  assert.equal(waiting?.state, "waiting");
  assert.match(waiting.message, /request or account limit/);
  assert.equal(reachedOpenAi, 1);
  assert.equal(reachedClaude, 0);
  assert.ok(Date.parse(api.usage("openai").blocked.until) > Date.now());

  settings.modelApi.routes.sorting.fallback = "claude-haiku-5-5";
  store.set("settings", settings);
  engine.resumeModelApiWork();
  for (
    let attempt = 0;
    attempt < 20 && store.active("sorting", jobId);
    attempt++
  ) {
    await new Promise((done) => setImmediate(done));
  }
  assert.equal(store.job(jobId).decision.verdict, "Strong match");
  assert.equal(reachedOpenAi, 1);
  assert.equal(reachedClaude, 1);
});
