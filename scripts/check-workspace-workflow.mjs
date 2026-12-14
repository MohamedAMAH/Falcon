import assert from "node:assert/strict";
import { Store } from "../dist/desktop/main/storage/store.js";
import { collectSource } from "../dist/desktop/main/integrations/job-sources/sources.js";
import { careerSource } from "../dist/desktop/main/integrations/job-sources/career-boards.js";
import { verifyPosting } from "../dist/desktop/main/features/jobs/availability.js";
import { ModelApi } from "../dist/desktop/main/integrations/models/model-api.js";

const store = new Store(":memory:");
try {
  const { preferences } = store.settings();
  const greenhouse = careerSource("https://job-boards.greenhouse.io/example");
  assert(greenhouse);
  assert.equal(careerSource("https://127.0.0.1/example"), undefined);
  const received = [];
  await collectSource(
    greenhouse,
    preferences,
    (posting) => received.push(posting),
    () => {},
    {
      fetch: async (target) => {
        assert.equal(
          target,
          "https://boards-api.greenhouse.io/v1/boards/example/jobs?content=true",
        );
        return Response.json({
          jobs: [
            {
              id: 11,
              title: "Backend Engineer",
              location: { name: "Dortmund, Germany" },
              content: "<p>Build APIs</p>",
              absolute_url: "https://job-boards.greenhouse.io/example/jobs/11",
            },
            {
              id: 12,
              title: "Backend Engineer",
              location: { name: "Toronto, Canada" },
              content: "<p>Build APIs</p>",
              absolute_url: "https://job-boards.greenhouse.io/example/jobs/12",
            },
          ],
        });
      },
    },
  );
  assert.equal(received.length, 1);
  const posting = received[0];
  const { jobId } = store.ingest(posting);
  const alias = "https://boards.greenhouse.io/example/jobs/11";
  assert.equal(
    store.ingest({
      ...posting,
      source: "ba",
      externalId: "ba-11",
      route: alias,
      url: alias,
    }).jobId,
    jobId,
  );
  assert.notEqual(
    store.ingest({
      ...posting,
      externalId: "13",
      route: alias.replace("/11", "/13"),
    }).jobId,
    jobId,
  );
  await assert.rejects(
    verifyPosting(store, jobId, async () => new Response("", { status: 429 })),
  );
  assert.equal(store.job(jobId).availability.status, "unverified");
  await assert.rejects(
    verifyPosting(store, jobId, async () => new Response("", { status: 410 })),
  );
  assert.equal(store.job(jobId).availability.status, "closed");
  await assert.rejects(
    verifyPosting(store, jobId, async () => new Response("", { status: 429 })),
  );
  assert.equal(store.job(jobId).availability.status, "closed");
  await verifyPosting(
    store,
    jobId,
    async () =>
      new Response(
        '<script type="application/ld+json">{"@type":"JobPosting","description":"Build APIs"}</script>',
      ),
  );
  assert.equal(store.job(jobId).availability.status, "active");

  const runId = store.startSearch(preferences, []);
  store.enqueue("sorting", jobId, { runId });
  const task = store.claim("sorting");
  store.settle(task.id, "failed");
  assert.equal(Number(store.retrySortingGroup({ lane: "sorting", runId })), 1);
  assert.equal(Number(store.retrySortingGroup({ lane: "sorting", runId })), 0);

  const application = {
    jobId,
    route: posting.route,
    draftId: null,
    state: "interview",
    details: "",
    reference: null,
    thread: null,
    submittedAt: new Date().toISOString(),
    remindedOn: null,
    snoozedUntil: null,
    dismissed: false,
  };
  store.saveApplication(application);
  store.saveApplication({ ...application, state: "rejected" });
  assert(store.application(jobId).firstInterviewAt);
  assert(store.hasOtherApplicationAtRoute(alias, jobId + 1));

  const limits = [];
  await collectSource(
    {
      id: "indeed",
      label: "Indeed",
      paid: true,
      enabled: true,
      budget: 20,
      chargeLimitCents: 50,
    },
    { ...preferences, occupations: ["backend-development"] },
    () => {},
    () => {},
    {
      allowPaid: true,
      apify: "mock",
      fetch: async (target) => {
        limits.push(new URL(target).searchParams.get("maxTotalChargeUsd"));
        return Response.json([]);
      },
    },
  );
  assert.deepEqual(limits, ["0.17", "0.17", "0.16"]);

  const time = Date.now();
  store.set("model-api-catalog-v2", {
    openai: {
      updatedAt: time,
      models: [
        {
          provider: "openai",
          id: "gpt-6-luna",
          label: "Fixture",
          input: 100,
          output: 100,
        },
      ],
    },
  });
  let requests = 0;
  const api = new ModelApi(
    store,
    () => "mock",
    async () => {
      requests++;
      return Response.json({
        status: "completed",
        output_text: "{}",
        usage: { input_tokens: 100, output_tokens: 50 },
      });
    },
    () => time,
  );
  const setBudget = (cents) =>
    store.set("settings", {
      ...store.settings(),
      modelApi: { spending: { openai: { dailyCents: cents } } },
    });
  setBudget(0);
  await assert.rejects(
    api.run("api:openai:gpt-6-luna", "Prompt", {}),
    /daily spending limit/,
  );
  assert.equal(requests, 0);
  setBudget(1);
  await api.run("api:openai:gpt-6-luna", "Prompt", {});
  assert.equal(requests, 1);
  assert.equal(api.usage("openai").todayCostNanos, 15_000);
  assert.equal(api.usage("openai").estimatedCostNanos, 15_000);
  console.log(
    "Passed careers boards, ATS identity, availability, grouped retries, application milestones and billing checks.",
  );
} finally {
  store.db.close();
}
