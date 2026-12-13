import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { Store, canonicalRoute } from "../dist/desktop/main/store.js";
import { cvReviewModels } from "../dist/desktop/main/defaults.js";
import { Engine } from "../dist/desktop/main/engine.js";
import { pruneEmptyApplicationFolders } from "../dist/desktop/main/application-folders.js";
import { mergeLiveUpdate } from "../dist/desktop/shared/live-update.js";
import {
  ONBOARDING_COMPLETE,
  SETUP_STEP,
} from "../dist/desktop/shared/types.js";
import { xingSearchPlan } from "../dist/desktop/main/xing.js";
import {
  plainCompany,
  plainTitle,
} from "../dist/desktop/main/job-identity.js";
import { agencyQueries } from "../dist/desktop/main/agency.js";
import {
  fields,
  occupationSearchTerms,
} from "../dist/desktop/shared/occupations.js";
import {
  availablePortalLogins,
  loginsForPortal,
  portalLoginScope,
  rememberPortalLogin,
} from "../dist/desktop/main/portal-logins.js";
import {
  checkSource,
  collectSource,
  inspectHtml,
  parseApify,
} from "../dist/desktop/main/sources.js";
import { sortJob, sortingPrompt } from "../dist/desktop/main/decisions.js";
import { parseClaudeUsage, parseCodexQuota } from "../dist/desktop/main/subscription.js";
import { displayQuotaLabel } from "../dist/desktop/shared/quota.js";
import { jevClient } from "../dist/desktop/main/jev.js";
import {
  applicantAnswer,
  applicantFacts,
} from "../dist/desktop/main/application-facts.js";
import {
  condense,
  importDocuments,
  refreshCvFormat,
  resumeHtml,
} from "../dist/desktop/main/documents.js";
import {
  addBusinessDays,
  chooseAttachments,
  dueReminders,
  exercisePortal,
  formAnswers,
  newApplication,
  prepareApplication,
  queueApplication,
} from "../dist/desktop/main/applications.js";
import {
  authorizeGmail,
  detectMail,
  GmailReconnectError,
  gmailMailbox,
  matchMail,
  syncMailbox,
} from "../dist/desktop/main/mail.js";
import { posting, sampleProfile, sortingCases } from "./samples.mjs";
import {
  areaCityNames,
  coveringPreference,
  nationwidePlace,
  placeGroups,
  placeKey,
  placeOption,
  searchPlaces,
} from "../dist/desktop/shared/places.js";

test("Codex usage displays each reported period once, including weekly-only accounts", () => {
  const window = (windowDurationMins) => ({
    windowDurationMins,
    usedPercent: 12,
    resetsAt: 1800000000,
  });
  const weekly = { primary: window(10080) };
  assert.deepEqual(parseCodexQuota({ rateLimits: weekly }), [
    {
      label: "Weekly limit",
      usedPercent: 12,
      resetsAt: "2027-01-15T08:00:00.000Z",
    },
  ]);
  const limits = parseCodexQuota({
    rateLimits: { primary: window(300), secondary: window(10080) },
    rateLimitsByLimitId: {
      codex: weekly,
      spark: { limitName: "Spark", secondary: window(1440) },
    },
  });
  assert.deepEqual(
    limits.map((limit) => limit.label),
    ["5-hour limit", "Weekly limit", "Spark · Daily limit"],
  );
  assert.equal(displayQuotaLabel("codex · 10080 minutes"), "Weekly limit");
  assert.equal(displayQuotaLabel("codex · 300 minutes"), "5-hour limit");
  assert.equal(parseCodexQuota({}), null);
});

test("Claude usage reads subscription windows and converts extra credits from minor currency units", () => {
  const report = parseClaudeUsage({
    rate_limits: {
      limits: [
        { group: "session", percent: 37, resets_at: "2026-12-13T04:30:00+00:00" },
        { group: "weekly", percent: 68, scope: { model: { display_name: "Sonnet" } } },
      ],
      extra_usage: { is_enabled: true, used_credits: 200, monthly_limit: 500, currency: "usd" },
    },
  });
  assert.deepEqual(report, {
    windows: [
      { label: "5-hour limit", usedPercent: 37, resetsAt: "2026-12-13T04:30:00.000Z" },
      { label: "Sonnet · Weekly limit", usedPercent: 68, resetsAt: null },
    ],
    credits: { used: 2, limit: 5, currency: "USD" },
  });
  assert.equal(parseClaudeUsage({ rate_limits: null }), null);
});

const model = (output, id = "session") => ({
  id,
  model: "fixture",
  output: JSON.stringify(output),
  usage: { input: 102, cached: null, output: 23 },
});

test("place search ranks name fragments and distinguishes German cities by state", () => {
  const search = (value) => searchPlaces(placeGroups, nationwidePlace, value);
  assert.deepEqual(
    search("Ruhr")
      .slice(0, 2)
      .map(({ name }) => name),
    ["Ruhrgebiet", "Rhein-Ruhr"],
  );
  assert.equal(search("gebiet")[0].name, "Ruhrgebiet");
  assert.equal(search("ruhr gebiet")[0].name, "Ruhrgebiet");
  assert.equal(search("ruhr rhein")[0].name, "Rhein-Ruhr");
  assert.equal(search("Nord")[0].name, "Nordrhein-Westfalen");
  assert.equal(search("Cologne")[0].name, "Köln");
  assert.equal(search("Lichtenau Westfalen")[0].state, "Nordrhein-Westfalen");
  assert.equal(search("Berlin")[0].kind, "municipality");
  assert.ok(search("Berlin").some(({ label }) => label === "Berlin (state)"));
  const dortmund = placeOption(
    placeKey({ name: "Dortmund", kind: "municipality" }),
  );
  assert.match(dortmund.hint, /^Nordrhein-Westfalen · /);
  assert.equal(search("Bremen")[0].hint, "Bremen (state)");
  const ruhr = areaCityNames({ name: "Ruhrgebiet", kind: "region" });
  assert.equal(ruhr.length, 53);
  assert.ok(ruhr.includes("Xanten"));
  assert.ok(ruhr.includes("Bönen"));
  assert.ok(!ruhr.includes("Düsseldorf"));
  const rheinRuhr = areaCityNames({ name: "Rhein-Ruhr", kind: "region" });
  assert.ok(rheinRuhr.includes("Düsseldorf"));
  assert.ok(ruhr.every((city) => rheinRuhr.includes(city)));
  assert.ok(
    search("Oer-Erkenschwick").some(({ name }) => name === "Ruhrgebiet"),
  );
  assert.ok(
    placeGroups
      .find(({ label }) => label === "Areas")
      .options.every((area) => areaCityNames(area).length > 30),
  );
});

test("place coverage respects rank, geographic boundaries, and work modes", () => {
  const region = (name, modes = ["on-site", "hybrid", "remote"]) => ({
    name,
    kind: "region",
    modes,
  });
  const nrw = region("Nordrhein-Westfalen");
  const rheinRuhr = region("Rhein-Ruhr");
  const ruhr = region("Ruhrgebiet");
  const dortmund = {
    name: "Dortmund",
    kind: "municipality",
    modes: ["hybrid"],
  };

  assert.equal(
    coveringPreference(nrw, [region("Deutschland")])?.name,
    "Deutschland",
  );
  assert.equal(coveringPreference(ruhr, [rheinRuhr]), rheinRuhr);
  assert.equal(coveringPreference(rheinRuhr, [nrw]), nrw);
  assert.equal(coveringPreference(nrw, [ruhr, rheinRuhr]), undefined);
  assert.equal(coveringPreference(dortmund, [ruhr]), ruhr);
  assert.equal(
    coveringPreference(dortmund, [region("Ruhrgebiet", ["remote"])]),
    undefined,
  );
  assert.equal(
    coveringPreference(region("Brandenburg"), [region("Berlin-Brandenburg")])
      ?.name,
    "Berlin-Brandenburg",
  );
  assert.equal(
    coveringPreference(region("Metropolregion Hamburg"), [
      region("Schleswig-Holstein"),
    ]),
    undefined,
  );
  const lichtenau = {
    name: "Lichtenau",
    kind: "municipality",
    modes: ["on-site"],
  };
  assert.equal(
    coveringPreference({ ...lichtenau, state: "Nordrhein-Westfalen" }, [nrw]),
    nrw,
  );
  assert.equal(
    coveringPreference({ ...lichtenau, state: "Baden-Württemberg" }, [nrw]),
    undefined,
  );
  assert.equal(coveringPreference(lichtenau, [nrw]), undefined);
});

test("Jev accepts confident strong matches and sends other results to the sorting model", async () => {
  const store = new Store(":memory:");
  try {
    const settings = store.settings();
    const id = seed(store, {
      description: "Build Python services. The company was founded 30 years ago.",
    });
    const reply = {
      verdict: "Possible match",
      reason: "The work matches.",
      passages: [1],
    };
    let modelCalls = 0;
    const fallback = async () => {
      modelCalls++;
      return model(reply);
    };
    const scores = (choice, confidence) => ({
      verdict: { choice, probabilities: { [choice]: confidence } },
    });
    await sortJob(store, id, settings, settings.preferences, fallback, () =>
      assert.fail("Jev is off by default"),
    );
    const enabled = { ...settings, jev: { sorting: true, inbox: false } };
    const transport = async (url, init) => {
      assert.equal(url, "https://api.typesafe.ai/v1/systemone");
      assert.equal(init.method, "POST");
      assert.equal(init.headers.Authorization, "Bearer fixture");
      const request = JSON.parse(init.body);
      assert.equal(request.model, "jev-latest");
      assert.equal(request.questions.verdict.type, "choice");
      assert.match(
        request.state.candidateSearchAndPosting,
        /\[1\] Build Python services\./,
      );
      return Response.json({ answers: scores("strong", 0.7) });
    };
    await sortJob(
      store,
      id,
      enabled,
      enabled.preferences,
      fallback,
      jevClient("fixture", transport),
    );
    assert.equal(store.job(id).decision.method, "jev");
    assert.equal(store.job(id).decision.verdict, "Strong match");
    assert.equal(modelCalls, 1);
    for (const result of [
      scores("strong", 0.69),
      scores("possible", 0.99),
      scores("filtered", 0.99),
      { verdict: { choice: "strong" } },
      { verdict: { choice: "strong", probabilities: { strong: 1.01 } } },
    ]) {
      await sortJob(
        store,
        id,
        enabled,
        enabled.preferences,
        fallback,
        async () => result,
      );
      assert.equal(store.job(id).decision.method, "subscription");
      assert.equal(store.job(id).decision.verdict, "Possible match");
    }
    await sortJob(
      store,
      id,
      enabled,
      enabled.preferences,
      fallback,
      async () => {
        throw new Error("Jev is unavailable.");
      },
    );
    assert.equal(store.job(id).decision.method, "subscription");
    assert.equal(modelCalls, 7);

    for (const [index, description] of [
      "German at level C1 is required.",
      "At least 5 years of software development experience are required.",
    ].entries()) {
      const needsReview = seed(store, {
        description,
        externalId: `jev-review-${index}`,
        title: `Jev manual review ${index}`,
        url: `https://jobs.example.com/jev-review-${index}`,
      });
      await sortJob(
        store,
        needsReview,
        enabled,
        enabled.preferences,
        fallback,
        () =>
          assert.fail(
            "Postings with explicit requirements go directly to the sorting model.",
          ),
      );
      assert.equal(store.job(needsReview).decision.method, "subscription");
    }
    assert.equal(modelCalls, 9);
  } finally {
    store.db.close();
  }
});

test("employment type preferences preserve the sorting verdict for all collected jobs", async () => {
  const store = new Store(":memory:");
  const settings = store.settings();
  const prefs = { ...settings.preferences, opportunities: ["Teilzeit"] };
  const job = posting({
    opportunity: "Vollzeit",
    description: "Build Python services.",
  });
  const { jobId } = store.ingest(job);
  const runner = () =>
    model({
      verdict: "Strong match",
      reason: "The work matches.",
      passages: [1],
    });
  await sortJob(store, jobId, settings, prefs, runner);
  assert.equal(store.job(jobId).decision.verdict, "Strong match");
  const second = store.ingest(
    posting({
      externalId: "part-time",
      url: "https://jobs.example.com/part-time",
      title: "Part-time Software Engineer",
      description: job.description,
      opportunity: "Befristet",
      opportunityTypes: ["Teilzeit", "Befristet"],
    }),
  ).jobId;
  await sortJob(store, second, settings, prefs, runner);
  assert.equal(store.job(second).decision.verdict, "Strong match");
  store.db.close();
});

test("saved type penalties are repaired without overwriting user or model judgments", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-type-verdict-"));
  const file = join(root, "store.sqlite");
  const old = new Store(file);
  const penalty = "The posting lists a different opportunity type.";
  const reasons = [
    ["subscription", "Direct experience. " + penalty],
    ["user", "My preference. " + penalty],
    ["subscription", "Some transferable experience."],
    ["rules", penalty],
  ];
  const ids = reasons.map(([method, reason], index) => {
    const { jobId } = old.ingest(
      posting({
        title: "Position " + index,
        externalId: String(index),
        url: "https://example.com/jobs/" + index,
      }),
    );
    old.decide(jobId, {
      method,
      reason,
      verdict: "Possible match",
      evidence: ["Python"],
    });
    return jobId;
  });
  old.db.exec("PRAGMA user_version=20");
  old.db.close();
  const current = new Store(file);
  try {
    const [restored, manual, possible, pending] = ids.map(
      (id) => current.job(id).decision,
    );
    assert.deepEqual(restored, {
      method: "subscription",
      reason: "Direct experience.",
      verdict: "Strong match",
      evidence: ["Python"],
    });
    assert.equal(manual.verdict, "Possible match");
    assert.equal(possible.reason, reasons[2][1]);
    assert.equal(pending, null);
    assert.deepEqual(
      current.queues().map((task) => [task.lane, task.jobId]),
      [["sorting", ids[3]]],
    );
  } finally {
    current.db.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("paid source queries retain bilingual type terms while BA searches the occupation", async () => {
  const store = new Store(":memory:");
  const { preferences, sources } = store.settings();
  const criteria = {
    ...preferences,
    occupations: ["Python"],
    opportunities: ["Werkstudent", "Befristet"],
  };
  const terms = [];
  await collectSource(sources[1], criteria, noop, noop, {
    fetch: async (href) => {
      terms.push(new URL(href).searchParams.get("was"));
      return responses({ maxErgebnisse: 0, ergebnisliste: [] });
    },
  });
  assert.deepEqual(terms, ["Python"]);
  const paidTerms = ["Python", "Python Working student", "Python Werkstudent"];
  const limits = [];
  await collectSource(
    { ...sources.find(({ id }) => id === "indeed"), budget: 7 },
    criteria,
    noop,
    noop,
    {
      allowPaid: true,
      apify: "fixture",
      fetch: async (href, init) => {
        const body = JSON.parse(init.body);
        assert.equal(
          new URL(href).searchParams.get("maxItems"),
          String(body.maxItemsPerSearch),
        );
        limits.push([body.position, body.maxItemsPerSearch]);
        return responses([]);
      },
    },
  );
  assert.deepEqual(
    limits,
    paidTerms.map((term, index) => [term, index === 0 ? 3 : 2]),
  );
  const result = parseApify("indeed", {
    id: "data-1",
    url: "https://jobs.example.com/data-1",
    title: "Werkstudent Data Engineering",
    contractType: "Fixed-term",
    employmentType: ["PART_TIME"],
  });
  assert.equal(result.opportunity, "Werkstudent");
  assert.deepEqual(result.opportunityTypes, [
    "Teilzeit",
    "Befristet",
    "Werkstudent",
  ]);
  store.db.close();
});

test("fields expand to related roles in both languages and share the first queries", async () => {
  const store = new Store(":memory:");
  const { sources, preferences } = store.settings();
  const occupations = [
    "software-engineering",
    "data-and-analytics",
    "Custom title",
  ];
  const terms = occupationSearchTerms(occupations);
  assert.deepEqual(terms.slice(0, 3), [
    "Software engineering",
    "Data engineering",
    "Custom title",
  ]);
  for (const term of [
    "Webentwicklung",
    "Backend Developer",
    "Frontend-Entwickler",
    "Dateningenieur",
    "Data Platform Engineer",
  ])
    assert.ok(terms.includes(term), `Missing ${term}`);
  assert.equal(new Set(terms).size, terms.length);
  const paid = [];
  const source = sources.find(({ id }) => id === "indeed");
  await collectSource(
    { ...source, budget: 3 },
    { ...preferences, occupations },
    noop,
    noop,
    {
      fetch: async (_href, init) => {
        paid.push(JSON.parse(init.body).position);
        return responses([]);
      },
      allowPaid: true,
      apify: "fixture",
    },
  );
  assert.deepEqual(paid, terms.slice(0, 3));
  store.db.close();
});

test("application facts use approved current education and basic German authorization", () => {
  const date = "2026-11-28";
  const profile = sampleProfile();
  const job = posting();
  const facts = applicantFacts(profile, job, date);
  assert.equal(
    applicantAnswer("Are you currently enrolled at a university?", facts),
    "Yes",
  );
  assert.equal(
    applicantAnswer("Are you authorized to work in Germany?", facts),
    "Yes",
  );
  assert.equal(
    applicantAnswer("Do you have the right to work here?", facts),
    "Yes",
  );
  for (const question of [
    "Will you need visa sponsorship?",
    "Can you work in Germany without restrictions?",
    "Are you authorized to work in Austria?",
    "Which semester are you currently enrolled in?",
    "Will you be enrolled during the entire internship?",
  ])
    assert.equal(applicantAnswer(question, facts), "", question);
  assert.equal(
    applicantAnswer(
      "Are you authorized to work here?",
      applicantFacts(profile, posting({ places: ["Vienna"] }), date),
    ),
    "",
  );
  assert.equal(
    applicantFacts({ ...profile, approved: {} }, job, date).enrolled,
    false,
  );
  const degree = profile.masters.en.sections.at(-1).entries[0];
  degree.subtitle = "Example University";
  degree.rightSubtitle = "09/2024 – 09/2027";
  assert.equal(applicantFacts(profile, job, date).enrolled, true);
  degree.rightSubtitle = "09/2022 – 09/2024";
  assert.equal(applicantFacts(profile, job, date).enrolled, false);
});

test("weekly-hours answers use one exact schedule offered by the employer", () => {
  const profile = sampleProfile();
  const question = "How many hours per week can you work?";
  const date = "2026-11-28";
  const facts = (description) =>
    applicantFacts(profile, posting({ description, hours: null }), date);
  assert.equal(
    applicantAnswer(question, facts("The role is 20 hours per week.")),
    "20",
  );
  assert.equal(
    applicantAnswer(question, facts("Die Stelle umfasst 18 Wochenstunden.")),
    "18",
  );
  assert.equal(
    applicantAnswer(question, facts("The role is 15–20 hours per week.")),
    "",
  );
  assert.equal(
    applicantAnswer(question, facts("Work up to 20 hours per week.")),
    "",
  );
  assert.equal(
    applicantAnswer(
      "What is the maximum number of hours you can work per week?",
      facts("The role is 20 hours per week."),
    ),
    "",
  );
});
const responses = (data) => Response.json(data);
const seed = (store, data = {}) => store.ingest(posting(data)).jobId;

test("application folder cleanup removes only aged empty folders without records", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "falcon-application-folders-"));
  const store = new Store(":memory:");
  t.after(async () => {
    store.db.close();
    await rm(root, { recursive: true, force: true });
  });
  const parent = join(root, "applications");
  await pruneEmptyApplicationFolders(root, store, () => false);
  const tracked = seed(store);
  store.saveApplication(newApplication(tracked, store.job(tracked).url, null));
  const folders = [
    "empty-20",
    "recent-21",
    "with-file-22",
    `tracked-${tracked}`,
    "unmanaged",
  ];
  for (const name of folders)
    await mkdir(join(parent, name), { recursive: true });
  await writeFile(join(parent, "with-file-22", "receipt.txt"), "Keep this.");
  const old = new Date(Date.now() - 60 * 60_000);
  for (const name of folders.filter((name) => name !== "recent-21")) {
    await utimes(join(parent, name), old, old);
  }
  const other = join(root, "unrelated");
  await mkdir(other);
  await symlink(
    other,
    join(parent, "linked-23"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const expected = [...folders, "linked-23"].sort();

  await pruneEmptyApplicationFolders(root, store, () => true);
  assert.deepEqual((await readdir(parent)).sort(), expected);
  await pruneEmptyApplicationFolders(root, store, () => false);
  assert.deepEqual(
    (await readdir(parent)).sort(),
    expected.filter((name) => name !== "empty-20"),
  );
  assert.deepEqual(await readdir(other), []);
});
const noop = () => {};

test("saved Falcon 1.0.0 workspaces keep their place across setup revisions", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-setup-"));
  for (const [previous, current] of [
    [0, 0],
    [1, SETUP_STEP.documents],
    [2, SETUP_STEP.search],
    [3, SETUP_STEP.sources],
    [4, SETUP_STEP.inbox],
    [5, ONBOARDING_COMPLETE],
  ]) {
    const filename = join(root, `${previous}.sqlite`);
    const old = new Store(filename);
    old.set("settings", { ...old.settings(), step: previous, concurrency: 7 });
    old.set("browser", true);
    old.db.exec("PRAGMA user_version=0");
    old.db.close();
    const upgraded = new Store(filename);
    assert.equal(upgraded.settings().step, current);
    assert.equal(upgraded.settings().concurrency, 7);
    assert.equal(upgraded.get("browser", null), "ready");
    upgraded.db.close();
    const reopened = new Store(filename);
    assert.equal(reopened.settings().step, current);
    reopened.db.close();
  }
});

test("saved applying choices resume at the approach or AI appropriately", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-approach-step-"));
  try {
    for (const [confirmed, step] of [
      [false, SETUP_STEP.approach],
      [true, SETUP_STEP.ai],
    ]) {
      const path = join(root, `${confirmed}.sqlite`);
      const old = new Store(path);
      old.set("settings", { ...old.settings(), step: 0, setupStarted: true });
      old.saveSetupDraft({
        applying: { mode: "as-is", coverLetter: false, confirmed },
      });
      old.db.exec("PRAGMA user_version=18");
      old.db.close();
      const current = new Store(path);
      assert.equal(current.settings().step, step);
      assert.equal(current.setupDrafts().applying.coverLetter, false);
      current.db.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("legacy single-model settings get an independent applying model", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-model-settings-"));
  for (const step of [0, 9]) {
    const filename = join(root, `${step}.sqlite`);
    const old = new Store(filename);
    const legacy = { ...old.settings() };
    delete legacy.applyingModels;
    delete legacy.cvModels;
    delete legacy.tailoringModels;
    delete legacy.inboxModels;
    old.set("settings", {
      ...legacy,
      step,
      models: { codex: "gpt-6.1-sol", claude: "" },
    });
    old.db.exec("PRAGMA user_version=1");
    old.db.close();

    const current = new Store(filename);
    assert.equal(
      current.settings().models.codex,
      step === 0 ? "gpt-6-luna" : "gpt-6.1-sol",
    );
    assert.equal(current.settings().applyingModels.codex, "gpt-6.2-sol");
    assert.deepEqual(
      current.settings().tailoringModels,
      current.settings().models,
    );
    assert.deepEqual(current.settings().inboxModels, current.settings().models);
    assert.deepEqual(current.settings().cvModels, cvReviewModels);
    current.db.close();
  }
});

test("removing the CV review model choice preserves other saved choices", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-cv-model-"));
  const filename = join(root, "falcon.sqlite");
  const old = new Store(filename);
  const settings = old.settings();
  old.set("settings", {
    ...settings,
    step: 3,
    tailoringModels: { ...settings.tailoringModels, codex: "custom-tailoring" },
    cvModels: { codex: "old-cv-model", claude: "haiku" },
  });
  old.db.exec("PRAGMA user_version=6");
  old.db.close();

  const current = new Store(filename);
  assert.equal("cvModels" in current.get("settings", {}), false);
  assert.deepEqual(current.settings().cvModels, cvReviewModels);
  assert.equal(current.settings().step, SETUP_STEP.answers);
  assert.equal(current.settings().tailoringModels.codex, "custom-tailoring");
  current.db.close();
});

test("workspaces resume at the correct step after tailoring setup and rules are removed", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-shorter-setup-"));
  for (const [previous, expected] of [
    [3, SETUP_STEP.answers],
    [4, SETUP_STEP.answers],
    [5, SETUP_STEP.answers],
    [6, SETUP_STEP.search],
    [7, SETUP_STEP.sources],
    [8, SETUP_STEP.inbox],
    [9, ONBOARDING_COMPLETE],
  ]) {
    const filename = join(root, `${previous}.sqlite`);
    const old = new Store(filename);
    const settings = old.settings();
    old.set("settings", {
      ...settings,
      step: previous,
      profile: {
        ...settings.profile,
        preferredLanguage: "de",
        rules: [],
        chat: [],
        tailoring: {},
      },
    });
    old.set("setup-session:codex:rules:source", "old-rules-session");
    old.set("setup-session:codex:documents:source", "cv-session");
    old.db.exec("PRAGMA user_version=5");
    old.db.close();

    const current = new Store(filename);
    const { step, profile } = current.settings();
    assert.equal(step, expected);
    assert.equal(profile.preferredLanguage, "de");
    for (const key of ["rules", "chat", "tailoring"])
      assert.equal(key in profile, false);
    assert.equal(current.get("setup-session:codex:rules:source", null), null);
    assert.equal(
      current.get("setup-session:codex:documents:source", null),
      "cv-session",
    );
    current.db.close();
  }
});
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.fail("Condition was never reached");
}

test("duplicate titles match across gender tag styles but keep real bracket words", () => {
  const store = new Store(":memory:");
  const id = seed(store, { title: "Backend Developer (m/w/d)" });
  for (const [index, title] of [
    "Backend Developer (w/m/d)",
    "Backend Developer (d/m/w)",
    "Backend Developer (gn*)",
    "Backend Developer (all genders)",
    "Backend Developer m/w/d",
  ].entries())
    assert.equal(
      store.ingest(
        posting({ title, source: `board-${index}`, externalId: "g" + index, url: "https://b.example/" + index }),
      ).jobId,
      id,
      title,
    );
  const german = seed(store, { title: "Softwareentwickler (m/w/d)", externalId: "de" });
  assert.equal(
    store.ingest(
      posting({ title: "Softwareentwickler*in", source: "other-board", externalId: "de2", url: "https://b.example/de" }),
    ).jobId,
    german,
  );
  for (const title of ["Backend Developer (Mobile)", "Backend Developer (München)"])
    assert.notEqual(
      store.ingest(posting({ title, source: "other-board", externalId: title, url: "https://b.example/" + title })).jobId,
      id,
      title,
    );
  assert.equal(plainTitle("LinkedIn Ads Manager"), "LinkedIn Ads Manager");
  store.db.close();
});

test("duplicate companies match without legal forms", () => {
  const store = new Store(":memory:");
  const id = seed(store, { company: "Acme GmbH & Co. KG" });
  for (const company of ["Acme", "ACME GmbH", "Acme Deutschland GmbH", "Acme Ltd."])
    assert.equal(
      store.ingest(
        posting({ company, source: `board-${company}`, externalId: company, url: "https://c.example/" + company }),
      ).jobId,
      id,
      company,
    );
  assert.equal(plainCompany("Verein für Daten e.V."), "verein-fur-daten");
  assert.notEqual(
    store.ingest(posting({ company: "Acme Labs", source: "other-board", externalId: "labs", url: "https://c.example/labs" })).jobId,
    id,
  );
  store.db.close();
});

test("duplicate places match when they overlap", () => {
  const store = new Store(":memory:");
  const id = seed(store, { places: ["Dortmund"] });
  const add = (places, key) =>
    store.ingest(
      posting({ places, source: "board-" + key, externalId: key, url: "https://p.example/" + key }),
    ).jobId;
  assert.equal(add(["Dortmund", "Remote"], "a"), id);
  assert.equal(add(["44137 Dortmund", "Germany"], "b"), id);
  assert.equal(add(["Berlin", "Dortmund"], "c"), id);
  assert.equal(add(["Deutschland"], "d"), id);
  const berlin = add(["Berlin"], "e");
  assert.notEqual(berlin, id);
  const unknown = add([], "f");
  assert.ok(![id, berlin].includes(unknown));
  assert.ok(![id, berlin, unknown].includes(add(["Remote"], "g")));
  store.db.close();
});

test("same-title openings keep separate IDs when their posting identity differs", (t) => {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const original = seed(store, { description: "Maintain billing systems." });
  const otherRole = seed(store, {
    source: "other-board",
    externalId: "robotics",
    url: "https://other.example/robotics",
    description: "Build robotics simulation software.",
  });
  assert.notEqual(otherRole, original);
  assert.equal(store.job(original).description, "Maintain billing systems.");

  const copy = seed(store, {
    source: "other-board",
    externalId: "billing",
    url: "https://other.example/billing",
    description: "Maintain\n  billing systems.",
  });
  assert.equal(copy, original);

  const anotherOpening = seed(store, {
    externalId: "billing-2",
    url: "https://jobs.example.com/billing-2",
    description: "Maintain billing systems.",
  });
  assert.notEqual(anotherOpening, original);
  const ambiguous = seed(store, {
    source: "third-board",
    externalId: "billing",
    url: "https://third.example/billing",
    description: "Maintain billing systems.",
  });
  assert.ok(![original, anotherOpening].includes(ambiguous));
});

test("exact posting routes win and conflicting employer routes stay separate", (t) => {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const first = seed(store, {
    route: "https://careers.example/roles/1",
  });
  const second = seed(store, {
    source: "second-board",
    externalId: "2",
    url: "https://second.example/roles/2",
    route: "https://careers.example/roles/2",
  });
  assert.notEqual(first, second);
  assert.equal(seed(store, {
    source: "third-board",
    externalId: "2",
    url: "https://third.example/roles/2",
    route: "https://careers.example/roles/2?utm_source=third",
  }), second);
  assert.equal(store.jobs().length, 2);
});

test("saved job keys are recomputed without places", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-job-keys-"));
  const file = join(root, "store.sqlite");
  const old = new Store(file);
  const id = old.ingest(posting({ title: "Data Engineer (w/m/d)" })).jobId;
  old.run("UPDATE jobs SET fingerprint='example-systems|data-engineer-w-m-d|dortmund'");
  old.db.exec("PRAGMA user_version=27");
  old.db.close();
  const store = new Store(file);
  assert.equal(
    store.ingest(
      posting({ title: "Data Engineer (m/w/d)", source: "other-board", externalId: "new", url: "https://k.example/" }),
    ).jobId,
    id,
  );
  store.db.close();
  await rm(root, { recursive: true, force: true });
});

test("overlapping job routes preserve full postings and newest comes first", () => {
  const store = new Store(":memory:");
  const id = seed(store, {
    route: "https://careers.example.com/job/42/?utm_source=board&job=42",
  });
  const candidate = posting({
    externalId: "direct",
    source: "direct",
    title: "Data Eng",
    complete: false,
    description: "",
    route: "https://careers.example.com/job/42?job=42&ref=board",
  });
  assert.equal(store.ingest(candidate).jobId, id);
  assert.equal(store.job(id).description, posting().description);
  assert.equal(store.rows("SELECT data FROM origins").length, 2);
  assert.equal(
    canonicalRoute(candidate.route),
    "https://careers.example.com/job/42?job=42",
  );
  assert.throws(() => canonicalRoute("file:///private"));
  seed(store, {
    externalId: "new",
    title: "Newer",
    postedAt: "2026-11-11T08:00:00.000Z",
    url: "https://jobs.example.com/new",
  });
  assert.equal(store.jobs()[0].title, "Newer");
});

test("Arbeitnow stops at older pages and keeps usable locations and remote modes", async () => {
  const store = new Store(":memory:");
  const calls = [];
  const jobs = [];
  const since = "2026-12-01T10:00:00Z";
  const row = (id, offset, location) => ({
    slug: id,
    title: id,
    company_name: "Board company",
    url: "https://jobs.example.com/" + id,
    description: "<p>Full description</p>",
    created_at: Date.parse(since) / 1000 + offset,
    location,
  });
  const result = await collectSource(
    store.settings().sources[0],
    store.settings().preferences,
    (job) => jobs.push(job),
    noop,
    {
      searchStartedAt: "2026-12-01T11:00:00Z",
      previousSuccessfulSearchAt: since,
      fetch: async (href) => {
        calls.push(href);
        return responses({
          data:
            calls.length === 1
              ? [
                  row("older-first", -600, "Köln"),
                  row("new-city", 30, "Frankfurt am Main, Hessen, Deutschland"),
                  row("boundary-homeoffice", 0, "Homeoffice"),
                  row(
                    "new-postal",
                    60,
                    "33100, Nordrhein-Westfalen, Deutschland",
                  ),
                ]
              : [row("older-page", -90, "Berlin")],
          links: { next: `?page=${calls.length + 1}` },
        });
      },
    },
  );
  assert.deepEqual(
    [result.pages, result.count, result.state],
    [2, 3, "complete"],
  );
  assert.equal(calls.length, 2);
  assert.deepEqual(
    jobs.map((job) => [job.externalId, job.places, job.mode]),
    [
      ["new-city", ["Frankfurt am Main"], null],
      ["boundary-homeoffice", [], "remote"],
      ["new-postal", [], null],
    ],
  );
  store.db.close();
});

test("Arbeitnow limits catch-up to the most recent 30 days", async () => {
  const store = new Store(":memory:");
  const { sources, preferences } = store.settings();
  const jobs = [];
  const row = (id, published) => ({
    slug: id,
    title: id,
    url: `https://jobs.example.com/${id}`,
    description: "<p>Example listing.</p>",
    created_at: Date.parse(published) / 1000,
  });
  const result = await collectSource(
    sources[0],
    preferences,
    (job) => jobs.push(job),
    noop,
    {
      searchStartedAt: "2026-12-01T10:00:00Z",
      previousSuccessfulSearchAt: "2026-09-01T10:00:00Z",
      fetch: async () =>
        responses({
          data: [
            row("before-window", "2026-11-01T09:59:59Z"),
            row("at-boundary", "2026-11-01T10:00:00Z"),
          ],
          links: {},
        }),
    },
  );
  assert.equal(result.state, "complete");
  assert.deepEqual(
    jobs.map((job) => job.externalId),
    ["at-boundary"],
  );
  store.db.close();
});

test("the agency searches only selected cities with a 30-day first window and unique details", async () => {
  const store = new Store(":memory:");
  const full = "Earlier content. ".repeat(400) + "Approbation is mandatory.";
  const locations = [];
  const result = await collectSource(
    store.settings().sources[1],
    {
      ...store.settings().preferences,
      occupations: ["Python", "SQL"],
      places: [{ name: "Dortmund", kind: "municipality", modes: ["hybrid"] }],
    },
    (job) => store.ingest(job),
    noop,
    {
      fetch: async (href) => {
        if (href.includes("/jobdetails/"))
          return responses({
            stellenangebotsBeschreibung: full,
            externeURL: "https://employer.example.com/job/example",
          });
        const params = new URL(href).searchParams;
        assert.equal(params.get("veroeffentlichtseit"), "30");
        locations.push(params.get("wo"));
        return responses({
          maxErgebnisse: 1,
          ergebnisliste: [
            {
              referenznummer: "same",
              stellenangebotsTitel: "Softwareentwickler",
              firma: "Example",
              stellenlokationen: [
                { adresse: { ort: "Dortmund", land: "DEUTSCHLAND" } },
              ],
            },
          ],
        });
      },
    },
  );
  assert.deepEqual([result.count, result.pages], [1, 2]);
  assert.deepEqual(locations, ["Dortmund", "Dortmund"]);
  assert.equal(store.jobs()[0].description, full);
  store.db.close();
});

test("the agency expands metropolitan areas, skips remote-only nationwide queries, and reuses unchanged details", async () => {
  const store = new Store(":memory:");
  const { sources, preferences } = store.settings();
  const criteria = {
    ...preferences,
    occupations: ["Rust"],
    places: [
      { name: "Ruhrgebiet", kind: "region", modes: ["on-site", "hybrid"] },
      { name: "Nordrhein-Westfalen", kind: "region", modes: ["hybrid"] },
      { name: "Deutschland", kind: "region", modes: ["remote"] },
    ],
  };
  const since = "2026-11-29T10:00:00Z";
  const started = "2026-12-02T09:00:00Z";
  const completed = store.startSearch(criteria, [
    { source: "ba", state: "complete", count: 2, pages: 1, message: "" },
  ]);
  const failed = store.startSearch(criteria, [
    { source: "ba", state: "failed", count: 0, pages: 0, message: "" },
  ]);
  store.run(
    "UPDATE searches SET started=?,finished=? WHERE id=?",
    since,
    since,
    completed,
  );
  store.run(
    "UPDATE searches SET started=?,finished=? WHERE id=?",
    started,
    started,
    failed,
  );
  assert.equal(store.lastSuccessfulSourceSearch("ba", criteria), since);
  assert.equal(
    store.lastSuccessfulSourceSearch("ba", {
      ...criteria,
      opportunities: ["Werkstudent"],
    }),
    since,
  );
  assert.equal(
    store.lastSuccessfulSourceSearch("ba", { ...criteria, places: [] }),
    undefined,
  );
  assert.equal(store.lastSuccessfulSourceSearch("arbeitnow"), undefined);

  const row = (id, homeOffice, city, change = since, percentage) => ({
    referenznummer: id,
    stellenangebotsTitel: `Softwareentwickler ${id}`,
    stellenlokationen: [{ adresse: { ort: city, land: "DEUTSCHLAND" } }],
    homeofficemoeglich: homeOffice,
    homeofficeprozent: percentage,
    aenderungsdatum: change,
  });
  const queries = [];
  const details = [];
  let changed = false;
  let window = "3";
  const options = {
    searchStartedAt: started,
    previousSuccessfulSearchAt: since,
    previousPosting: (id) => store.sourcePosting("ba", id),
    fetch: async (href) => {
      const request = new URL(href);
      if (request.pathname.includes("/jobdetails/")) {
        const id = Buffer.from(
          decodeURIComponent(request.pathname.split("/").at(-1)),
          "base64",
        ).toString();
        details.push(id);
        return responses({
          stellenangebotsBeschreibung: "Employer description",
          externeURL: `https://employer.example.com/job/${id}`,
        });
      }
      const p = request.searchParams;
      assert.equal(p.get("veroeffentlichtseit"), window);
      assert.equal(p.has("arbeitszeit"), false);
      const place = p.get("wo");
      assert.ok(place);
      queries.push([place, p.get("umkreis")]);
      const ergebnisliste = [
        row("local", false, "Bochum", changed ? started : since),
        row("home-office", true, "Essen", since, 60),
        row("fully-remote", true, "Köln", since, 100),
      ];
      return responses({ maxErgebnisse: ergebnisliste.length, ergebnisliste });
    },
  };
  const collect = () =>
    collectSource(
      sources[1],
      criteria,
      (job) => store.ingest(job),
      noop,
      options,
    );
  const first = await collect();
  assert.equal(first.count, 3);
  assert.deepEqual(queries, [
    ["Bochum", "25"],
    ["Dortmund", "25"],
    ["Duisburg", "25"],
    ["Essen", "25"],
    ["Nordrhein-Westfalen", null],
  ]);
  assert.deepEqual(details, ["local", "home-office", "fully-remote"]);
  assert.equal(store.sourcePosting("ba", "home-office").mode, "hybrid");
  assert.equal(store.sourcePosting("ba", "fully-remote").mode, "remote");
  changed = true;
  options.previousSuccessfulSearchAt = "2026-09-01T10:00:00Z";
  window = "30";
  assert.equal((await collect()).count, 3);
  assert.deepEqual(details, ["local", "home-office", "fully-remote", "local"]);
  const remoteOnly = await collectSource(
    sources[1],
    { ...criteria, places: [criteria.places.at(-1)] },
    noop,
    noop,
    {
      fetch: async () => {
        throw new Error("Unexpected nationwide request.");
      },
    },
  );
  assert.deepEqual(
    [remoteOnly.state, remoteOnly.pages, remoteOnly.count],
    ["complete", 0, 0],
  );
  store.db.close();
});

test("the agency uses a short, deduplicated query list for all six fields", () => {
  const selected = [
    "software-engineering",
    "data-and-analytics",
    "ai-and-perception",
  ];
  const plan = agencyQueries(selected);
  assert.equal(plan.length, 21);
  assert.equal(
    plan.filter(([parameter]) => parameter === "berufsfeld").length,
    5,
  );
  assert.deepEqual(
    plan.filter(([, value]) => value === "Informatik"),
    [["berufsfeld", "Informatik"]],
  );
  assert.ok(
    plan.some(
      ([parameter, value]) =>
        parameter === "was" && value === "Perception Engineer",
    ),
  );
  assert.ok(
    plan.some(
      ([parameter, value]) => parameter === "was" && value === "Programmierer",
    ),
  );
  assert.ok(
    plan.some(
      ([parameter, value]) =>
        parameter === "was" && value === "Backend Developer",
    ),
  );
  for (const { id } of fields) {
    const queries = agencyQueries([id]);
    assert.ok(
      queries.some(([parameter]) => parameter === "berufsfeld"),
      id,
    );
    assert.ok(
      queries.some(([parameter]) => parameter === "was"),
      id,
    );
    assert.ok(queries.length < 10, id);
  }
});

test("the agency completes a capped NRW search when every selected fallback succeeds", async () => {
  const store = new Store(":memory:");
  const { sources, preferences } = store.settings();
  const criteria = {
    ...preferences,
    occupations: ["Rust"],
    places: [
      { name: "Dortmund", kind: "municipality", modes: ["on-site", "hybrid"] },
      { name: "Ruhrgebiet", kind: "region", modes: ["on-site"] },
      {
        name: "Nordrhein-Westfalen",
        kind: "region",
        modes: ["on-site", "hybrid"],
      },
      { name: "Deutschland", kind: "region", modes: ["remote"] },
    ],
  };
  const requests = [];
  const limited = new Set();
  const collect = () =>
    collectSource(sources[1], criteria, noop, noop, {
      fetch: async (href) => {
        const { searchParams } = new URL(href);
        const place = searchParams.get("wo");
        requests.push([place, searchParams.get("umkreis")]);
        return responses({
          ergebnisliste: [],
          maxErgebnisse: limited.has(place) ? 1 : 0,
        });
      },
    });
  assert.equal((await collect()).state, "complete");
  assert.deepEqual(requests.splice(0), [["Nordrhein-Westfalen", null]]);
  limited.add("Nordrhein-Westfalen");
  const recovered = await collect();
  assert.equal(recovered.state, "complete");
  assert.equal(recovered.message, "");
  assert.deepEqual(requests.splice(0), [
    ["Nordrhein-Westfalen", null],
    ["Dortmund", null],
    ["Bochum", "25"],
    ["Dortmund", "25"],
    ["Duisburg", "25"],
    ["Essen", "25"],
  ]);
  limited.add("Bochum");
  assert.equal((await collect()).state, "capped");
  store.db.close();
});

function flattenStellenwerk(root) {
  const table = [];
  const add = (value) => {
    const index = table.length;
    table.push(null);
    table[index] = Array.isArray(value)
      ? value.map(add)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value).map(([key, item]) => [key, add(item)]),
          )
        : value;
    return index;
  };
  add(root);
  return table;
}

test("Stellenwerk searches only matching portals and keeps unique open postings with work modes and locations", async () => {
  const store = new Store(":memory:");
  const { sources, preferences } = store.settings();
  const source = sources.find(({ id }) => id === "stellenwerk");
  assert.deepEqual(
    [source.enabled, source.paid, source.budget],
    [true, false, 0],
  );
  const listing = (id, attributes = {}) => ({
    id,
    attributes: {
      slug: `werkstudent-software-${id}`,
      title: "Werkstudent Softwareentwicklung",
      companyProfile: { data: { attributes: { name: "Example Engineering" } } },
      description: "<p>Build accessible software.</p>",
      qualification: "<p>Know TypeScript.</p>",
      placeOfEmployment: {
        Bochum: { city: "Essen", label: "Essen, Deutschland" },
      },
      remoteRate: 100,
      endsAt: "2099-12-01T10:00:00Z",
      ...attributes,
    },
  });
  const requests = [];
  const jobs = [];
  const result = await collectSource(
    source,
    {
      ...preferences,
      places: [
        { name: "Ruhrgebiet", kind: "region", modes: ["hybrid"] },
        { name: "Celle", kind: "municipality", modes: ["hybrid"] },
      ],
    },
    (job) => {
      jobs.push(job);
      store.ingest(job);
    },
    noop,
    {
      fetch: async (href) => {
        const request = new URL(href);
        const [, portal, resource] = request.pathname.split("/");
        if (portal === "standorte")
          return new Response(`<div class="grid">
            <a data-button-root href="/berlin">Berlin</a>
            <a data-button-root href="/celle">Celle</a>
            <a data-button-root href="/bochum">Bochum</a>
            <a data-button-root href="/duisburg-essen">Duisburg</a>
            <a data-button-root href="/duisburg-essen">Essen</a>
            <a data-button-root href="https://example.com/demo">Demo</a>
          </div>`);
        assert.equal(resource, "__data.json");
        const start = Number(request.searchParams.get("pagination[start]"));
        requests.push([portal, start]);
        if (portal === "celle") return new Response("", { status: 404 });
        const jobs =
          start === 2
            ? [listing(3, { placeOfEmployment: null, remoteRate: 0 })]
            : [listing(1), listing(2, { endsAt: "2020-12-01T10:00:00Z" })];
        return Response.json({
          nodes: [
            null,
            {
              data: flattenStellenwerk({
                portal,
                jobs,
                premiumPlusJobs: start
                  ? []
                  : [
                      listing(4, {
                        description: "<p><strong>Standort:</strong>Köln</p>",
                        placeOfEmployment: null,
                        remoteRate: 50,
                      }),
                    ],
                pagination: {
                  start,
                  limit: 2,
                  total: portal === "bochum" ? 3 : 2,
                },
              }),
            },
          ],
        });
      },
    },
  );
  assert.deepEqual(requests, [
    ["bochum", 0],
    ["duisburg-essen", 0],
    ["celle", 0],
    ["bochum", 2],
  ]);
  assert.deepEqual(
    [result.state, result.count, result.pages],
    ["complete", 3, 3],
  );
  assert.deepEqual(
    jobs.map((job) => job.externalId),
    ["1", "4", "3"],
  );
  const [first, withPlaceInDescription, withoutPlace] = jobs;
  assert.equal(
    first.url,
    "https://www.stellenwerk.de/bochum/werkstudent-software-1",
  );
  assert.equal(first.company, "Example Engineering");
  assert.equal(
    first.description,
    "Build accessible software.\nKnow TypeScript.",
  );
  assert.equal(first.opportunity, "Werkstudent");
  assert.equal(first.complete, true);
  assert.deepEqual([first.places, first.mode], [["Essen"], "remote"]);
  assert.deepEqual(
    [withPlaceInDescription.places, withPlaceInDescription.mode],
    [["Köln"], "hybrid"],
  );
  assert.deepEqual(
    [withoutPlace.places, withoutPlace.mode],
    [["Bochum"], "on-site"],
  );
});

test("Stellenwerk reads flat postings and isolates unavailable and unreadable boards", async () => {
  const store = new Store(":memory:");
  const { sources, preferences } = store.settings();
  const cities = ["Bremen", "Hamburg", "Berlin", "Leipzig"];
  const attempts = new Map();
  const checkpoints = new Map();
  const jobs = [];
  const result = await collectSource(
    sources.find(({ id }) => id === "stellenwerk"),
    {
      ...preferences,
      places: cities.map((name) => ({
        name,
        kind: "municipality",
        modes: ["on-site"],
      })),
    },
    (job) => jobs.push(job),
    noop,
    {
      stellenwerkProgress: {
        read: (key) => checkpoints.get(key),
        write: (key, value) => checkpoints.set(key, value),
      },
      fetch: async (href) => {
        const url = new URL(href);
        const portal = url.pathname.split("/")[1];
        if (portal === "standorte")
          return new Response(
            `<div class="grid">${cities.map((city) => `<a data-button-root href="/${city.toLowerCase()}">${city}</a>`).join("")}</div>`,
          );
        const tries = (attempts.get(portal) ?? 0) + 1;
        attempts.set(portal, tries);
        if (portal === "bremen" || (portal === "berlin" && tries === 1))
          return new Response(null, { status: 503 });
        const job = {
          id: 21,
          slug: "student-21",
          title: "Test position",
          companyProfile: { name: "Example Engineering" },
          employmentMode: { name: "Werkstudent" },
          placeOfEmployment: { Berlin: { city: "Berlin" } },
          remoteRate: 0,
          description: "Maintain the production system.",
        };
        const rows =
          portal === "hamburg" ? [{ id: 9 }] : portal === "berlin" ? [job] : [];
        return Response.json({
          nodes: [
            {
              data: flattenStellenwerk({
                portal,
                jobs: rows,
                premiumPlusJobs: portal === "hamburg" ? [job] : [],
                pagination: { start: 0, limit: 10, total: rows.length },
              }),
            },
          ],
        });
      },
    },
  );
  assert.equal(result.state, "partial");
  assert.equal(result.pages, 2);
  assert.match(result.message, /bremen\/all at offset 0 \(HTTP 503\)/);
  assert.match(
    result.message,
    /hamburg\/all at offset 0 \(No readable postings/,
  );
  assert.doesNotMatch(result.message, /berlin/i);
  assert.deepEqual(Object.fromEntries(attempts), {
    bremen: 3,
    hamburg: 1,
    berlin: 2,
    leipzig: 1,
  });
  assert.deepEqual([...checkpoints.keys()].sort(), [
    "berlin/all",
    "leipzig/all",
  ]);
  assert.deepEqual(
    jobs.map((job) => [job.company, job.opportunity, job.places]),
    [["Example Engineering", "Werkstudent", ["Berlin"]]],
  );
  store.db.close();
});

test("Stellenwerk filters nationwide remote boards and resumes reading older listings from saved board coverage", async () => {
  const store = new Store(":memory:");
  const { sources, preferences } = store.settings();
  const source = sources.find(({ id }) => id === "stellenwerk");
  const criteria = {
    ...preferences,
    places: [
      { name: "Dortmund", kind: "municipality", modes: ["on-site", "remote"] },
      { name: "Deutschland", kind: "region", modes: ["remote"] },
    ],
  };
  let dortmund = Array.from({ length: 100 }, (_, index) => 100 - index);
  const listing = (id, remoteRate) => ({
    id,
    attributes: {
      title: `Werkstudent ${id}`,
      slug: `werkstudent-${id}`,
      description: "<p>Example listing.</p>",
      remoteRate,
    },
  });
  const request = async ({ places = criteria.places } = {}) => {
    const requests = [];
    const jobs = [];
    const result = await collectSource(
      source,
      { ...criteria, places },
      (job) => {
        jobs.push(job.externalId);
        store.ingest(job);
      },
      noop,
      {
        stellenwerkProgress: {
          read: (key) => store.get(key, null),
          write: (key, checkpoint) => store.set(key, checkpoint),
        },
        fetch: async (href) => {
          const url = new URL(href);
          if (url.pathname === "/standorte")
            return new Response(`<div class="grid">
              <a data-button-root href="/berlin">Berlin</a>
              <a data-button-root href="/celle">Celle</a>
              <a data-button-root href="/dortmund">Dortmund</a>
            </div>`);
          const [, portal] = url.pathname.split("/");
          const start = Number(url.searchParams.get("pagination[start]"));
          const remote = url.searchParams.get("filters[remoteRate][$in][0]");
          requests.push([portal, start, remote]);
          if (portal === "celle") return new Response("", { status: 404 });
          const ids =
            portal === "dortmund" ? dortmund : remote ? [201] : [201, 202];
          return Response.json({
            nodes: [
              {
                data: flattenStellenwerk({
                  portal,
                  jobs: ids
                    .slice(start, start + 1)
                    .map((id) => listing(id, id === 201 ? 100 : 0)),
                  premiumPlusJobs: portal === "berlin" ? [listing(202, 0)] : [],
                  pagination: { start, limit: 1, total: ids.length },
                }),
              },
            ],
          });
        },
      },
    );
    return { result, requests, jobs };
  };

  const first = await request();
  assert.equal(first.result.state, "catching-up");
  assert.equal(first.result.message, "Still reading older listings");
  assert.deepEqual(first.requests.slice(0, 3), [
    ["dortmund", 0, null],
    ["berlin", 0, "100"],
    ["celle", 0, "100"],
  ]);
  assert.ok(first.jobs.includes("201"));
  assert.ok(!first.jobs.includes("202"));
  assert.equal(store.get("dortmund/all", null).nextOlder, 94);

  const second = await request();
  assert.equal(second.result.state, "complete");
  assert.deepEqual(second.requests.slice(0, 3), [
    ["dortmund", 0, null],
    ["berlin", 0, "100"],
    ["dortmund", 93, null],
  ]);
  assert.ok(second.jobs.includes("1"));
  assert.equal(store.get("dortmund/all", null).nextOlder, null);

  dortmund = [301, 302, ...dortmund];
  const third = await request();
  assert.equal(third.result.state, "complete");
  assert.deepEqual(third.requests, [
    ["dortmund", 0, null],
    ["berlin", 0, "100"],
    ["dortmund", 1, null],
    ["dortmund", 2, null],
  ]);
  assert.ok(third.jobs.includes("301") && third.jobs.includes("302"));

  const expanded = await request({
    places: [
      criteria.places[0],
      { name: "Deutschland", kind: "region", modes: ["remote", "hybrid"] },
    ],
  });
  assert.ok(
    expanded.requests.some(
      ([portal, start, remote]) =>
        portal === "berlin" && start === 1 && remote === null,
    ),
  );
  assert.ok(expanded.jobs.includes("202"));
  store.db.close();
});

test("Stellenwerk is added to saved source settings and setup drafts without resetting other sources", async () => {
  const dir = await mkdtemp(join(tmpdir(), "falcon-stellenwerk-"));
  const file = join(dir, "test.sqlite");
  const store = new Store(file);
  const settings = store.settings();
  const sources = settings.sources
    .filter(({ id }) => id !== "stellenwerk")
    .map((source) =>
      source.id === "xing" ? { ...source, enabled: false } : source,
    );
  store.set("settings", { ...settings, sources });
  store.saveSetupDraft({
    sources: sources.map((source) =>
      source.id === "indeed" ? { ...source, budget: 19 } : source,
    ),
  });
  store.db.exec("PRAGMA user_version=17");
  store.db.close();

  const reopened = new Store(file);
  const saved = reopened.settings().sources;
  const draft = reopened.setupDrafts().sources;
  assert.equal(saved.find(({ id }) => id === "xing").enabled, false);
  assert.equal(draft.find(({ id }) => id === "indeed").budget, 19);
  assert.deepEqual(
    saved.filter(({ id }) => id === "stellenwerk"),
    [
      {
        id: "stellenwerk",
        label: "Stellenwerk",
        paid: false,
        enabled: true,
        budget: 0,
      },
    ],
  );
  assert.deepEqual(
    draft.map(({ id }) => id),
    saved.map(({ id }) => id),
  );
  reopened.db.close();
});

test("XING prioritizes selected places and verifies German workplaces and remote modes from the ad", async () => {
  const store = new Store(":memory:");
  const { sources, preferences } = store.settings();
  const source = sources.find(({ id }) => id === "xing");
  const route = "https://employer.example.com/apply";
  const xingHtml = (state) =>
    `<script>window.crate=${JSON.stringify({ serverData: { APOLLO_STATE: state } })}</script>`;
  const jobsById = {
    101: {
      cities: ["Köln", "Dortmund", "Essen"],
      country: "DE",
      options: ["PARTLY_REMOTE"],
    },
    102: { cities: ["Steyr"], country: "AT", options: ["FULL_REMOTE"] },
    103: { cities: ["Gummersbach"], country: "DE", options: ["FULL_REMOTE"] },
    104: { cities: ["Köln"], country: "DE", options: [] },
    105: { cities: ["Essen"], country: "DE", options: ["PARTLY_REMOTE"] },
    106: { cities: ["Halle (Saale)"], country: "DE", options: ["FULL_REMOTE"] },
    107: { cities: ["Dortmund"], country: "DE", options: ["NON_REMOTE"] },
    108: { cities: ["Essen"], country: "DE", options: ["NON_REMOTE"] },
  };
  const searches = [];
  const details = [];
  const jobs = [];
  const result = await collectSource(
    source,
    {
      ...preferences,
      occupations: ["Rust"],
      places: [
        {
          name: "Dortmund",
          state: "Nordrhein-Westfalen",
          kind: "municipality",
          modes: ["hybrid"],
        },
        { name: "Ruhrgebiet", kind: "region", modes: ["on-site"] },
        { name: "Bremen", kind: "region", modes: ["remote"] },
        { name: "Deutschland", kind: "region", modes: ["remote"] },
      ],
    },
    (job) => jobs.push(job),
    noop,
    {
      fetch: async (href) => {
        const request = new URL(href);
        if (request.pathname === "/jobs/search/ki") {
          const p = request.searchParams;
          searches.push(p);
          const country = p.get("location") === "Deutschland";
          const city = p.get("location") === "Dortmund, Nordrhein-Westfalen";
          const ids = country
            ? p.get("page") === "1"
              ? [...Array(15).fill(102), 101, 103, 105, 103, 108]
              : [106]
            : city
              ? [101, 104, 107]
              : [];
          const records = ids.map((id) => {
            const ref = `VisibleJob:${id}.a1b2`;
            return [
              ref,
              {
                id: `${id}.a1b2`,
                url: `https://www.xing.com/jobs/rust-engineer-${id}`,
                title: `Rust Engineer ${id}`,
                locations: jobsById[id].cities.map((city) => ({ city })),
                ...(id === 108 && { remoteOptions: jobsById[id].options }),
                employmentType: { localizationValue: "Full-time" },
                application: { applyUrl: route },
              },
            ];
          });
          return new Response(
            xingHtml({
              ROOT_QUERY: {
                "jobSearchByQuery({})": {
                  total: country ? 21 : ids.length,
                  collection: records.map(([ref]) => ({
                    jobDetail: { __ref: ref },
                  })),
                },
              },
              ...Object.fromEntries(records),
            }),
          );
        }
        const id = request.pathname.split("-").at(-1);
        details.push(id);
        const job = jobsById[id];
        return new Response(
          xingHtml({
            [`VisibleJob:${id}.a1b2`]: {
              locations: job.cities.map((city) => ({
                city,
                country: { countryCode: job.country },
              })),
              remoteOptions: job.options,
              description: {
                tasksTitle: "Responsibilities",
                tasksContent: "<p>Build Rust tooling.</p>",
              },
            },
          }),
        );
      },
    },
  );
  assert.equal(result.state, "complete");
  assert.deepEqual(
    searches[0].get("location"),
    "Dortmund, Nordrhein-Westfalen",
  );
  assert.equal(searches[0].get("radius"), "1");
  const national = searches.filter((p) => p.get("location") === "Deutschland");
  assert.ok(national.some((p) => p.get("page") === "2"));
  assert.ok(
    national.every((p) => p.get("remoteOption") === "FULL_REMOTE.050e26"),
  );
  assert.ok(
    searches.some(
      (p) => p.get("location") === "Duisburg" && p.get("radius") === "50",
    ),
  );
  assert.ok(
    searches.some(
      (p) => p.get("location") === "Bremerhaven" && p.has("remoteOption"),
    ),
  );
  assert.deepEqual(details, ["101", "107", "102", "103", "105", "106"]);
  assert.deepEqual(
    jobs.map((job) => [job.externalId, job.mode]),
    [
      ["101", "hybrid"],
      ["107", "on-site"],
      ["103", "remote"],
      ["106", "remote"],
    ],
  );
  assert.deepEqual(jobs[0].places, ["Köln", "Dortmund", "Essen"]);
  assert.ok(
    jobs.every(
      (job) =>
        job.complete &&
        job.route === route &&
        job.description === "Responsibilities\nBuild Rust tooling.",
    ),
  );
  store.db.close();
});

test("XING reuses verified saved details across restarts and refreshes changed ads", async () => {
  const dir = await mkdtemp(join(tmpdir(), "falcon-xing-cache-"));
  const file = join(dir, "test.sqlite");
  let store = new Store(file);
  const url = "https://www.xing.com/jobs/kotlin-engineer-211";
  const ref = "VisibleJob:211.fixture";
  let refreshedAt = "2026-12-01T10:00:00.000Z";
  let detailRequests = 0;
  const html = (state) =>
    `<script>window.crate=${JSON.stringify({ serverData: { APOLLO_STATE: state } })}</script>`;
  const options = {
    credential: () => null,
    paid: false,
    transport: async (href) => {
      if (new URL(href).pathname === "/jobs/search/ki")
        return new Response(
          html({
            ROOT_QUERY: {
              "jobSearchByQuery({})": {
                total: 1,
                collection: [{ jobDetail: { __ref: ref } }],
              },
            },
            [ref]: {
              id: "211.fixture",
              url,
              title: "Kotlin Engineer",
              refreshedAt,
              locations: [{ city: "Lichtenau" }],
            },
          }),
        );
      assert.equal(href, url);
      detailRequests++;
      return new Response(
        html({
          [ref]: {
            description: { content: `<p>Revision ${detailRequests}.</p>` },
            locations: [
              {
                city: "Lichtenau",
                region: "Nordrhein-Westfalen",
                country: { countryCode: "DE" },
              },
            ],
            remoteOptions: ["PARTLY_REMOTE"],
          },
        }),
      );
    },
  };
  const search = async (state) => {
    const settings = store.settings();
    store.set("settings", {
      ...settings,
      sources: settings.sources.filter(({ id }) => id === "xing"),
      preferences: {
        ...settings.preferences,
        occupations: ["Kotlin"],
        places: [
          { name: "Lichtenau", state, kind: "municipality", modes: ["hybrid"] },
        ],
      },
    });
    const engine = new Engine(
      store,
      { tailoring: noop, applying: noop },
      options,
    );
    await engine.search();
    const [result] = store.searches()[0].results;
    assert.equal(result.state, "complete");
    return result.count;
  };
  try {
    store.set("paused", { sorting: true, tailoring: true, applying: true });
    store.ingest(
      posting({
        source: "xing",
        externalId: "211",
        url,
        title: "Kotlin Engineer",
        places: ["Lichtenau"],
        postedAt: refreshedAt,
      }),
    );
    assert.equal(await search("Nordrhein-Westfalen"), 1);
    assert.equal(detailRequests, 1);
    const first = store.sourcePosting("xing", "211");
    assert.equal(first.sourceUpdatedAt, refreshedAt);
    assert.deepEqual(first.sourceLocations, [
      { city: "Lichtenau", region: "Nordrhein-Westfalen", country: "DE" },
    ]);

    store.db.close();
    store = new Store(file);
    assert.equal(await search("Baden-Württemberg"), 0);
    assert.equal(await search("Nordrhein-Westfalen"), 1);
    assert.equal(detailRequests, 1);
    assert.equal(store.sourcePosting("xing", "211").description, "Revision 1.");

    refreshedAt = "2026-12-02T10:00:00.000Z";
    assert.equal(await search("Nordrhein-Westfalen"), 1);
    assert.equal(detailRequests, 2);
    assert.equal(store.sourcePosting("xing", "211").description, "Revision 2.");
  } finally {
    store.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("XING plans statewide coverage generically and keeps one query per scope for a custom field", () => {
  const city = {
    name: "Regensburg",
    kind: "municipality",
    modes: ["on-site", "hybrid"],
  };
  const state = { name: "Bayern", kind: "region", modes: city.modes };
  const area = {
    name: "Metropolregion München",
    kind: "region",
    modes: city.modes,
  };
  const plans = xingSearchPlan(["Kotlin"], [city, area, state]);
  const statePlan = xingSearchPlan(["Kotlin"], [state]);
  assert.equal(plans.direct.length, 1);
  assert.deepEqual(
    plans.direct.map(({ keywords, location, radius }) => [
      keywords,
      location,
      radius,
    ]),
    [["Kotlin", "Regensburg", 1]],
  );
  assert.deepEqual(plans.primary, statePlan.primary);
  assert.equal(plans.primary.length, plans.primaryPassSize);
  assert.ok(plans.primary.length > 3);
  assert.ok(plans.primary.some(({ location }) => location === "Schweinfurt"));
  const separate = xingSearchPlan(
    ["Kotlin"],
    [state, { ...area, modes: ["remote"] }],
  );
  assert.ok(
    separate.primary.some(
      ({ remote, places }) =>
        remote && places.some(({ name }) => name === area.name),
    ),
  );
});

test("XING prioritizes exact searches and rotates wider scopes and follow-ups across engine runs", async () => {
  const store = new Store(":memory:");
  const settings = store.settings();
  const modes = ["on-site", "hybrid", "remote"];
  const preferences = {
    ...settings.preferences,
    occupations: [
      "software-engineering",
      "data-and-analytics",
      "ai-and-perception",
    ],
    places: [
      { name: "Dortmund", kind: "municipality", modes },
      { name: "Ruhrgebiet", kind: "region", modes },
      { name: "Rhein-Ruhr", kind: "region", modes },
      { name: "Nordrhein-Westfalen", kind: "region", modes },
      { name: "Deutschland", kind: "region", modes: ["remote"] },
    ],
  };
  store.set("settings", {
    ...settings,
    preferences,
    sources: settings.sources.filter(({ id }) => id === "xing"),
  });
  const searches = [];
  const options = {
    credential: () => null,
    paid: false,
    transport: async (href) => {
      const request = new URL(href);
      assert.equal(request.pathname, "/jobs/search/ki");
      const p = request.searchParams;
      const page = Number(p.get("page"));
      searches.push({
        keywords: p.get("keywords"),
        location: p.get("location"),
        radius: p.get("radius"),
        remote: p.has("remoteOption"),
        page,
      });
      const ref = `VisibleJob:fixture-page-${page}`;
      const state = {
        ROOT_QUERY: {
          "jobSearchByQuery({})": {
            total: 40,
            collection: Array.from({ length: 20 }, () => ({
              jobDetail: { __ref: ref },
            })),
          },
        },
        [ref]: { id: `fixture-page-${page}` },
      };
      return new Response(
        `<script>window.crate=${JSON.stringify({ serverData: { APOLLO_STATE: state } })}</script>`,
      );
    },
  };
  const search = async () => {
    const engine = new Engine(
      store,
      { tailoring: noop, applying: noop },
      options,
    );
    await engine.search();
    const [result] = store.searches()[0].results;
    assert.deepEqual([result.state, result.pages], ["complete", 30]);
    return searches.splice(0);
  };
  const plan = xingSearchPlan(preferences.occupations, preferences.places);
  const runs = [];
  const regionalBudget = 24 - plan.directPassSize;
  for (let i = 0; i < Math.ceil(plan.primary.length / regionalBudget); i++)
    runs.push(await search());
  const [first, second] = runs;
  for (const [run, primary] of [
    [first, ["Software engineering", "Data engineering", "Machine learning"]],
    [
      second,
      ["Softwareentwicklung", "Dateningenieur", "Künstliche Intelligenz"],
    ],
  ]) {
    const heads = run.slice(0, plan.directPassSize);
    assert.ok(heads.every(({ page }) => page === 1));
    for (const term of primary) {
      const queries = heads.filter(({ keywords }) => keywords === term);
      assert.equal(queries.length, 2);
      assert.ok(
        queries.some(
          ({ location, radius }) => location === "Dortmund" && radius === "1",
        ),
      );
      assert.ok(
        queries.some(
          ({ location, remote }) => location === "Deutschland" && remote,
        ),
      );
    }
    assert.ok(run.slice(24, 27).every(({ page }) => page === 1));
    assert.ok(run.slice(27).every(({ page }) => page === 2));
  }
  assert.deepEqual(
    first.slice(24, 27).map(({ keywords }) => keywords),
    ["Software Developer", "Data Analyst", "Perception Engineer"],
  );
  assert.notDeepEqual(
    first.slice(24, 27).map(({ location }) => location),
    second.slice(24, 27).map(({ location }) => location),
  );
  assert.notDeepEqual(
    first.slice(27).map(({ location }) => location),
    second.slice(27).map(({ location }) => location),
  );
  const key = ({ keywords, location, radius, remote }) =>
    JSON.stringify([keywords, location, String(radius), remote]);
  const searchedRegions = new Set(
    runs.flatMap((run) => run.slice(plan.directPassSize, 24).map(key)),
  );
  assert.ok(plan.primary.every((query) => searchedRegions.has(key(query))));
  assert.equal(new Set(plan.primary.map(({ location }) => location)).size, 10);
  store.db.close();
});

test("Apify adapters consume recorded response shapes and release mode makes zero paid calls", async () => {
  const store = new Store(":memory:");
  const fixtures = {
    linkedin: {
      id: 11,
      link: "https://www.linkedin.com/jobs/view/11/",
      title: "Engineer",
      companyName: "Recorded LinkedIn",
      location: "Dortmund, Germany",
      descriptionText: "Build software",
      workplaceTypes: ["Hybrid"],
      postedAtTimestamp: Date.UTC(2026, 10, 29, 12),
      employmentType: "Full-time",
    },
    indeed: {
      id: "22",
      url: "https://de.indeed.com/viewjob?jk=22",
      positionName: "Engineer",
      company: "Recorded Indeed",
      description: "Build software",
      externalApplyLink:
        "https://jobs.example.com/indeed?utm_source=indeed&id=22",
      postedAt: null,
      postingDateParsed: "2026-11-26T20:16:57.244Z",
    },
    stepstone: {
      jobId: "33",
      canonicalUrl: "https://jobs.example.com/stepstone",
      title: "Engineer",
      company: "Recorded StepStone",
      descriptionHtml: "<p>Build software</p>",
    },
  };
  for (const source of store.settings().sources.filter((item) => item.paid)) {
    const filled = { ...source, budget: 1 };
    const disabled = await collectSource(
      filled,
      store.settings().preferences,
      noop,
      noop,
      {
        apify: "synthetic",
        fetch: () => assert.fail("No paid calls in release mode"),
      },
    );
    assert.equal(disabled.state, "budget");
    const result = await collectSource(
      filled,
      store.settings().preferences,
      (job) => store.ingest(job),
      noop,
      {
        apify: "synthetic",
        allowPaid: true,
        fetch: async (url, init) => {
          assert.match(url, /^https:\/\/api\.apify\.com\//);
          assert.equal(init.headers.Authorization, "Bearer synthetic");
          if (source.id === "linkedin") {
            const request = new URL(url);
            assert.equal(
              request.pathname,
              "/v2/acts/curious_coder~linkedin-jobs-scraper/run-sync-get-dataset-items",
            );
            assert.equal(request.searchParams.get("maxItems"), "1");
            assert.equal(
              request.searchParams.get("permissionLevel"),
              "LIMITED_PERMISSIONS",
            );
            assert.deepEqual(JSON.parse(init.body), {
              keywords: "Softwareentwickler",
              location: "Germany",
              limitPerSource: 1,
              scrapeCompany: false,
            });
          }
          return responses([fixtures[source.id]]);
        },
      },
    );
    assert.deepEqual([result.count, result.state], [1, "budget"]);
  }
  assert.equal(store.jobs().length, 3);
  const linkedin = parseApify("linkedin", fixtures.linkedin);
  assert.equal(linkedin.externalId, "11");
  assert.equal(linkedin.description, "Build software");
  assert.equal(linkedin.mode, "hybrid");
  assert.equal(linkedin.postedAt, "2026-11-29T12:00:00.000Z");
  assert.equal(linkedin.opportunity, "Vollzeit");
  const indeed = store.jobs().find((job) => job.source === "indeed");
  assert.equal(indeed.url, "https://de.indeed.com/viewjob?jk=22");
  assert.equal(indeed.route, "https://jobs.example.com/indeed?id=22");
  assert.equal(indeed.postedAt, "2026-11-26T20:16:57.244Z");
});

test("postings outside geographic preferences stay eligible and manual decisions persist", async () => {
  const store = new Store(":memory:");
  const settings = store.settings();
  const id = seed(store, {
    description: "Build Python services.",
    mode: "remote",
    places: ["Hamburg"],
  });
  const prefs = {
    ...settings.preferences,
    places: [
      {
        name: "Dortmund",
        kind: "municipality",
        modes: ["hybrid"],
      },
    ],
  };
  const prompt = sortingPrompt(store.job(id), settings, prefs);
  assert.match(prompt, /Other locations and work modes stay eligible/);
  assert.doesNotMatch(prompt, /Dortmund|Hamburg|hybrid/);
  await sortJob(store, id, settings, prefs, () =>
    model({
      verdict: "Strong match",
      reason: "The work matches.",
      passages: [1],
    }),
  );
  assert.equal(store.job(id).decision.verdict, "Strong match");
  store.decide(id, {
    verdict: "Possible match",
    reason: "Manual reversal",
    evidence: [],
    method: "user",
  });
  await sortJob(store, id, settings, prefs, () =>
    assert.fail("Sorting must keep a manual decision."),
  );
  assert.equal(store.job(id).decision.verdict, "Possible match");
  store.db.close();
});

test("long postings are intact, malformed evidence is retried and unknown usage stays unknown", async () => {
  const store = new Store(":memory:");
  const settings = { ...store.settings(), profile: sampleProfile() };
  const long = sortingCases.at(-1);
  const id = seed(store, long.posting);
  let attempts = 0;
  await sortJob(
    store,
    id,
    settings,
    settings.preferences,
    async (_settings, prompt) => {
      const lines = long.posting.description.trim().split("\n");
      for (const [index, line] of lines.entries())
        assert.ok(prompt.includes(`[${index + 1}] ${line}`));
      assert.ok(prompt.indexOf(long.decisive) > 3500);
      if (attempts) assert.match(prompt, /distinct integer passage numbers/);
      return model(
        {
          verdict: "Filtered out",
          reason: "Required clinical licence",
          passages: [++attempts === 1 ? lines.length + 1 : lines.length],
        },
        "session-" + attempts,
      );
    },
  );
  assert.deepEqual(
    store
      .sessions()
      .map((item) => [item.attempt, item.outcome, item.usage.cached]),
    [
      [2, "Accepted", null],
      [1, "Invalid posting passage reference", null],
    ],
  );
  assert.deepEqual(store.job(id).decision.evidence, [long.decisive]);
  assert.equal(store.sessions()[0].verdict, "Filtered out");
  assert.equal(store.sessions()[1].verdict, undefined);
  await assert.rejects(
    sortJob(
      store,
      id,
      { ...settings, contextChars: 1200 },
      settings.preferences,
      () => assert.fail(),
    ),
    /capacity/,
  );
});

test("sorting distinguishes invalid JSON from invalid passage references and preserves German punctuation", async (t) => {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const settings = store.settings();
  const original = "Deutschkenntnisse auf Niveau B2 – oder höher.";
  const id = seed(store, {
    description: "Du entwickelst Software.\r\n" + original,
  });
  let attempts = 0;
  await sortJob(store, id, settings, settings.preferences, async () => {
    if (++attempts === 1) return { ...model({}), output: "{" };
    return model({
      verdict: "Possible match",
      reason: "Check the language requirement.",
      passages: [2],
    });
  });
  assert.deepEqual(store.job(id).decision.evidence, [original]);
  assert.deepEqual(
    store.sessions().map((row) => row.outcome),
    ["Accepted", "Invalid JSON"],
  );
  for (const refs of [[], [0], [1, 1], [1.5], ["2"], [1, 2, 3, 4]]) {
    await assert.rejects(
      sortJob(store, id, settings, settings.preferences, async () =>
        model({
          verdict: "Strong match",
          reason: "Direct experience.",
          passages: refs,
        }),
      ),
      /invalid posting passage reference/i,
    );
  }
});

test("sorting keeps explicit experience and German requirements with their posting evidence", async (t) => {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const profile = sampleProfile();
  profile.corrections = ["German B2 · English C1"];
  const settings = {
    ...store.settings(),
    profile,
    jev: { sorting: true, inbox: false },
  };
  const german = "German at level C1 is required.";
  const seniority =
    "At least 5 years of commercial software development experience are required.";
  const job = seed(store, { description: `${german}\n${seniority}` });
  await sortJob(
    store,
    job,
    settings,
    settings.preferences,
    async (_settings, prompt) => {
      assert.match(prompt, /count overlapping periods once/);
      return model({
        verdict: "Filtered out",
        reason:
          "Both mandatory requirements exceed the candidate’s documented experience and German level.",
        passages: [1, 2],
        blockers: [
          { kind: "german", passage: 1 },
          { kind: "seniority", passage: 2 },
        ],
      });
    },
    () => assert.fail("The sorting model must review the explicit requirements."),
  );
  assert.deepEqual(store.job(job).decision.blockers, [
    { kind: "german", quote: german },
    { kind: "seniority", quote: seniority },
  ]);
  let mixedAttempts = 0;
  await sortJob(store, job, settings, settings.preferences, async () => {
    mixedAttempts++;
    return model({
      verdict: "Filtered out",
      reason: "Both requirements exceed the candidate’s qualifications.",
      passages: [1, 2],
      blockers: [
        { kind: "german", passage: 1 },
        { kind: "seniority", passage: 1 },
      ],
    });
  });
  assert.equal(mixedAttempts, 1);
  assert.equal(store.job(job).decision.verdict, "Filtered out");
  assert.deepEqual(store.job(job).decision.blockers, [
    { kind: "german", quote: german },
  ]);
  for (const [index, [description, kind]] of [
    ["Sehr gute Deutschkenntnisse in Wort und Schrift.", "german"],
    ["Deutschkenntnisse auf Niveau B2 oder C1.", "german"],
    ["Deutschkenntnisse auf Niveau C1 sind wünschenswert.", "german"],
    ["Mehrjährige Erfahrung in der Entwicklung ist erforderlich.", "seniority"],
  ].entries()) {
    const id = seed(store, {
      description,
      externalId: `fit-${index}`,
      url: `https://jobs.example.com/fit-${index}`,
      title: `Software Engineer ${index}`,
    });
    let attempts = 0;
    await sortJob(store, id, settings, settings.preferences, () => {
      attempts++;
      return model({
        verdict: "Filtered out",
        reason: "Check the requirement.",
        passages: [1],
        blockers: [{ kind, passage: 1 }],
      });
    });
    assert.equal(attempts, 1);
    assert.equal(store.job(id).decision, null);
    assert.match(store.job(id).review, /cited requirement needs verification/);
    assert.equal(store.sessions()[0].verdict, undefined);
  }
});

test("sorting binds CEFR levels to the language named in the posting", async (t) => {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const profile = sampleProfile();
  profile.corrections = ["German B2 · English C1"];
  const settings = { ...store.settings(), profile };
  const cases = [
    ["Very good German (C1) and good English (B2) skills are expected.", true],
    ["Sehr gute Deutschkenntnisse (C1) und gute Englischkenntnisse (B2)", true],
    [
      "Deutschkenntnisse mind. C1-Niveau; Englischkenntnisse wünschenswert",
      true,
    ],
    ["Kommunikationsfähigkeiten in Deutsch (mind. C1) und Englisch.", true],
    ["Fluency (C1) in English and German is mandatory.", true],
    ["C1 German and B2 English are required.", true],
    ["German (B2) and English (C1) are required.", false],
    ["Good German and English (C1) are required.", false],
    ["German (C1) or English (B2) is accepted.", false],
    ["B2 or C1 German is accepted.", false],
    ["German (C1) and English (B2) are preferred.", false],
    ["German C1 is not required.", false],
  ];

  for (const [index, [requirement, blocked]] of cases.entries()) {
    const id = seed(store, {
      description: `Build software. ${requirement}`,
      externalId: `cefr-${index}`,
      url: `https://jobs.example.com/cefr-${index}`,
      title: `CEFR test ${index}`,
    });
    let attempts = 0;
    await sortJob(
      store,
      id,
      settings,
      settings.preferences,
      (_settings, prompt) => {
        assert.ok(prompt.includes(`[2] ${requirement}`), requirement);
        attempts++;
        return model({
          verdict: "Filtered out",
          reason: "Check the language requirement in the posting.",
          passages: [2],
          blockers: [{ kind: "german", passage: 2 }],
        });
      },
    );
    assert.equal(attempts, 1, requirement);
    assert.equal(
      store.job(id).decision?.verdict,
      blocked ? "Filtered out" : undefined,
      requirement,
    );
    assert.deepEqual(
      store.job(id).decision?.blockers,
      blocked ? [{ kind: "german", quote: requirement }] : undefined,
      requirement,
    );
  }
});

test("unresolved jobs unlock manual application only after sorting settles and require draft approval", async (t) => {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const defaults = store.settings();
  const settings = { ...defaults, profile: { ...defaults.profile, cvMode: "latex" } };
  store.set("settings", settings);
  const id = seed(store);
  store.enqueue("sorting", id);
  assert.throws(() => store.reviewableJob(id), /Wait for sorting/);
  const sorting = store.claim("sorting");
  assert.throws(
    () => queueApplication(store, id, undefined, true, true),
    /Wait for sorting/,
  );
  store.settle(sorting.id, "waiting");
  assert.throws(() => store.reviewableJob(id), /Wait for sorting/);
  store.settle(sorting.id, "failed");
  assert.equal(store.reviewableJob(id).decision, null);
  queueApplication(store, id, undefined, true, true);
  assert.equal(store.application(id).state, "queued");
  const applying = store.claim("applying");
  assert.match(
    (await prepareApplication(store, "", applying, settings)).wait,
    /Waiting/,
  );
  const tailoring = store.claim("tailoring");
  store.saveDraft(tailoring.id, { jobId: id, status: "ready" });
  store.settle(tailoring.id, "done");
  await prepareApplication(store, "", applying, settings, () =>
    assert.fail("Unapproved CV reached the employer"),
  );
  assert.equal(store.application(id).state, "needs-input");
  assert.match(store.application(id).details, /Approve a tailored CV/);
});

test("sorting recovery requeues unresolved legacy failures once and preserves the paused workspace", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-sort-recovery-"));
  const file = join(root, "store.sqlite");
  const old = new Store(file);
  const message =
    "The subscription returned an invalid result twice. Review this item or retry it from Activity.";
  old.set("paused", { sorting: true, tailoring: true, applying: true });
  const ids = [];
  for (let index = 0; index < 4; index++) {
    const id = seed(old, {
      externalId: String(index),
      title: "Job " + index,
      url: "https://example.test/jobs/" + index,
    });
    ids.push(id);
    old.enqueue("sorting", id, { runId: 12 });
    const task = old.claim("sorting");
    const reason = index === 1 ? "Session timed out." : message;
    old.decide(
      id,
      index === 2
        ? {
            method: "user",
            verdict: "Possible match",
            reason: "My choice.",
            evidence: [],
          }
        : null,
      reason,
    );
    old.settle(task.id, "failed", reason);
  }
  old.enqueue("sorting", ids[3]);
  old.db.exec("PRAGMA user_version=21");
  old.db.close();
  try {
    for (let open = 0; open < 2; open++) {
      const current = new Store(file);
      try {
        assert.deepEqual(
          current
            .queues()
            .filter((t) => t.state === "queued")
            .map((t) => t.jobId)
            .sort((a, b) => a - b),
          [ids[0], ids[3]],
        );
        assert.equal(
          current.queues().find((t) => t.jobId === ids[0]).payload.runId,
          12,
        );
        assert.equal(current.job(ids[0]).review, null);
        assert.equal(current.job(ids[2]).decision.method, "user");
        assert.equal(current.paused().sorting, true);
      } finally {
        current.db.close();
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("crash recovery, manual pause, quota reset and concurrent lane progress", async () => {
  const filename = join(
    await mkdtemp(join(tmpdir(), "falcon-test-db-")),
    "state.sqlite",
  );
  let store = new Store(filename);
  const id = seed(store);
  for (const lane of ["sorting", "tailoring", "applying"])
    store.enqueue(lane, id);
  assert.equal(store.claim("sorting").state, "running");
  store.set("paused", { sorting: true, tailoring: false, applying: false });
  store.set("providerPause", {
    codex: new Date(Date.now() + 60_000).toISOString(),
  });
  store.db.close();
  store = new Store(filename);
  store.recover();
  const progress = [];
  const engine = new Engine(
    store,
    {
      tailoring: async () => {
        progress.push("tailoring");
      },
      applying: async () => {
        progress.push("applying");
      },
    },
    {
      paid: false,
      credential: () => null,
      runner: async () => {
        progress.push("sorting");
        return model({
          verdict: "Strong match",
          reason: "Good fit",
          passages: [1],
        });
      },
    },
  );
  engine.tick();
  assert.equal(engine.snapshot([]).stagesOff.applying, true);
  assert.equal(store.queues().find(({ lane }) => lane === "applying").state, "queued");
  assert.deepEqual(progress, []);
  engine.setStageOff("applying", false);
  await until(() => progress.length === 1);
  assert.deepEqual(progress, ["applying"]);
  store.set("providerPause", { codex: new Date(Date.now() - 1).toISOString() });
  engine.tick();
  await until(() => progress.length === 2);
  assert.deepEqual(progress, ["applying", "tailoring"]);
  engine.pause("sorting", false);
  await until(() => store.queues().every((item) => item.state === "done"));
  assert.equal(store.job(id).decision.verdict, "Strong match");
  store.db.close();
});

test("queue settings preserve legacy limits and schedule each lane independently", async () => {
  const store = new Store(":memory:");
  const legacy = { ...store.settings(), concurrency: 2 };
  delete legacy.tailoringConcurrency;
  delete legacy.applyingConcurrency;
  store.set("settings", legacy);
  assert.equal(store.settings().concurrency, 2);
  assert.equal(store.settings().tailoringConcurrency, 1);
  assert.equal(store.settings().applyingConcurrency, 1);
  store.set("settings", { ...store.settings(), tailoringConcurrency: 3 });

  const lanes = ["sorting", "tailoring", "applying"];
  for (let index = 0; index < 4; index++) {
    const url = `https://jobs.example.com/parallel-${index}`;
    const id = seed(store, {
      externalId: String(index),
      title: `Engineer ${index}`,
      url,
      route: url,
    });
    for (const lane of lanes) store.enqueue(lane, id);
  }
  let release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  const wait = async () => {
    await blocked;
  };
  const engine = new Engine(
    store,
    { tailoring: wait, applying: wait },
    {
      credential: () => null,
      paid: false,
      runner: async () => {
        await blocked;
        return model({
          verdict: "Strong match",
          reason: "Good fit",
          passages: [1],
        });
      },
    },
  );
  const running = () =>
    lanes.map(
      (lane) =>
        store
          .queues()
          .filter((task) => task.lane === lane && task.state === "running")
          .length,
    );
  try {
    engine.setStageOff("applying", false);
    assert.deepEqual(running(), [2, 3, 1]);
    store.set("settings", { ...store.settings(), applyingConcurrency: 2 });
    engine.tick();
    assert.deepEqual(running(), [2, 3, 2]);
  } finally {
    release();
    await until(() => store.queues().every((task) => task.state === "done"));
    store.db.close();
  }
});

test("saved portal logins are returned in order for employer HTTPS pages", () => {
  const store = new Store(":memory:");
  try {
    const port = "https://careers.example.com";
    const second = "https://applications.example.org";
    const legacy = {
      id: "legacy",
      label: "careers.example.com",
      identity: "old",
      kind: "site",
    };
    const reusable = {
      id: "reusable",
      label: "Test account",
      identity: "new",
      kind: "site",
      portalOrigins: [],
    };
    store.saveConnection(legacy, Buffer.from("fixture"));
    store.saveConnection(
      { id: "gmail", label: "Mail account", kind: "gmail" },
      Buffer.from("fixture"),
    );
    store.saveConnection(reusable, Buffer.from("fixture"));
    const choose = (url) =>
      loginsForPortal(store.connections(), new URL(url)).map(({ id }) => id);
    assert.deepEqual(choose(port), ["legacy", "reusable"]);
    assert.deepEqual(choose(second), ["legacy", "reusable"]);
    assert.deepEqual(choose("http://careers.example.com"), []);
    assert.deepEqual(choose("https://user@careers.example.com"), []);

    const company = portalLoginScope(new URL(port), "Example Company");
    const otherCompany = portalLoginScope(new URL(port), "Another Company");
    const otherHost = portalLoginScope(new URL(second), "Example Company");
    const time = Date.now();
    const ranked = (key, clock = time) =>
      availablePortalLogins(
        store,
        key,
        loginsForPortal(store.connections(), new URL(port)),
        clock,
      ).map(({ id }) => id);
    rememberPortalLogin(store, company, reusable.id, "accepted", time);
    assert.deepEqual(ranked(company), ["reusable", "legacy"]);
    assert.deepEqual(ranked(otherCompany), ["legacy", "reusable"]);
    assert.deepEqual(ranked(otherHost), ["legacy", "reusable"]);

    rememberPortalLogin(store, company, reusable.id, "rejected", time);
    assert.deepEqual(ranked(company), ["legacy"]);
    assert.deepEqual(ranked(company, time + 31 * 60_000), [
      "legacy",
      "reusable",
    ]);
    store.run("DELETE FROM connections WHERE id=?", reusable.id);
    assert.equal(store.rows("SELECT * FROM portal_login_history").length, 0);
  } finally {
    store.db.close();
  }
});

test("dashboard snapshots omit posting text and reuse unchanged job lists", (t) => {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const engine = new Engine(store, {}, { paid: false, credential: () => null });
  const revisions = [];
  const unsubscribe = store.onChange((revision) => revisions.push(revision));
  const post = posting({
    description: "Original posting",
    sourceText: "<p>Original posting</p>",
  });
  let id;
  store.atomic(() => {
    id = store.ingest(post).jobId;
    store.set("jobs-seen-through", id);
    assert.deepEqual(revisions, []);
  });
  assert.deepEqual(revisions, [store.revision]);
  const first = engine.snapshot([]);
  assert.equal(first.jobs[0].id, id);
  assert.equal("description" in first.jobs[0], false);
  assert.equal("sourceText" in first.jobs[0], false);
  assert.equal(store.job(id).sourceText, post.sourceText);

  const session = {
    task: "Sort posting",
    provider: "codex",
    jobId: id,
    model: null,
    attempt: 1,
    sessionId: null,
    usage: { input: null, cached: null, output: null },
    at: "2026-12-03T00:00:00Z",
    outcome: "Accepted",
  };
  store.atomic(() => {
    for (let index = 0; index <= 250; index++) store.addSession(session);
  });
  const update = engine.snapshot([], first.jobsVersion);
  assert.equal(update.jobs, undefined);
  assert.equal(update.jobSources, undefined);
  assert.equal(update.sessions.length, 250);
  assert.equal(store.sessions().length, 251);

  store.ingest({ ...post, sourceText: "<p>Refreshed posting</p>" });
  const changed = engine.snapshot([], first.jobsVersion);
  assert.equal(store.job(id).sourceText, "<p>Refreshed posting</p>");
  assert.equal(changed.jobs, undefined);
  assert.equal(
    changed.changedJobs[0].textVersion,
    first.jobs[0].textVersion + 1,
  );
  assert.equal(changed.changedJobs[0].id, id);
  assert.deepEqual(mergeLiveUpdate(first, changed), engine.snapshot([]));

  const beforeRollback = store.revision;
  assert.throws(
    () =>
      store.atomic(() => {
        store.set("jobs-seen-through", 0);
        store.enqueue("sorting", id);
        throw new Error("Rollback");
      }),
    /Rollback/,
  );
  assert.equal(store.revision, beforeRollback);
  assert.equal(store.jobsVersion, changed.jobsVersion);
  assert.equal(revisions.at(-1), beforeRollback);
  unsubscribe();
});

test("live batches recover missed updates and prune completed tasks outside recent history", (t) => {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const engine = new Engine(store, {}, { paid: false, credential: () => null });
  const old = store.ingest(posting()).jobId;
  const first = engine.snapshot([]);
  store.atomic(() => {
    for (let i = 0; i < 302; i++) {
      const { jobId } = store.ingest(
        posting({
          title: "Role " + i,
          externalId: String(i),
          url: "https://example.test/" + i,
          postedAt: null,
        }),
      );
      store.enqueue("sorting", jobId);
    }
    store.ingest(posting({ source: "other", externalId: "same-role" }));
  });
  const middle = mergeLiveUpdate(first, engine.snapshot([], first.jobsVersion));
  assert.deepEqual(middle, engine.snapshot([]));
  const oldest = middle.queues.at(-1);
  store.settle(oldest.id, "done");
  store.decide(old, {
    verdict: "Possible match",
    reason: "Match.",
    method: "user",
    evidence: [],
  });
  const delta = engine.snapshot([], middle.jobsVersion);
  assert.equal(delta.changedJobs.length, 1);
  assert.equal(delta.changedTasks.length, 1);
  assert.deepEqual(mergeLiveUpdate(middle, delta), engine.snapshot([]));
  assert.deepEqual(
    mergeLiveUpdate(first, engine.snapshot([], first.jobsVersion)),
    engine.snapshot([]),
  );
  store.atomic(() => {
    for (let i = 0; i < 4500; i++) store.settle(oldest.id, "done", String(i));
  });
  const reset = engine.snapshot([], first.jobsVersion);
  assert.ok(reset.jobs && reset.queues);
  assert.deepEqual(mergeLiveUpdate(first, reset), engine.snapshot([]));
});

test("search schedules from collection completion and saves the criteria for each run", async () => {
  const store = new Store(":memory:");
  const settings = store.settings();
  const setTerm = (term, intervalMinutes) =>
    store.set("settings", {
      ...settings,
      step: ONBOARDING_COMPLETE,
      sources: [settings.sources[0]],
      preferences: {
        ...settings.preferences,
        occupations: [term],
        intervalMinutes,
      },
    });
  let release;
  const latch = new Promise((resolve) => {
    release = resolve;
  });
  let calls = 0;
  const engine = new Engine(
    store,
    { tailoring: async () => {}, applying: async () => {} },
    {
      paid: false,
      credential: () => null,
      transport: async () => {
        calls++;
        await latch;
        return responses({ data: [], links: {} });
      },
    },
  );
  setTerm("First", 60);
  assert.equal(engine.snapshot([]).nextSearchAt, null);
  const first = engine.search();
  await engine.search();
  assert.equal(calls, 1);
  store.run(
    "UPDATE searches SET started=? WHERE id=?",
    new Date(Date.now() - 45 * 60_000).toISOString(),
    store.lastFullSearch().id,
  );
  assert.equal(engine.snapshot([]).nextSearchAt, null);
  release();
  await first;
  assert.equal(
    Date.parse(engine.snapshot([]).nextSearchAt),
    Date.parse(store.lastFullSearch().finished) + 60 * 60_000,
  );
  setTerm("Second", 120);
  await engine.search();
  assert.deepEqual(
    store.searches().map((run) => run.criteria.occupations),
    [["Second"], ["First"]],
  );
  const scheduled = engine.snapshot([]).nextSearchAt;
  const original = store.lastFullSearch();
  assert.equal(
    Date.parse(scheduled),
    Date.parse(original.finished) + 120 * 60_000,
  );
  const retry = settings.sources[0];
  store.set("settings", {
    ...store.settings(),
    sources: [retry, { ...settings.sources[1], enabled: true }],
  });
  const legacyRetry = store.startSearch(settings.preferences, [], true);
  store.updateSearch({
    ...store.search(legacyRetry),
    finished: new Date().toISOString(),
  });
  await engine.retrySource(retry.id);
  assert.equal(store.lastFullSearch().id, original.id);
  assert.equal(store.searches()[0].id, legacyRetry);
  assert.equal(engine.snapshot([]).sourceChecks[retry.id].state, "ready");
  assert.equal(engine.snapshot([]).nextSearchAt, scheduled);
  store.db.close();
});

test("manual searches stay off the timer and returning to automatic search starts a fresh wait", async (t) => {
  const store = new Store(":memory:");
  const begin = Date.parse("2026-12-12T12:00:00Z");
  const day = 86_400_000;
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: begin });
  const settings = store.settings();
  store.set("settings", {
    ...settings,
    step: ONBOARDING_COMPLETE,
    sources: [settings.sources.find(({ id }) => id === "arbeitnow")],
  });
  const id = store.startSearch(settings.preferences, []);
  store.updateSearch({
    ...store.search(id),
    finished: new Date(begin - day).toISOString(),
  });
  let requests = 0;
  const engine = new Engine(store, { tailoring: noop, applying: noop }, {
    credential: () => null,
    paid: false,
    transport: async () => {
      requests++;
      return responses({ data: [], links: {} });
    },
  });
  t.after(() => {
    engine.stop();
    store.db.close();
  });

  engine.start();
  engine.setSearchSchedule({ mode: "custom" });
  assert.equal(engine.snapshot([]).nextSearchAt, null);
  engine.setSearchSchedule({ mode: "custom", custom: { count: 4, unit: "days" } });
  assert.equal(Date.parse(engine.snapshot([]).nextSearchAt), begin + 3 * day);
  engine.setSearchSchedule({ mode: "manual" });
  t.mock.timers.tick(1000);
  assert.equal(engine.snapshot([]).nextSearchAt, null);
  assert.equal(requests, 0);

  const resumedAt = Date.now();
  engine.setSearchSchedule({ mode: "preset", minutes: 60 });
  assert.equal(Date.parse(engine.snapshot([]).nextSearchAt), resumedAt + 3_600_000);
  engine.setSearchSchedule({ mode: "custom" });
  assert.equal(Date.parse(engine.snapshot([]).nextSearchAt), resumedAt + 4 * day);

  engine.setSearchSchedule({ mode: "manual" });
  await engine.search();
  assert.equal(requests, 1);
  assert.equal(engine.snapshot([]).nextSearchAt, null);
  engine.setSearchSchedule({ mode: "preset", minutes: 30 });
  t.mock.timers.tick(30 * 60_000);
  assert.equal(requests, 2);
  await new Promise((resolve) => setImmediate(resolve));
});

test("search skips disabled sources and leaves postings out of the powered-off sorting queue", async (t) => {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const settings = store.settings();
  store.set("settings", {
    ...settings,
    sources: settings.sources.map((source) => ({ ...source, enabled: source.id === "arbeitnow" })),
  });
  store.set("paused", { sorting: true, tailoring: true, applying: true });
  store.startSearch(settings.preferences, ["arbeitnow", "ba"].map((source) => ({
    source, state: "pending", count: 0, pages: 0, message: "",
  })));
  const requests = [];
  const engine = new Engine(store, { tailoring: noop, applying: noop }, {
    credential: () => null,
    paid: false,
    transport: async (url) => {
      requests.push(new URL(url).hostname);
      return responses({
        data: [{
          slug: "sorting-off",
          url: "https://example.com/sorting-off",
          title: "Test Posting",
          description: "Test description",
          created_at: Math.floor(Date.now() / 1000),
        }],
        links: {},
      });
    },
  });
  engine.setStageOff("sorting", true);
  await engine.search();
  assert.deepEqual(requests, ["www.arbeitnow.com"]);
  const [collected] = store.jobs();
  assert.equal(store.activeTask("sorting", collected.id), null);
  engine.setStageOff("sorting", false);
  assert.equal(store.activeTask("sorting", collected.id).state, "queued");
});

test("manual source retry checks one page without collecting or enabling a source", async (t) => {
  const store = new Store(":memory:");
  const settings = store.settings();
  const source = settings.sources.find(({ id }) => id === "arbeitnow");
  store.set("settings", {
    ...settings,
    step: ONBOARDING_COMPLETE,
    sources: settings.sources.map((item) =>
      item === source ? { ...item, enabled: false } : item,
    ),
  });
  store.set("searchPaused", true);
  store.set("paused", { sorting: true, tailoring: true, applying: true });
  const fullId = store.startSearch(settings.preferences, []);
  store.updateSearch({
    ...store.search(fullId),
    finished: new Date().toISOString(),
  });
  const abandoned = store.startSearch(
    settings.preferences,
    [{ source: source.id, state: "running", count: 0, pages: 0, message: "" }],
    true,
  );
  const requests = [];
  let success = false;
  const engine = new Engine(
    store,
    { tailoring: async () => {}, applying: async () => {} },
    {
      paid: false,
      credential: () => null,
      transport: async (url) => {
        requests.push(String(url));
        return success
          ? responses({
              data: [{
                slug: "probe-job",
                url: "https://jobs.example.com/probe",
                title: "Listing returned by the probe",
              }],
              links: { next: "https://www.arbeitnow.com/api/job-board-api?page=2" },
            })
          : new Response(null, { status: 503 });
      },
    },
  );
  t.after(() => {
    engine.stop();
    store.db.close();
  });

  engine.start();
  assert.ok(store.search(abandoned).finished);
  assert.equal(store.search(abandoned).results[0].state, "partial");
  await assert.rejects(engine.search(), /Resume search/);
  await assert.rejects(engine.retrySource("unknown-source"), /could not be found/);
  const retry = engine.retrySource(source.id);
  assert.equal(engine.snapshot([]).sourceChecks[source.id].state, "checking");
  await engine.retrySource(source.id);
  await retry;
  assert.equal(engine.snapshot([]).sourceChecks[source.id].state, "failed");
  assert.equal(engine.snapshot([]).sourceChecks[source.id].error, "Source returned HTTP 503.");
  success = true;
  await engine.retrySource(source.id);
  assert.equal(engine.snapshot([]).sourceChecks[source.id].state, "ready");
  assert.deepEqual(store.searches().map(({ id }) => id), [abandoned, fullId]);
  assert.equal(store.jobs().length, 0);
  assert.equal(store.queues().length, 0);
  assert.equal(requests.length, 2);
  assert.ok(
    requests.every((url) => new URL(url).hostname === "www.arbeitnow.com"),
  );
  assert.equal(
    store.settings().sources.find(({ id }) => id === source.id).enabled,
    false,
  );
  assert.equal(store.lastFullSearch().id, fullId);
  const snapshot = engine.snapshot([]);
  assert.equal(snapshot.searchPaused, true);
  assert.equal(snapshot.nextSearchAt, null);
});

test("paid source retry reads the actor without starting an Apify run", async () => {
  const source = { id: "linkedin", label: "LinkedIn", paid: true, enabled: true, budget: 20 };
  const store = new Store(":memory:");
  const { preferences } = store.settings();
  store.db.close();
  let requests = 0;
  await checkSource(source, preferences, async (href, request) => {
    requests++;
    assert.equal(href, "https://api.apify.com/v2/acts/curious_coder~linkedin-jobs-scraper");
    assert.equal(request.method ?? "GET", "GET");
    assert.equal(new Headers(request.headers).get("Authorization"), "Bearer fixture-token");
    return responses({ data: { id: "fixture-actor" } });
  }, "fixture-token");
  assert.equal(requests, 1);
});

test("pausing search stops collection and keeps postings already collected", async (t) => {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const settings = store.settings();
  store.set("settings", {
    ...settings,
    sources: [settings.sources.find(({ id }) => id === "arbeitnow")],
  });
  let secondPage;
  const requested = new Promise((resolve) => { secondPage = resolve; });
  const engine = new Engine(store, { tailoring: async () => {}, applying: async () => {} }, {
    paid: false,
    credential: () => null,
    transport: async (url, { signal }) => {
      if (new URL(url).searchParams.has("page")) {
        secondPage();
        return new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      }
      return responses({
        data: [{
          slug: "software-engineer",
          title: "Software Engineer",
          company_name: "Example Systems",
          description: "Develop software.",
          location: "Dortmund",
          url: "https://example.test/engineering",
        }],
        links: { next: "https://www.arbeitnow.com/api/job-board-api?page=2" },
      });
    },
  });
  store.set("paused", {sorting: true, tailoring: true, applying: true});
  const search = engine.search();
  await Promise.race([requested, search.then(() => assert.fail("Search finished before requesting page two."))]);
  engine.pauseStage("search", true);
  await search;

  const [run] = store.searches();
  assert.ok(run.finished);
  assert.deepEqual(run.results, [{
    source: "arbeitnow",
    state: "partial",
    count: 1,
    pages: 1,
    message: "Stopped by request.",
  }]);
  assert.equal(store.jobs().length, 1);
  assert.equal(engine.snapshot([]).nextSearchAt, null);
});

test("opening a previously extracted CV recovers its header and body formatting from the original PDF", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-cv-format-"));
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage();
  const body = [
    "Builds data products",
    "with Python.",
    "• Published a dashboard.",
  ];
  ["Alex Example", "Software Engineer", "alex@example.test", ...body].forEach(
    (line, index) =>
      page.drawText(line, { font, x: 50, y: 760 - index * 20, size: 12 }),
  );
  const filename = join(root, "cv.pdf");
  await writeFile(filename, await pdf.save());
  const store = new Store(join(root, "falcon.sqlite"));
  try {
    const [document] = await importDocuments(store, root, [filename], "cv");
    const settings = store.settings();
    const resume = sampleProfile().masters.en;
    resume.firstName = "Alex Example";
    resume.lastName = "";
    resume.sections = [
      {
        heading: "Profile",
        kind: "other",
        entries: [
          {
            ...resume.sections[0].entries[0],
            title: "",
            subtitle: "",
            bullets: [
              "Builds data products with Python.",
              "Published a dashboard.",
            ],
          },
        ],
      },
    ];
    store.set("settings", {
      ...settings,
      profile: {
        ...settings.profile,
        source: document.id,
        masters: { en: resume },
      },
    });
    await refreshCvFormat(store, root);
    const profile = store.settings().profile;
    const updated = profile.masters.en;
    assert.equal(updated.firstName, "Alex");
    assert.equal(updated.lastName, "Example");
    assert.equal(updated.headline, "Software Engineer");
    assert.deepEqual(updated.sections[0].entries[0].paragraphIndexes, [0]);
    assert.deepEqual(
      updated.sections[0].entries[0].bullets,
      resume.sections[0].entries[0].bullets,
    );
    assert.equal(Boolean(profile.approved.en), false);
    assert.match(
      resumeHtml(updated, updated.sections, ""),
      /<p>Builds data products with Python\.<\/p><ul><li>Published a dashboard\.<\/li><\/ul>/,
    );
  } finally {
    store.db.close();
  }
});

test("CV fitting condenses projects first and leaves locked and mandatory entries", () => {
  const profile = sampleProfile();
  const sections = structuredClone([
    ...profile.masters.en.sections,
    ...profile.library,
  ]);
  assert.equal(condense(sections), true);
  assert.equal(sections.at(-1).entries.at(-1).bullets.length, 1);
  let more = true;
  while (more) more = condense(sections);
  assert.deepEqual(
    sections.flatMap((section) => section.entries).map((entry) => entry.id),
    ["locked", "education"],
  );
});

test("application answers, attachment selection and weekday reminders", () => {
  const store = new Store(":memory:");
  const answers = {
    ...store.settings().answers,
    availability: "relative",
    relativeWeeks: 2,
    annualSalary: 65000,
    hourlySalary: 20,
  };
  const student = formAnswers(answers, "Werkstudent", "2026-12-22");
  assert.deepEqual(
    [student.availability, student.annualSalary, student.hourlySalary],
    ["2027-01-05", "", "20"],
  );
  assert.equal(formAnswers(answers, "Vollzeit").annualSalary, "65000");
  assert.equal(formAnswers(answers, "Teilzeit").hourlySalary, "20");
  assert.equal(formAnswers(answers, "Teilzeit").annualSalary, "");
  assert.equal(addBusinessDays("2026-12-22", 5), "2026-12-29");
  assert.equal(addBusinessDays("2026-06-03", 1), "2026-06-04");
  assert.equal(addBusinessDays("2026-06-05", 1), "2026-06-08");
  const docs = chooseAttachments(
    [
      { name: "Transcript", required: true, kind: "other" },
      { name: "Reference letter", required: false, kind: "recommendation" },
    ],
    [],
  );
  assert.deepEqual(
    docs.map((document) => document.blocked),
    [true, false],
  );
  const app = {
    ...newApplication(1, posting().url, null),
    state: "submitted",
    submittedAt: "2026-12-22T18:00:00Z",
  };
  assert.equal(dueReminders([app], "2026-12-28").length, 0);
  assert.equal(dueReminders([app], "2026-12-29").length, 1);
  assert.equal(dueReminders([app], "2027-01-02").length, 0);
  assert.equal(
    dueReminders([{ ...app, snoozedUntil: "2026-12-31" }], "2026-12-30").length,
    0,
  );
  assert.equal(
    dueReminders([{ ...app, state: "rejected" }], "2026-12-30").length,
    0,
  );
});

test("mock portal handles verification, missing fields, route changes and uncertain or repeated clicks", async () => {
  const checked = inspectHtml(
    '<h1>Job</h1><a href="/apply?job=2">Apply now</a>',
    "https://jobs.example.com/post",
  );
  assert.equal(checked.entry, "https://jobs.example.com/apply?job=2");
  let fixtureSubmissions = 0;
  let mode = "login",
    routeChanged = false,
    passwordReset = false,
    loseReceipt = false;
  const fixture = {
    start: async () => ({
      mode,
      required: ["authorization"],
      passwordReset,
      routeChanged,
      verification: mode !== "guest",
    }),
    verify: async (code) => code === "012345",
    submit: async () => {
      fixtureSubmissions++;
      if (loseReceipt) throw new Error("Mock timeout");
      return {
        state: "submitted",
        reference: "MOCK-42",
        receipt: "Mock receipt",
      };
    },
  };
  const input = {
    identity: true,
    code: "012345",
    answers: { authorization: "Yes" },
  };
  assert.match(
    (await exercisePortal(fixture, { ...input, answers: {} })).detail,
    /authorization/,
  );
  assert.match(
    (await exercisePortal(fixture, { ...input, code: "999" })).detail,
    /verification/,
  );
  mode = "create";
  assert.match(
    (await exercisePortal(fixture, { ...input, identity: false })).detail,
    /identity/,
  );
  routeChanged = true;
  assert.match((await exercisePortal(fixture, input)).detail, /route/);
  passwordReset = true;
  assert.match(
    (await exercisePortal(fixture, { ...input, confirmedNewRoute: true }))
      .detail,
    /password reset/,
  );
  passwordReset = routeChanged = false;
  const successful = await exercisePortal(fixture, input);
  assert.equal(successful.state, "submitted");
  assert.equal(
    (await exercisePortal(fixture, input, successful)).reference,
    "MOCK-42",
  );
  mode = "guest";
  loseReceipt = true;
  const uncertain = await exercisePortal(fixture, input);
  assert.equal(
    (await exercisePortal(fixture, input, uncertain)).state,
    "uncertain",
  );
  assert.equal(fixtureSubmissions, 2);
});

test("applying pins the visible draft, waits for revisions and rejects uncertain retries", () => {
  const store = new Store(":memory:");
  const id = seed(store);
  const draft = store.saveDraft(1, {
    jobId: id,
    createdAt: "2026-11-25",
    profileUpdatedAt: "2026-11-20",
    language: "en",
    files: [],
    folder: "",
    status: "ready",
    pages: 1,
    notes: "",
  });
  queueApplication(store, id, draft.id);
  queueApplication(store, id, draft.id);
  assert.equal(store.queues().length, 1);
  assert.equal(store.application(id).draftId, draft.id);
  store.settle(store.queues()[0].id, "done");
  store.enqueue("tailoring", id);
  queueApplication(store, id, draft.id);
  assert.equal(store.application(id).draftId, null);
  store.saveApplication({ ...store.application(id), state: "uncertain" });
  assert.throws(
    () => queueApplication(store, id, draft.id),
    /Review the existing/,
  );
});

test("Gmail sign-in explains test-user restrictions, disabled API, and timeouts", async (t) => {
  const callback = (result) => async (url) => {
    const flow = new URL(url).searchParams;
    const redirect = new URL(flow.get("redirect_uri"));
    redirect.search = new URLSearchParams({
      state: flow.get("state"),
      ...result,
    });
    assert.equal(flow.get("code_challenge_method"), "S256");
    await (await fetch(redirect)).text();
  };
  await assert.rejects(
    authorizeGmail(
      "id",
      "secret",
      callback({
        error: "access_denied",
        error_description: "Access is restricted to test users.",
      }),
      () => assert.fail("Denied sign-in should not exchange a token"),
    ),
    /Add this Gmail account.*Test users/,
  );
  await assert.rejects(
    authorizeGmail(
      "id",
      "secret",
      callback({ code: "fixture" }),
      async (url) =>
        url.endsWith("/token")
          ? Response.json({ access_token: "fixture", refresh_token: "fixture" })
          : Response.json(
              { error: { details: [{ reason: "SERVICE_DISABLED" }] } },
              { status: 403 },
            ),
    ),
    /Enable the Gmail API/,
  );
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await assert.rejects(
    authorizeGmail("id", "secret", async () => t.mock.timers.tick(180_000)),
    /did not finish within three minutes/,
  );
});

test("Gmail retries network failures during token refresh and inbox reads", async () => {
  const credentials = JSON.stringify({
    clientId: "fixture-client",
    clientSecret: "fixture-secret",
    refreshToken: "fixture-refresh",
  });
  let tokenRequests = 0;
  let inboxRequests = 0;
  const mailbox = await gmailMailbox(credentials, async (url) => {
    if (url.endsWith("/token")) {
      if (++tokenRequests < 3) throw new TypeError("fetch failed");
      return Response.json({ access_token: "fixture-access" });
    }
    if (++inboxRequests === 1) throw new TypeError("fetch failed");
    return Response.json({});
  });
  const result = await mailbox.list("2026-12-01T00:00:00Z").next();
  assert.equal(result.done, true);
  assert.equal(tokenRequests, 3);
  assert.equal(inboxRequests, 2);
});

test("Gmail saves reconnect status for a rejected refresh without overwriting newer credentials", async () => {
  const secret = JSON.stringify({
    clientId: "id",
    clientSecret: "secret",
    refreshToken: "expired",
  });
  const store = new Store(":memory:");
  try {
    const connection = {
      id: "gmail-fixture",
      kind: "gmail",
      label: "fixture@example.test",
    };
    const original = Buffer.from("original cipher");
    const replacement = Buffer.from("replacement cipher");
    store.saveConnection(connection, original);
    let tokenRequests = 0;
    await assert.rejects(
      gmailMailbox(secret, async () => {
        tokenRequests++;
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      }),
      (error) => {
        assert.ok(error instanceof GmailReconnectError);
        assert.equal(
          store.markGmailReconnectNeeded(connection, original, error.message),
          true,
        );
        assert.equal(
          store.connections()[0].gmailReconnectReason,
          error.message,
        );
        return true;
      },
    );
    assert.equal(tokenRequests, 1);
    assert.deepEqual(store.secret(connection.id), original);
    store.saveConnection(connection, replacement);
    assert.equal(
      store.markGmailReconnectNeeded(connection, original, "Stale result"),
      false,
    );
    assert.equal(store.connections()[0].gmailReconnectReason, undefined);
    await assert.rejects(
      gmailMailbox(secret, async () =>
        Response.json({ error: "temporarily_unavailable" }, { status: 503 }),
      ),
      (error) =>
        !(error instanceof GmailReconnectError) &&
        /could not finish/.test(error.message),
    );
  } finally {
    store.db.close();
  }
});

test("fixture inbox catches up independently, saves a delayed receipt, and clears follow-up after rejection", async () => {
  const store = new Store(":memory:");
  const id = seed(store);
  store.saveApplication({
    ...newApplication(id, posting().url, null),
    state: "uncertain",
    reference: "FALCON-712",
  });
  const date = "2026-11-12T13:00:00.000Z";
  const fixture = [
    {
      id: "receipt",
      thread: "tracked",
      date,
      from: "hiring@example.com",
      subject: "Application received FALCON-712",
      body: "Thank you for applying.",
    },
    {
      id: "reject",
      thread: "tracked",
      date,
      from: "hiring@example.com",
      subject: "Application decision",
      body: "Unfortunately, we will not be moving forward. FALCON-712",
    },
    {
      id: "manual",
      thread: "other",
      date,
      from: "hiring@other.example.com",
      subject: "Application received",
      body: "Thank you for applying for another company.",
    },
  ];
  const dir = await mkdtemp(join(tmpdir(), "falcon-mail-"));
  const starts = [];
  const reviews = [];
  const runner = async (_settings, prompt) => {
    const request = JSON.parse(prompt.split("\n").at(-1));
    reviews.push(request);
    if (request.subject === "Application received")
      return model({ kind: "receipt", jobId: null });
    return model({ kind: request.kindHint, jobId: id });
  };
  const mailbox = {
    async *list(since) {
      starts.push(since);
      yield* fixture;
    },
  };
  await syncMailbox(
    store,
    dir,
    "one",
    mailbox,
    runner,
    "2026-11-13T14:00:00.000Z",
  );
  assert.deepEqual(
    [store.application(id).state, store.application(id).dismissed],
    ["rejected", true],
  );
  await syncMailbox(
    store,
    dir,
    "one",
    mailbox,
    runner,
    "2026-11-14T14:00:00.000Z",
  );
  await syncMailbox(
    store,
    dir,
    "two",
    {
      async *list(since) {
        starts.push(since);
        yield* [];
      },
    },
    undefined,
    "2026-11-14T14:00:00.000Z",
  );
  assert.notEqual(starts[1], starts[2]);
  assert.equal(store.get("mailbox:one", ""), "2026-11-14T14:00:00.000Z");
  assert.equal(store.rows("SELECT * FROM mailbox_seen").length, 3);
  assert.equal(reviews.length, 3);
  assert.equal(reviews[0].jobs[0].referenceMatch, true);
  assert.equal(reviews[1].jobs[0].threadMatch, true);
  assert.match(
    (
      await readdir(
        join(dir, "applications", "example-systems-software-engineer-1"),
      )
    )[0],
    /^receipt-/,
  );
});

test("quoted verification mail does not override the newest application reply", async (t) => {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const id = seed(store);
  const job = store.job(id);
  const candidates = [{
    job,
    application: { ...newApplication(id, job.url, null), reference: "TEST-1002" },
  }];
  const newest = "We have decided not to proceed with your application TEST-1002.";
  for (const history of [
    "----- Earlier email -----\nPlease verify your email.",
    "On Wednesday,\nRecruiting wrote:\nPlease verify your email.",
    "Am Mittwoch schrieb Recruiting:\nBitte geben Sie den Verifizierungscode ein.",
    "> Please verify your email.",
  ]) {
    const result = await matchMail(store, {
      id: "mail",
      thread: "thread",
      date: "2026-11-10T12:00:00Z",
      from: "hiring@example.com",
      subject: "Re: Verification code",
      body: `${newest}\n\n${history}`,
    }, candidates, async (_settings, prompt) => {
      const request = JSON.parse(prompt.split("\n").at(-1));
      assert.equal(request.text, newest);
      assert.equal(request.jobs[0].referenceMatch, true);
      return model({ kind: "rejection", jobId: id });
    });
    assert.deepEqual(result, { kind: "rejection", jobId: id });
  }
});

test("inbox matching reviews messages with and without local hints", async () => {
  const store = new Store(":memory:");
  const settings = store.settings();
  store.set("settings", {
    ...settings,
    inboxModels: { ...settings.inboxModels, codex: "inbox-fixture" },
  });
  const one = seed(store);
  const two = seed(store, {
    title: "Platform Developer",
    url: posting().url + "-two",
    externalId: "two",
  });
  const candidates = [one, two].map((id) => ({
    job: store.job(id),
    application: newApplication(id, store.job(id).url, null),
  }));
  const message = {
    id: "1",
    thread: "1",
    date: "2026-11-10T12:00:00Z",
    from: "hiring@example.com",
    subject: "Example Systems hiring",
    body: "Interview scheduling will follow.",
  };
  assert.equal(
    detectMail({ ...message, subject: "Verification code" }),
    "verification",
  );
  const result = await matchMail(
    store,
    message,
    candidates,
    async ({ provider, models }, prompt) => {
      assert.equal(models[provider], "inbox-fixture");
      assert.match(prompt, /Platform Developer/);
      return model({ kind: "interview", jobId: two });
    },
  );
  assert.equal(result.jobId, two);
  assert.equal(
    (
      await matchMail(
        store,
        {
          ...message,
          subject: "Hello from HR",
          body: "Are you free next week?",
        },
        candidates,
        async (_settings, prompt) => {
          const hints = JSON.parse(prompt.split("\n").at(-1));
          assert.equal(hints.kindHint, null);
          assert.deepEqual(
            hints.jobs.map((job) => job.id),
            [one, two],
          );
          assert.ok(
            hints.jobs.every((job) => !job.companyMention && !job.titleMention),
          );
          return model({ kind: "unrelated", jobId: null });
        },
      )
    ).jobId,
    null,
  );
  store.set("settings", {
    ...store.settings(),
    jev: { sorting: false, inbox: true },
  });
  const jev = async (state, questions) => {
    assert.equal(state.subject, message.subject);
    assert.ok(state.hints.jobs.every((job) => job.companyMention));
    assert.equal(questions.application.type, "choice");
    assert.match(questions.application.criteria[two], /Platform Developer/);
    return {
      kind: { choice: "interview", probabilities: { interview: 0.9 } },
      application: { choice: String(two), probabilities: { [two]: 0.9 } },
    };
  };
  assert.deepEqual(
    await matchMail(
      store,
      message,
      candidates,
      () => assert.fail("A confident match should stand"),
      jev,
    ),
    { kind: "interview", jobId: two },
  );
  assert.deepEqual(
    await matchMail(
      store,
      { ...message, subject: "Interview for REF-123" },
      [
        {
          ...candidates[0],
          application: {
            ...candidates[0].application,
            reference: "REF-123",
            thread: "1",
          },
        },
        candidates[1],
      ],
      () => assert.fail("A confident Jev match should stand"),
      async (state) => {
        assert.equal(state.hints.kindHint, "interview");
        assert.equal(state.hints.jobs[0].threadMatch, true);
        assert.equal(state.hints.jobs[0].referenceMatch, true);
        return {
          kind: { choice: "unrelated", probabilities: { unrelated: 0.9 } },
        };
      },
    ),
    { kind: "unrelated", jobId: null },
  );
  const fallback = async () => model({ kind: "interview", jobId: one });
  const failedJev = async () => {
    throw new Error("Unavailable");
  };
  assert.equal(
    (await matchMail(store, message, candidates, fallback, failedJev)).jobId,
    one,
  );
  assert.equal(
    (
      await matchMail(store, message, candidates, fallback, async () => ({
        kind: { choice: "interview", probabilities: { interview: 0.9 } },
        application: { choice: String(two), probabilities: { [two]: 0.5 } },
      }))
    ).jobId,
    one,
  );
  const verification = await matchMail(
    store,
    { ...message, subject: "Verification code" },
    candidates,
    () => assert.fail(),
    () => assert.fail("Verification messages stay out of Jev"),
  );
  assert.equal(verification.kind, "verification");
});
