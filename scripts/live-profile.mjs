import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Store } from "../dist/desktop/main/store.js";
import {
  extractResume,
  importDocuments,
  translateResume,
} from "../dist/desktop/main/documents.js";
import { subscription } from "../dist/desktop/main/subscription.js";

const root = resolve("test-results", "live", "profile");
const source = resolve("test-results", "live", "documents", "master-en.pdf");
const store = new Store(":memory:");
const run = (settings, ...args) =>
  subscription(
    {
      ...settings,
      models: {
        ...settings.models,
        codex: process.env.FALCON_LIVE_CODEX_MODEL || settings.models.codex,
      },
    },
    ...args,
  );
const [record] = await importDocuments(store, root, [source], "cv");
await extractResume(store, root, record.id, "en", run);
const extracted = store.settings();
const english = extracted.profile.masters.en;
assert.equal(english.firstName, "Alex");
assert.equal(english.lastName, "Example");
assert.deepEqual(
  english.sections.map((section) => section.heading),
  ["Experience", "Education"],
);
assert.equal(extracted.profile.approved.en, false);
assert.ok(
  english.links.some((link) => link.url === "https://example.com/portfolio"),
);
assert.deepEqual(
  await readFile(source),
  await readFile(join(root, "originals", record.id, record.filename)),
);
store.set("settings", {
  ...extracted,
  profile: { ...extracted.profile, approved: { en: true } },
});
await translateResume(store, run);
const { profile } = store.settings();
assert.equal(profile.approved.de, false);
assert.equal(profile.masters.de.firstName, english.firstName);
assert.equal(profile.masters.de.lastName, english.lastName);
assert.equal(profile.masters.de.sections.length, english.sections.length);
assert.deepEqual(profile.masters.de.links, english.links);
const report = {
  preservedOriginal: true,
  sourceHeadings: english.sections.map((section) => section.heading),
  translatedHeadings: profile.masters.de.sections.map(
    (section) => section.heading,
  ),
  translationAwaitingApproval: true,
  sessions: store.sessions(),
};
await writeFile(join(root, "result.json"), JSON.stringify(report, null, 2));
console.log("Synthetic CV import, extraction and translation approval passed");
