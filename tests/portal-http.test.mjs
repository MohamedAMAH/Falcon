import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import {
  exercisePortal,
  prepareApplication,
  queueApplication,
} from "../dist/desktop/main/applications.js";
import { importDocuments } from "../dist/desktop/main/documents.js";
import { folderName, Store } from "../dist/desktop/main/store.js";
import { posting } from "./samples.mjs";

test("the loopback career portal requires missing details, permits fixture verification and records uncertain outcomes", async (t) => {
  const submits = [];
  let loseResponse = false;
  const portal = createServer(async (request, response) => {
    response.setHeader("Content-Type", "application/json");
    const path = request.url;
    if (path === "/flow" && request.method === "GET") {
      response.end(
        JSON.stringify({
          mode: "login",
          verification: true,
          required: ["authorization"],
          passwordReset: false,
          routeChanged: false,
        }),
      );
      return;
    }
    if (request.method !== "POST") {
      response.writeHead(405).end();
      return;
    }
    let data = "";
    for await (const part of request) data += part;
    const payload = JSON.parse(data);
    if (path === "/verify")
      response.end(JSON.stringify({ accepted: payload.code === "194250" }));
    else if (path === "/submit") {
      submits.push(payload);
      if (loseResponse) request.socket.destroy();
      else
        response.end(
          JSON.stringify({
            state: "submitted",
            reference: "FIXTURE-APPLICATION",
            receipt: "Synthetic receipt",
          }),
        );
    } else response.writeHead(404).end();
  });
  await new Promise((resolve) => portal.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => portal.close(resolve)));
  const root = `http://127.0.0.1:${portal.address().port}`;
  const get = async (path) => (await fetch(root + path)).json();
  const post = async (path, payload) =>
    (
      await fetch(root + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
    ).json();
  const driver = {
    start: () => get("/flow"),
    verify: async (code) => (await post("/verify", { code })).accepted,
    submit: (answers) => post("/submit", answers),
  };
  const answers = { authorization: "Synthetic yes" };
  assert.equal(
    (
      await exercisePortal(driver, {
        answers: {},
        code: "194250",
        identity: true,
      })
    ).state,
    "needs-input",
  );
  assert.equal(
    (await exercisePortal(driver, { answers, code: "000000", identity: true }))
      .state,
    "needs-input",
  );
  const submitted = await exercisePortal(driver, {
    answers,
    code: "194250",
    identity: true,
  });
  assert.equal(submitted.reference, "FIXTURE-APPLICATION");
  assert.equal(await exercisePortal(driver, { answers }, submitted), submitted);
  loseResponse = true;
  const uncertain = await exercisePortal(driver, {
    answers,
    code: "194250",
    identity: true,
  });
  assert.equal(uncertain.state, "uncertain");
  assert.equal(await exercisePortal(driver, { answers }, uncertain), uncertain);
  assert.deepEqual(submits, [answers, answers]);
});

test("application preparation asks for required answers and keeps selected attachments and draft versions", async () => {
  const root = await mkdtemp(join(tmpdir(), "falcon-portal-files-"));
  const store = new Store(":memory:");
  const job = posting({
    description: "Build Python data pipelines. Please upload a single PDF.",
  });
  const id = store.ingest(job).jobId;
  const document = await PDFDocument.create();
  document.addPage();
  const filepath = join(root, "transcript.pdf");
  await writeFile(filepath, await document.save());
  await importDocuments(store, root, [filepath], "transcript");
  const draft = store.saveDraft(1, {
    jobId: id,
    createdAt: "",
    profileUpdatedAt: "",
    language: "en",
    files: ["transcript.pdf"],
    folder: root,
    status: "ready",
    pages: 1,
    notes: "",
  });
  queueApplication(store, id, draft.id);
  const transport = async (url) =>
    new Response(
      url.endsWith("/apply")
        ? '<form action="/apply"><label for="proof">Transcript</label><input type="file" id="proof" required><label for="start">Start date</label><input id="start" name="start_date" required><label for="ref">Reference</label><input type="file" id="ref"><button>Apply</button></form>'
        : '<h1>The role</h1><a href="/apply">Apply now</a>',
    );
  const item = store.claim("applying");
  await prepareApplication(store, root, item, store.settings(), transport);
  const application = store.application(id);
  assert.equal(application.state, "needs-input");
  assert.deepEqual(application.questions, [
    { key: "start_date", label: "Start date" },
  ]);
  assert.equal(application.preparedAnswers.start_date, "");
  const folder = join(
    root,
    "applications",
    folderName(store.job(id)),
    `draft-${draft.id}`,
  );
  const combined = await PDFDocument.load(
    await readFile(join(folder, "application.pdf")),
  );
  assert.equal(combined.getPageCount(), 1);
  assert.ok(
    await readFile(
      join(folder, `attachment-${store.documents()[0].id.slice(0, 8)}.pdf`),
    ),
  );
});
