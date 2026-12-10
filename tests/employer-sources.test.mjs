import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Engine } from "../dist/desktop/main/engine.js";
import { collectSource } from "../dist/desktop/main/sources.js";
import { Store } from "../dist/desktop/main/store.js";
import {
  employerSources,
  favoriteEmployers,
} from "../dist/desktop/shared/employers.js";
import { germanPostingCity } from "../dist/desktop/shared/places.js";
import { ONBOARDING_COMPLETE } from "../dist/desktop/shared/types.js";
import { posting } from "./samples.mjs";

const additional = [
  "abb",
  "bosch",
  "celonis",
  "databricks",
  "jetbrains",
  "kuka",
  "nvidia",
  "servicenow",
  "zeiss",
];

test("existing workspaces and setup drafts gain every employer source without resetting source choices", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "falcon-employer-sources-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const filename = join(folder, "workspace.sqlite");
  const old = new Store(filename);
  const sources = old
    .settings()
    .sources.filter(({ id }) => !additional.includes(id))
    .map((source) =>
      source.id === "xing" ? { ...source, enabled: false } : source,
    );
  old.set("settings", { ...old.settings(), sources });
  old.saveSetupDraft({ sources });
  old.db.exec("PRAGMA user_version=25");
  old.db.close();
  const upgraded = new Store(filename);
  try {
    for (const saved of [
      upgraded.settings().sources,
      upgraded.setupDrafts().sources,
    ]) {
      assert.deepEqual(saved.slice(0, sources.length), sources);
      assert.deepEqual(
        saved.slice(sources.length).map(({ id }) => id),
        additional,
      );
    }
    const isFavorite = favoriteEmployers(upgraded.settings().sources);
    assert.ok(isFavorite("Amazon Web Services Germany GmbH", ["xing"]));
    assert.ok(isFavorite("Eviden Germany", ["arbeitnow"]));
    assert.ok(isFavorite("A group subsidiary", ["siemens"]));
    assert.equal(isFavorite("Amazonia", ["arbeitnow"]), false);
    const noAmazon = favoriteEmployers(
      upgraded
        .settings()
        .sources.map((source) =>
          source.id === "amazon" ? { ...source, enabled: false } : source,
        ),
    );
    assert.equal(noAmazon("Amazon Web Services", ["amazon"]), false);
    assert.equal(germanPostingCity("Munich, Germany"), "München");
    assert.equal(germanPostingCity("Vienna, Austria"), undefined);
  } finally {
    upgraded.db.close();
  }
});

test("the nine selected employer sites yield complete German postings", async () => {
  const date = "2026-12-10T12:00:00Z";
  const title = "Software Engineer";
  const description = "<p>Develop software for industrial robots.</p>";
  const fakeUrl = "https://jobs.example.com/123";
  const greenhouse = (path) =>
    path.endsWith("/jobs")
      ? Response.json({
          jobs: [
            {
              id: 123,
              title,
              absolute_url: fakeUrl,
              location: { name: "Munich, Germany; Vienna, Austria" },
              updated_at: date,
            },
            {
              id: 456,
              title,
              absolute_url: fakeUrl + "4",
              location: { name: "Vienna, Austria" },
            },
          ],
        })
      : Response.json({
          content: "&lt;p&gt;Develop software for industrial robots.&lt;/p&gt;",
        });
  const workday = (path, init) => {
    if (!path.endsWith("/jobs"))
      return Response.json({
        jobPostingInfo: { location: "Munich", jobDescription: description },
      });
    assert.ok(JSON.parse(init.body).appliedFacets.locationCountry.length);
    return Response.json({
      total: 1,
      jobPostings: [
        {
          title,
          externalPath: "/job/Munich/Software-Engineer_JR1",
          locationsText: "Munich",
          postedOn: "Posted Today",
        },
      ],
    });
  };
  const fixtures = {
    abb: workday,
    bosch: (path) =>
      path.endsWith("/postings")
        ? Response.json({
            totalFound: 1,
            content: [
              {
                id: "123",
                name: title,
                location: { city: "Munich", country: "de" },
                releasedDate: date,
              },
            ],
          })
        : Response.json({
            jobAd: { sections: { jobDescription: { text: description } } },
          }),
    celonis: greenhouse,
    databricks: greenhouse,
    jetbrains: greenhouse,
    kuka: (path) =>
      path.endsWith("/getjobs")
        ? Response.json({
            items: [
              {
                item_id: "1",
                headline: title,
                href: "/job/1",
                facetsTop: ["Munich, Germany", "KUKA", "hybrid"],
              },
            ],
          })
        : new Response(
            `<div class="mod-jobprofile__text">${description}</div>`,
          ),
    nvidia: (path) =>
      path.endsWith("/search")
        ? Response.json({
            data: {
              count: 1,
              positions: [
                {
                  id: "123",
                  name: title,
                  locations: ["Munich, Germany", "Prague, Czechia"],
                },
              ],
            },
          })
        : Response.json({ data: { jobDescription: description } }),
    servicenow: (path) =>
      path === "/jobs/"
        ? new Response(
            `<div class="card-job"><h2 class="card-title"><a class="js-view-job" href="/jobs/jbr123/software-engineer/">${title}</a></h2><span class="job-location-item">Munich</span></div>`,
          )
        : new Response(
            `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", description })}</script>`,
          ),
    zeiss: workday,
  };
  const store = new Store(":memory:");
  const { preferences } = store.settings();
  store.db.close();
  for (const id of additional) {
    const source = employerSources.find((item) => item.id === id);
    const collected = [];
    const result = await collectSource(
      source,
      preferences,
      (job) => collected.push(job),
      () => {},
      {
        searchStartedAt: date,
        fetch: async (url, init) => fixtures[id](new URL(url).pathname, init),
      },
    );
    assert.equal(result.state, "complete", id);
    assert.equal(collected.length, 1, id);
    assert.deepEqual(collected[0].places, ["München"], id);
    assert.equal(
      collected[0].description,
      "Develop software for industrial robots.",
      id,
    );
  }
});

test("direct employer search covers Germany and queues a collected posting for normal sorting", async (t) => {
  const store = new Store(":memory:");
  const settings = store.settings();
  const source = settings.sources.find(({ id }) => id === "amazon");
  store.set("settings", {
    ...settings,
    step: ONBOARDING_COMPLETE,
    sources: [source],
    preferences: {
      ...settings.preferences,
      places: [{ name: "Dortmund", kind: "municipality", modes: ["on-site"] }],
    },
  });
  store.set("paused", { sorting: true, tailoring: true, applying: true });
  const date = new Date().toISOString();
  const existing = store.ingest(
    posting({
      source: "xing",
      externalId: "already-seen",
      title: "Software Engineer",
      company: "Amazon Web Services",
      places: ["München"],
    }),
  ).jobId;
  const engine = new Engine(
    store,
    { tailoring: async () => {}, applying: async () => {} },
    {
      credential: () => null,
      paid: false,
      transport: async (url) => {
        const request = new URL(url);
        assert.equal(request.hostname, "www.amazon.jobs");
        assert.equal(
          request.searchParams.get("normalized_country_code[]"),
          "DEU",
        );
        const job = {
          id: "fixture-amazon",
          title: "Software Engineer",
          job_path: "/en/jobs/fixture-amazon",
          description: "<p>Build and maintain data pipelines.</p>",
          posted_date: date,
          business_category: "aws",
        };
        return Response.json({
          jobs: [
            {
              ...job,
              locations: [
                JSON.stringify({ countryIso3a: "DEU", city: "Munich" }),
              ],
            },
            { ...job, id: "elsewhere", country_code: "AUT", city: "Vienna" },
          ],
          hits: 2,
        });
      },
    },
  );
  t.after(() => {
    engine.stop();
    store.db.close();
  });
  await engine.search();
  assert.equal(store.lastFullSearch().results[0].state, "complete");
  assert.equal(store.jobs().length, 1);
  assert.equal(store.sourcePosting("amazon", "fixture-amazon").complete, true);
  assert.deepEqual(
    new Set(store.jobSources()[existing]),
    new Set(["xing", "amazon"]),
  );
  assert.ok(store.active("sorting", existing));
});
