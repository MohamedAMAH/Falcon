import { mkdir, writeFile } from "node:fs/promises";
import { Store } from "../dist/desktop/main/store.js";
import { collectSource } from "../dist/desktop/main/sources.js";

const store = new Store(":memory:");
const settings = store.settings();
const criteria = {
  ...settings.preferences,
  occupations: ["Softwareentwickler"],
  places: [
    {
      name: "Dortmund",
      modes: ["hybrid", "on-site", "remote"],
      kind: "municipality",
      required: false,
    },
  ],
};
let completeObservations = 0;
const results = await Promise.all(
  settings.sources
    .filter((source) => !source.paid)
    .map((source) =>
      collectSource(
        source,
        criteria,
        (job) => {
          store.ingest(job);
          if (job.complete) completeObservations++;
        },
        (result) => {
          if (result.state !== "running")
            console.log(
              result.source,
              result.state,
              result.count,
              result.message,
            );
        },
      ),
    ),
);
const report = {
  criteria,
  results,
  unique: store.jobs().length,
  completeObservations,
  submissions: 0,
  emailsSent: 0,
  accountsCreated: 0,
  paidCalls: 0,
};
await mkdir("test-results/live", { recursive: true });
await writeFile(
  "test-results/live/sources.json",
  JSON.stringify(report, null, 2),
);
console.log(report.unique, "unique open postings");
