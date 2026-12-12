import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { app } from "electron";
import { Store } from "../dist/desktop/main/store.js";
import { applicationPdfNames } from "../dist/desktop/shared/documents.js";
import {
  readPdf,
  renderPdf,
  resumeHtml,
  tailor,
} from "../dist/desktop/main/documents.js";
import {
  germanLockedText,
  lockedText,
  sampleProfile,
  sortingCases,
} from "../tests/samples.mjs";

const out = resolve("test-results", "live", "documents");
const appData = join(out, "electron-profile");
mkdirSync(appData, { recursive: true });
app.setPath("userData", appData);
app.on("window-all-closed", () => {});
void app
  .whenReady()
  .then(run)
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });

async function run() {
  await mkdir(out, { recursive: true });
  const store = new Store(":memory:");
  const profile = sampleProfile();
  const pdfNames = applicationPdfNames(profile);
  const settings = {
    ...store.settings(),
    tailoringModels: {
      codex: process.env.FALCON_LIVE_CODEX_MODEL || "",
      claude: "",
    },
    profile,
  };
  const report = [];
  store.set("settings", settings);
  let status = 0;

  try {
    for (const master of Object.values(profile.masters)) {
      const pdf = await renderPdf(resumeHtml(master, master.sections, ""));
      assert.equal(pdf.pages, 1);
      await writeFile(join(out, `master-${master.language}.pdf`), pdf.buffer);
    }
    const ids = sortingCases
      .slice(0, 2)
      .map((item) => store.ingest(item.posting).jobId);
    for (const [index, [jobId, comments]] of [
      [ids[0], ""],
      [ids[1], ""],
      [
        ids[0],
        'In the cover letter, describe the SQL checks as "data quality checks" and mention public transit in the first paragraph. Keep every factual claim grounded.',
      ],
    ].entries()) {
      try {
        store.enqueue("tailoring", jobId, { comments });
        const task = store.claim("tailoring");
        const transport = async () =>
          new Response("<h1>Sample open posting</h1>", { status: 200 });
        await tailor(store, out, task, settings, { transport });
        store.settle(task.id, "done");
        const draft = store.draftForTask(task.id);
        const version = index === 2 ? "revised-en" : draft.language;
        for (const file of draft.files)
          await copyFile(
            join(draft.folder, file),
            join(out, version + "-" + file),
          );
        const cv = await readPdf(join(draft.folder, pdfNames.cv));
        const letter = await readPdf(join(draft.folder, pdfNames.coverLetter));
        const source = JSON.parse(
          await readFile(join(draft.folder, "content.json"), "utf8"),
        );
        const locked = draft.language === "en" ? lockedText : germanLockedText;
        const audit = {
          version,
          status: draft.status,
          pages: draft.pages,
          locked,
          lockedPresent: cv.text.includes(locked),
          linkPreserved: cv.links.some(
            (link) => link.url === "https://example.com/portfolio",
          ),
          cvText: cv.text,
          letterText: letter.text,
          comments,
          firstParagraph: source.coverLetter.find(
            (paragraph) => paragraph.trim().split(/\s+/).length >= 8,
          ),
        };
        report.push(audit);
        assert.equal(draft.pages, 1);
        assert.equal(draft.status, "ready");
        assert.ok(audit.lockedPresent);
        assert.ok(audit.linkPreserved);
        if (index === 2) {
          assert.match(
            letter.text.replace(/\s+/g, " "),
            /data quality checks/i,
          );
          assert.match(audit.firstParagraph, /public transit/i);
        }
        console.log(version, "passed");
      } catch (error) {
        report.push({ index, error: String(error) });
        console.error(String(error));
        status = 1;
      }
    }
  } catch (error) {
    report.push({ error: String(error) });
    status = 1;
  } finally {
    await writeFile(
      join(out, "tailoring.json"),
      JSON.stringify(
        {
          drafts: report,
          sessions: store.sessions(),
          submissions: 0,
          emailsSent: 0,
          accountsCreated: 0,
          paidCalls: 0,
        },
        null,
        2,
      ),
    );
    store.db.close();
    app.exit(status);
  }
}
