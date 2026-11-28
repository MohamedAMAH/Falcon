import assert from "node:assert/strict";
import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { Store, canonicalRoute } from "../dist/desktop/main/store.js";
import { Engine } from "../dist/desktop/main/engine.js";
import { collectSource, inspectHtml } from "../dist/desktop/main/sources.js";
import { deterministic, sortJob } from "../dist/desktop/main/decisions.js";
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
  queueApplication,
} from "../dist/desktop/main/applications.js";
import {
  detectMail,
  matchMail,
  syncMailbox,
} from "../dist/desktop/main/mail.js";
import { posting, sampleProfile, sortingCases } from "./samples.mjs";

const model = (output, id = "session") => ({
  id,
  model: "fixture",
  output: JSON.stringify(output),
  usage: { input: 102, cached: null, output: 23 },
});
const responses = (data) => Response.json(data);
const seed = (store, data = {}) => store.ingest(posting(data)).jobId;
const noop = () => {};

test("saved Falcon 1.0.0 workspaces keep their place across setup revisions", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-setup-"));
  for (const [previous, current] of [
    [0, 0],
    [1, 1],
    [2, 4],
    [3, 5],
    [4, 6],
    [5, 7],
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

test("legacy single-model settings get an independent applying model", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-model-settings-"));
  for (const step of [0, 9]) {
    const filename = join(root, `${step}.sqlite`);
    const old = new Store(filename);
    const legacy = { ...old.settings() };
    delete legacy.applyingModels;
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
    assert.equal("cvModels" in current.settings(), false);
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
  assert.equal("cvModels" in current.settings(), false);
  assert.equal(current.settings().step, 3);
  assert.equal(current.settings().tailoringModels.codex, "custom-tailoring");
  current.db.close();
});

test("workspaces resume at the correct step after tailoring setup and rules are removed", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-shorter-setup-"));
  for (const [previous, expected] of [
    [3, 3],
    [4, 3],
    [5, 3],
    [6, 4],
    [7, 5],
    [8, 6],
    [9, 7],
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

test("Arbeitnow follows all next links without age filtering and reports repeated pages", async () => {
  const store = new Store(":memory:");
  const calls = [];
  const result = await collectSource(
    store.settings().sources[0],
    store.settings().preferences,
    (job) => store.ingest(job),
    noop,
    {
      fetch: async (href) => {
        calls.push(href);
        const key = calls.length === 1 ? "early" : "old";
        return responses({
          data: [
            {
              slug: key,
              title: key,
              company_name: "Board company",
              url: "https://jobs.example.com/" + key,
              description: "<p>Full description</p>",
              created_at: key === "early" ? 1700000000 : 1400000000,
            },
          ],
          links: { next: "?page=2" },
        });
      },
    },
  );
  assert.deepEqual(
    store.jobs().map((item) => item.title),
    ["early", "old"],
  );
  assert.deepEqual(
    [result.pages, result.count, result.state],
    [2, 2, "capped"],
  );
  assert.ok(
    calls.every((href) =>
      [...new URL(href).searchParams.keys()].every((key) => key === "page"),
    ),
  );
});

test("the agency deduplicates overlapping terms and fetches the whole detail", async () => {
  const store = new Store(":memory:");
  const full = "Earlier content. ".repeat(400) + "Approbation is mandatory.";
  const result = await collectSource(
    store.settings().sources[1],
    { ...store.settings().preferences, occupations: ["Python", "SQL"] },
    (job) => store.ingest(job),
    noop,
    {
      fetch: async (href) =>
        href.includes("/jobdetails/")
          ? responses({
              stellenangebotsBeschreibung: full,
              externeURL: "https://employer.example.com/job/example",
            })
          : responses({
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
            }),
    },
  );
  assert.deepEqual([result.count, result.pages], [1, 2]);
  assert.equal(store.jobs()[0].description, full);
});

test("Apify adapters consume recorded response shapes and release mode makes zero paid calls", async () => {
  const store = new Store(":memory:");
  const fixtures = {
    linkedin: {
      id: "11",
      jobUrl: "https://jobs.example.com/linkedin",
      title: "Engineer",
      companyName: "Recorded LinkedIn",
      descriptionText: "Build software",
    },
    indeed: {
      id: "22",
      link: "https://jobs.example.com/indeed",
      positionName: "Engineer",
      company: "Recorded Indeed",
      description: "Build software",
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
          return responses([fixtures[source.id]]);
        },
      },
    );
    assert.deepEqual([result.count, result.state], [1, "budget"]);
  }
  assert.equal(store.jobs().length, 3);
});

test("deterministic filters use individual place modes and remain reversible", async () => {
  const store = new Store(":memory:");
  const settings = store.settings();
  const id = seed(store, { mode: "remote" });
  const prefs = {
    ...settings.preferences,
    places: [
      {
        name: "Dortmund",
        kind: "municipality",
        modes: ["hybrid"],
        required: true,
      },
    ],
  };
  await sortJob(store, id, settings, prefs, () =>
    assert.fail("An excluded job must not launch a model"),
  );
  assert.equal(store.job(id).decision.method, "rules");
  store.decide(id, {
    verdict: "Possible match",
    reason: "Manual reversal",
    evidence: [],
    method: "user",
  });
  await sortJob(store, id, settings, prefs);
  assert.equal(store.job(id).decision.verdict, "Possible match");
  assert.equal(deterministic(posting({ mode: null }), prefs), null);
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
      assert.ok(prompt.includes(long.posting.description));
      assert.ok(prompt.indexOf(long.decisive) > 3500);
      return model(
        {
          verdict: "Filtered out",
          reason: "Required clinical licence",
          evidence: [++attempts === 1 ? "Invented evidence" : long.decisive],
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
      [1, "Malformed output", null],
    ],
  );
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
          evidence: ["Python"],
        });
      },
    },
  );
  engine.tick();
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

test("search holds one run and saves the exact criteria used for each", async () => {
  const store = new Store(":memory:");
  const settings = store.settings();
  const setTerm = (term) =>
    store.set("settings", {
      ...settings,
      step: 7,
      sources: [settings.sources[0]],
      preferences: { ...settings.preferences, occupations: [term] },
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
  setTerm("First");
  const first = engine.search();
  await engine.search();
  assert.equal(calls, 1);
  release();
  await first;
  setTerm("Second");
  await engine.search();
  assert.deepEqual(
    store.searches().map((run) => run.criteria.occupations),
    [["Second"], ["First"]],
  );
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

test("application answers, attachment selection and reminders follow dates and regional holidays", () => {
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
  assert.equal(addBusinessDays("2026-12-22", 5, "NW"), "2026-12-30");
  assert.equal(addBusinessDays("2026-06-03", 1, "NW"), "2026-06-05");
  assert.equal(addBusinessDays("2026-06-03", 1, "BE"), "2026-06-04");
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
  assert.equal(dueReminders([app], "NW", "2026-12-29").length, 0);
  assert.equal(dueReminders([app], "NW", "2026-12-30").length, 1);
  assert.equal(
    dueReminders([{ ...app, snoozedUntil: "2026-12-31" }], "NW", "2026-12-30")
      .length,
    0,
  );
  assert.equal(
    dueReminders([{ ...app, state: "rejected" }], "NW", "2026-12-30").length,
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
    undefined,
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
    undefined,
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
  assert.match(
    (
      await readdir(
        join(dir, "applications", "example-systems-software-engineer-1"),
      )
    )[0],
    /^receipt-/,
  );
});

test("ambiguous tracked mail uses the subscription and unrelated manual applications are ignored", async () => {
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
        { ...message, subject: "Other company interview" },
        candidates,
        () => assert.fail(),
      )
    ).jobId,
    null,
  );
});
