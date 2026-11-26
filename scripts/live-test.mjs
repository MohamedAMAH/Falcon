import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { Store } from "../dist/desktop/main/store.js";
import { sortJob } from "../dist/desktop/main/decisions.js";
import {
  codexQuota,
  detect,
  subscription,
} from "../dist/desktop/main/subscription.js";
import { sampleProfile, sortingCases } from "../tests/samples.mjs";

const output = resolve("test-results", "live");
await mkdir(output, { recursive: true });
const store = new Store(":memory:");
const provider = await detect("codex");
assert.equal(provider.signIn, "subscription");
const settings = {
  ...store.settings(),
  models: { codex: process.env.FALCON_LIVE_CODEX_MODEL || "", claude: "" },
  profile: sampleProfile(),
};
const records = [];
async function check(item) {
  const { jobId } = store.ingest(item.posting);
  let sent = false;
  const raw = [];
  try {
    await sortJob(
      store,
      jobId,
      settings,
      settings.preferences,
      async (providerSettings, prompt, schema) => {
        sent =
          prompt.endsWith(item.posting.description) ||
          prompt.includes(item.posting.description + "\nA prior response");
        assert.ok(sent);
        const result = await subscription(providerSettings, prompt, schema);
        raw.push(result.output);
        return result;
      },
    );
  } finally {
    const sessions = store.sessions().filter((log) => log.jobId === jobId);
    records.push({
      name: item.name,
      expected: item.expected,
      decision: store.job(jobId).decision,
      fullPostingSent: sent,
      length: item.posting.description.length,
      decisiveAt: item.decisive
        ? item.posting.description.indexOf(item.decisive)
        : null,
      sessions,
      raw,
    });
  }
  const decision = store.job(jobId).decision;
  assert.equal(decision?.verdict, item.expected);
  assert.ok(
    decision.evidence.every((quote) =>
      item.posting.description.includes(quote),
    ),
  );
  if (item.decisive) {
    assert.ok(item.posting.description.indexOf(item.decisive) > 3500);
    assert.ok(decision.evidence.some((quote) => quote.includes("Approbation")));
  }
  assert.ok(
    store
      .sessions()
      .some(
        (log) => log.jobId === jobId && log.sessionId && log.usage.input > 0,
      ),
  );
}
const checks = [];
for (let i = 0; i < sortingCases.length; i += 2)
  checks.push(
    ...(await Promise.allSettled(sortingCases.slice(i, i + 2).map(check))),
  );
const quota = await codexQuota();
await writeFile(
  join(output, "sorting.json"),
  JSON.stringify(
    {
      cases: records,
      quota,
      failures: checks
        .filter((item) => item.status === "rejected")
        .map((item) => String(item.reason)),
      submissions: 0,
      emailsSent: 0,
      accountsCreated: 0,
      paidCalls: 0,
    },
    null,
    2,
  ),
);
for (const [index, result] of checks.entries())
  console.log(
    sortingCases[index].name,
    result.status === "fulfilled" ? "passed" : String(result.reason),
  );
assert.equal(checks.filter((result) => result.status === "rejected").length, 0);
