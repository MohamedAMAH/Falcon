import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Store } from "../dist/desktop/main/storage/store.js";
import { sortJob } from "../dist/desktop/main/features/jobs/decisions.js";
import { agencyQueries } from "../dist/desktop/main/integrations/job-sources/agency.js";
import { xingSearchPlan } from "../dist/desktop/main/integrations/job-sources/xing.js";
import { Engine } from "../dist/desktop/main/workflow/engine.js";
import { collectSource } from "../dist/desktop/main/integrations/job-sources/sources.js";
import { ModelApi } from "../dist/desktop/main/integrations/models/model-api.js";
import {
  normalizeFields,
  occupationSearchTerms,
} from "../dist/desktop/shared/occupations.js";
import { createTitleRoleClassifier } from "../dist/desktop/shared/role-relevance.js";

const occupations = [
  "backend-development",
  "full-stack-development",
  "data-engineering",
  "data-analytics",
];
const avoidOccupations = ["it-consulting"];
const queries = occupationSearchTerms(occupations);
assert(queries.includes("Backend-Entwickler"));
assert(queries.includes("Datenanalyst"));
assert(queries.includes("Data Engineer"));
assert(
  !queries.some((term) =>
    /consult|embedded|scientist|geoinformatik|reporting/i.test(term),
  ),
);
assert(
  agencyQueries(occupations).every(
    ([parameter, term]) => parameter === "was" && queries.includes(term),
  ),
);
const xing = xingSearchPlan(occupations, []);
assert.deepEqual(
  new Set(
    [...xing.direct, ...xing.primary, ...xing.secondary].map(
      ({ keywords }) => keywords,
    ),
  ),
  new Set(queries),
);
assert.deepEqual(normalizeFields(["data-engineering"]), ["data-engineering"]);
assert(normalizeFields(["data-and-analytics"]).includes("data-engineering"));

const cases = [
  [
    "Backend-Entwickler",
    "Build Python APIs and maintain backend services.",
    "direct",
    "backend-development",
  ],
  [
    "Full Stack Developer",
    "Build React interfaces and TypeScript APIs.",
    "direct",
    "full-stack-development",
  ],
  [
    "Data Engineer",
    "Build data pipelines in Spark and Airflow.",
    "direct",
    "data-engineering",
  ],
  [
    "Embedded Softwareentwickler",
    "Entwickeln Sie Firmware und Bootloader für STM32-Mikrocontroller.",
    "adjacent",
    "systems-and-embedded",
  ],
  [
    "Datenanalyst",
    "Analyse Daten und entwickle KPIs und Dashboards.",
    "direct",
    "data-analytics",
  ],
  [
    "Technical Consultant",
    "Develop Python APIs and maintain backend services. Present work to clients occasionally.",
    "direct",
    "backend-development",
  ],
  [
    "IT Consultant Smart Factory",
    "Advise customers on selecting and introducing manufacturing systems.",
    "adjacent",
    "it-consulting",
  ],
  [
    "SAP Developer / Consultant",
    "Customise SAP FI/CO and lead customer implementation workshops.",
    "adjacent",
    "it-consulting",
  ],
  [
    "Sales Engineer",
    "Qualify sales leads, deliver demos and negotiate contracts.",
    "adjacent",
    "technical-sales",
  ],
  ["Executive Assistant", "Manage calendars and book travel.", "outside", ""],
  [
    "Retail Sales Associate",
    "Sell products and process payments in the shop.",
    "outside",
    "",
  ],
  [
    "Technical Specialist",
    "Responsibilities will be discussed in the interview.",
    "uncertain",
    "",
  ],
];

const store = new Store(":memory:");
try {
  const searchStartedAt = new Date().toISOString();
  const daysAgo = (days) => new Date(Date.parse(searchStartedAt) - days * 86_400_000).toISOString();
  const datePreferences = {
    ...store.settings().preferences,
    occupations: ["full-stack-development"],
  };
  assert.equal(createTitleRoleClassifier(datePreferences)({ title: "Fullstack Developer" }).match, "full-stack-development");
  assert(!occupationSearchTerms(datePreferences.occupations).includes("Fullstack Developer"));
  const discovered = [];
  let detailCalls = 0;
  const freshnessResult = await collectSource(
    { id: "ba", label: "BA", enabled: true, paid: false, budget: 0 },
    datePreferences,
    (posting) => discovered.push(posting),
    () => {},
    {
      searchStartedAt,
      fetch: async (target) => {
        if (target.includes("/jobdetails/")) {
          detailCalls++;
          return Response.json({ stellenangebotsBeschreibung: "Develop APIs and interfaces." });
        }
        assert.equal(new URL(target).searchParams.get("veroeffentlichtseit"), "14");
        return Response.json({
          maxErgebnisse: 2,
          ergebnisliste: [1, 120].map((age) => ({
            referenznummer: String(age),
            titel: "Fullstack Developer",
            externeURL: `https://example.com/jobs/${age}`,
            datumErsteVeroeffentlichung: daysAgo(age),
            aktuelleVeroeffentlichungsdatum: daysAgo(1),
          })),
        });
      },
    },
  );
  assert.deepEqual(discovered.map(({ externalId }) => externalId), ["1"]);
  assert.equal(detailCalls, 1, "Skip stale BA records before fetching details");
  assert.equal(freshnessResult.skippedOlder, 1);
  const recent = store.ingest(discovered[0]).jobId;
  const expired = store.ingest({
    ...discovered[0],
    validThrough: daysAgo(1),
    externalId: "expired",
    url: "https://example.com/expired",
    route: "https://example.com/expired",
    title: "Data Engineer",
  }).jobId;
  store.enqueue("sorting", expired);
  store.enqueue("sorting", recent, { sortingPriority: 4 });
  assert.equal(store.claim("sorting").jobId, recent);
  assert.equal(store.claim("sorting").jobId, expired);
  await sortJob(store, expired, store.settings(), datePreferences, async () => {
    assert.fail("Expired postings must not reach a model");
  });
  assert.match(store.job(expired).review, /deadline passed/);

  const paidQueries = [];
  let cursor = 0;
  for (let i = 0; i < 2; i++) {
    const result = await collectSource(
      { id: "indeed", label: "Indeed", enabled: true, paid: true, budget: 10 },
      { ...datePreferences, occupations },
      () => {},
      () => {},
      {
        apify: "mock",
        allowPaid: true,
        queryProgress: { read: () => cursor, write: (value) => { cursor = value; } },
        fetch: async (_, init) => {
          paidQueries.push(JSON.parse(init.body));
          return Response.json([]);
        },
      },
    );
    assert.equal(result.pages, 3);
  }
  assert.equal(new Set(paidQueries.map(({ position }) => position)).size, 6);
  assert.equal(paidQueries.reduce((sum, { maxItemsPerSearch }) => sum + maxItemsPerSearch, 0), 20);

  store.set("model-api-catalog-v2", {
    openai: {
      updatedAt: Date.now(),
      models: ["gpt-6-luna", "gpt-5.4"].map((id) => ({
        provider: "openai",
        id,
        label: id,
        input: 100,
        output: 500,
        supportsImages: false,
      })),
    },
  });
  const apiRequests = [];
  const api = new ModelApi(
    store,
    () => "fixture",
    async (url, init) => {
      assert.equal(new URL(url).pathname, "/v1/responses");
      apiRequests.push(JSON.parse(init.body));
      return Response.json({
        status: "completed",
        output: [
          { type: "message", content: [{ type: "output_text", text: "{}" }] },
        ],
        usage: {
          input_tokens: 1200,
          input_tokens_details: { cached_tokens: 1050 },
          output_tokens: 20,
        },
      });
    },
  );
  const shared = "Sort using this synthetic CV.\n\n";
  for (const title of ["Data Engineer", "Full Stack Developer"]) {
    const result = await api.run(
      "gpt-6-luna",
      shared + title,
      {},
      "sorting",
      [],
      undefined,
      shared,
    );
    assert.equal(result.usage.cached, 1050);
    assert.deepEqual(apiRequests.at(-1).input, [
      { role: "developer", content: shared },
      { role: "user", content: [{ type: "input_text", text: title }] },
    ]);
  }
  assert.equal(
    apiRequests[0].prompt_cache_key,
    apiRequests[1].prompt_cache_key,
  );
  await api.run(
    "api:openai:gpt-5.4",
    shared + "Data Engineer",
    {},
    "sorting",
    [],
    undefined,
    shared,
  );
  assert.equal(apiRequests.at(-1).input, shared + "Data Engineer");

  const settings = {
    ...store.settings(),
    jev: { sorting: true, inbox: false },
  };
  const preferences = {
    ...settings.preferences,
    occupations,
    avoidOccupations,
  };
  const classifyTitle = createTitleRoleClassifier(preferences);
  let sortingRequests = 0;
  for (const [
    index,
    [title, description, expected, occupation],
  ] of cases.entries()) {
    const posting = {
      source: "fixture",
      externalId: String(index),
      url: "https://jobs.example.test/posting/" + index,
      route: null,
      title,
      company: "Example Consultancy",
      places: ["Berlin"],
      mode: "hybrid",
      opportunity: "Vollzeit",
      postedAt: null,
      description,
      sourceText: description,
      complete: true,
    };
    const { jobId } = store.ingest(posting);
    if (expected === "direct")
      assert.equal(classifyTitle(posting).clearlyUnrelated, false);
    let jevRequests = 0;
    const model = async () => {
      sortingRequests++;
      return {
        id: null,
        model: "fixture",
        usage: { input: 0, cached: 0, output: 0 },
        output: JSON.stringify({
          verdict: "Strong match",
          relevance: title === "Embedded Softwareentwickler" ? "direct" : expected,
          occupation: title === "Embedded Softwareentwickler" ? "software-development" : occupation,
          reason: description,
          passages: [1],
          blockers: [],
        }),
      };
    };
    const jev = async () => {
      jevRequests++;
      // Disagree deliberately to verify that observation cannot exclude a job.
      return {
        relevance: { choice: "outside", probabilities: { outside: 0.99 } },
      };
    };
    const callsBefore = sortingRequests;
    await sortJob(store, jobId, settings, preferences, model, jev);
    const { decision } = store.job(jobId);
    assert.equal(decision.relevance, expected, title);
    if (title === "Embedded Softwareentwickler")
      assert.equal(decision.occupation, "systems-and-embedded");
    assert.equal(
      decision.verdict,
      expected === "direct"
        ? "Strong match"
        : expected === "outside"
          ? "Filtered out"
          : "Possible match",
      title,
    );
    if (expected === "outside") {
      assert.equal(sortingRequests, callsBefore);
      assert.equal(jevRequests, 0);
    }
    if (jevRequests) {
      assert.equal(decision.jevRelevance, "outside");
      await sortJob(store, jobId, settings, preferences, model, jev);
      assert.equal(jevRequests, 1, "Reuse an unchanged Jev classification");
    }
  }
  assert(
    sortingRequests >= cases.length - 2 &&
      sortingRequests < cases.length * 2 - 2,
  );
  const places = [
    { name: "Dortmund", kind: "municipality", modes: ["on-site", "hybrid"] },
    {
      name: "Nordrhein-Westfalen",
      kind: "region",
      modes: ["on-site", "hybrid"],
    },
    { name: "Deutschland", kind: "region", modes: ["remote"] },
  ];
  store.set("settings", {
    ...settings,
    preferences: {
      ...preferences,
      places,
      occupations: ["software-engineering", ...occupations],
    },
    sources: settings.sources.filter(({ id }) => id === "xing"),
  });
  const requests = [];
  const engine = new Engine(
    store,
    { tailoring: async () => {}, applying: async () => {} },
    {
      credential: () => null,
      paid: false,
      transport: async (target) => {
        const { searchParams } = new URL(target);
        requests.push(searchParams.toString());
        const state = {
          ROOT_QUERY: { "jobSearchByQuery({})": { total: 0, collection: [] } },
        };
        return new Response(
          `<script>window.crate=${JSON.stringify({ serverData: { APOLLO_STATE: state } })}</script>`,
        );
      },
    },
  );
  await engine.search();
  const firstSearch = requests.splice(0);
  await engine.search();
  assert(firstSearch.length > 0 && firstSearch.length <= 30);
  assert(requests.length > 0 && requests.length <= 30);
  assert(
    firstSearch.some(
      (params) => new URLSearchParams(params).get("radius") === "1",
    ),
  );
  assert(
    firstSearch.some(
      (params) => new URLSearchParams(params).get("radius") === "50",
    ),
  );
  assert(
    requests.some((params) => !firstSearch.includes(params)),
    "Rotate specialty queries across searches",
  );
  const deepStore = new Store(":memory:");
  try {
    let expectedWindow = "90";
    deepStore.set("settings", {
      ...deepStore.settings(),
      preferences: datePreferences,
      sources: deepStore.settings().sources
        .filter(({ id }) => id === "ba" || id === "indeed")
        .map((source) => ({ ...source, enabled: true, budget: 10 })),
    });
    const deepEngine = new Engine(
      deepStore,
      { tailoring: async () => {}, applying: async () => {} },
      {
        credential: () => "mock",
        paid: true,
        transport: async (target) => {
          const url = new URL(target);
          assert.equal(url.host, "rest.arbeitsagentur.de");
          assert.equal(url.searchParams.get("veroeffentlichtseit"), expectedWindow);
          return Response.json({ maxErgebnisse: 0 });
        },
      },
    );
    await deepEngine.search(true);
    assert.equal(deepStore.searches()[0].criteria.deep, true);
    assert.deepEqual(deepStore.searches()[0].results.map(({ source, state }) => [source, state]), [["ba", "complete"]]);
    assert.equal(deepStore.lastSuccessfulSourceSearch("ba"), undefined);
    expectedWindow = "14";
    await deepEngine.search(false, "ba");
    const single = deepStore.searches()[0];
    assert(single.retry);
    assert.deepEqual(single.results.map(({ source }) => source), ["ba"]);
  } finally {
    deepStore.db.close();
  }
  console.log(
    `${queries.length} targeted queries across ${occupations.length} specialties. ${cases.length} labelled workflow fixtures passed with mocked model responses.`,
  );
} finally {
  store.db.close();
}

if (process.argv[2]) {
  const { results } = JSON.parse(await readFile(process.argv[2], "utf8"));
  const classifyTitle = createTitleRoleClassifier({
    occupations,
    avoidOccupations,
  });
  const previousMatches = results.filter(({ openai }) =>
    ["Strong match", "Possible match"].includes(openai?.decision?.verdict),
  );
  const adjacent = previousMatches.filter((job) => {
    const role = classifyTitle(job);
    return role.focus && !role.match && !role.focusSelected;
  });
  console.log(
    `In ${results.length} saved postings, ${previousMatches.length} received a previous match verdict. The title rules would move ${adjacent.length} of those to related results.`,
  );
  for (const { title } of adjacent) console.log(`- ${title}`);
}
