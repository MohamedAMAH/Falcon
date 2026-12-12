import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import {
  exercisePortal,
  newApplication,
  prepareApplication,
  queueApplication,
} from "../dist/desktop/main/applications.js";
import { importDocuments } from "../dist/desktop/main/documents.js";
import {
  resumeApplication,
  runApplication,
} from "../dist/desktop/main/portal.js";
import {
  availablePortalLogins,
  portalAccount,
  portalLoginScope,
  rememberPortalLogin,
} from "../dist/desktop/main/portal-logins.js";
import { folderName, Store } from "../dist/desktop/main/store.js";
import { posting, sampleProfile } from "./samples.mjs";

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
  store.set("settings", { ...store.settings(), profile: sampleProfile() });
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
  const attachment = `attachment-${store.documents()[0].id.slice(0, 8)}.pdf`;
  assert.deepEqual((await readdir(folder)).sort(), [
    attachment,
    "transcript.pdf",
  ]);
  assert.deepEqual(
    await readFile(join(folder, attachment)),
    await readFile(filepath),
  );
});

test("applying learns verified portal logins and handles registration and verification", async (t) => {
  for (const outcome of [
    "accepted",
    "preferred",
    "registration",
    "verification",
    "rejected",
    "ambiguous",
  ]) {
    await t.test(outcome, async (t) => {
      const store = new Store(":memory:");
      t.after(() => store.db.close());
      const id = store.ingest(posting()).jobId;
      const route = "https://careers.example.com/apply";
      const signInRoute = "https://careers.example.com/sign-in";
      const portal = portalLoginScope(new URL(route), store.job(id).company);
      store.saveApplication({
        ...newApplication(id, route, 1),
        state: "entry-point",
        autoSubmit: true,
      });
      store.enqueue("applying", id, { draftId: 1 });
      const task = store.claim("applying");
      const otherRoute = "https://careers.example.com/another-application";
      let otherTask;
      if (outcome === "accepted") {
        const other = store.ingest(
          posting({
            externalId: "other",
            title: "Another role",
            url: "https://jobs.example.com/other",
          }),
        ).jobId;
        store.saveApplication({
          ...newApplication(other, otherRoute, 1),
          state: "entry-point",
          autoSubmit: true,
        });
        store.enqueue("applying", other, { draftId: 1 });
        otherTask = store.claim("applying");
      }
      const logins = ["first", "second", "third"].map((id) => ({
        id,
        identity: id + "@example.test",
        password: "fixture-password-" + id,
      }));
      for (const { id, identity } of logins)
        store.saveConnection(
          { id, identity, label: identity, kind: "site" },
          Buffer.from("fixture"),
        );
      rememberPortalLogin(
        store,
        portal,
        outcome === "preferred" ? "third" : "first",
        "accepted",
      );
      const attempts = [];
      const values = new Map();
      let registrationReturns = 0;
      let step = "sign-in";
      let text = "Sign in";
      const loginFields = [
        { key: "email", label: "Email", type: "email" },
        { key: "password", label: "Password", type: "password" },
      ].map((field) => ({
        ...field,
        form: 0,
        autocomplete: "",
        required: true,
        filled: false,
        invalid: false,
        options: [],
      }));
      const browser = {
        async open() {
          return { page: 1 };
        },
        async navigate(_tab, url) {
          assert.equal(step, "registration");
          assert.equal(url, signInRoute);
          registrationReturns++;
          step = "sign-in";
          text = "Sign in";
        },
        async snapshot() {
          const fields =
            step === "sign-in"
              ? loginFields
              : step === "registration"
                ? [loginFields[0]]
                : [];
          const refs = fields.map(({ key, label }) => ({
            ref: key,
            role: "textbox",
            name: label,
          }));
          if (step === "sign-in")
            refs.push({ ref: "sign-in", role: "button", name: "Sign in" });
          if (step === "accepted")
            refs.push({ ref: "sign-out", role: "link", name: "Sign out" });
          const url =
            step === "sign-in"
              ? signInRoute
              : step === "registration"
                ? "https://careers.example.com/register"
                : route;
          return { url, text, fields, refs, formActions: [url] };
        },
        async fill(_tab, ref, value) {
          assert.equal(step, "sign-in");
          values.set(ref, value);
        },
        async click(_tab, ref) {
          assert.equal(ref, "sign-in");
          const login = logins.find(
            ({ identity }) => identity === values.get("email"),
          );
          assert.ok(login);
          assert.equal(values.get("password"), login.password);
          attempts.push(login.id);
          if (otherTask && attempts.length === 1) {
            const result = await runApplication(
              store,
              tmpdir(),
              otherTask,
              store.settings(),
              otherOptions(),
            );
            assert.match(result?.wait, /Another application is signing in/);
          }
          if (outcome === "ambiguous") {
            step = "ambiguous";
            text = "Application";
          } else if (outcome === "registration" && login.id === "first") {
            step = "registration";
            text = "Create your account";
          } else if (login.id === "first" || outcome === "rejected") {
            text = "Invalid credentials for attempt " + attempts.length;
          } else {
            step = outcome === "verification" ? "verification" : "accepted";
            text =
              outcome === "verification" ? "Verification code" : "Application";
          }
        },
      };
      let reopened = 0;
      const otherOptions = () => ({
        logins: () => logins,
        browser: async () => ({
          ...browser,
          async open() {
            return { page: 2 };
          },
          async navigate(_tab, url) {
            assert.equal(url, otherRoute);
            reopened++;
            step = "accepted";
            text = "Application";
          },
          async fill() {
            assert.fail("A concurrent job tried to fill the sign-in form.");
          },
        }),
      });
      await runApplication(store, tmpdir(), task, store.settings(), {
        browser: async () => browser,
        logins: () => logins,
      });
      assert.deepEqual(
        attempts,
        {
          accepted: ["first", "second"],
          preferred: ["third"],
          registration: ["first", "second"],
          verification: ["first", "second"],
          rejected: ["first", "second", "third"],
          ambiguous: ["first"],
        }[outcome],
      );
      assert.equal(registrationReturns, Number(outcome === "registration"));
      assert.deepEqual(
        availablePortalLogins(store, portal, logins).map(({ id }) => id),
        {
          accepted: ["second", "third"],
          preferred: ["third", "first", "second"],
          registration: ["second", "third"],
          verification: ["third"],
          rejected: [],
          ambiguous: ["second", "third"],
        }[outcome],
      );
      const application = store.application(id);
      assert.equal(application.state, "needs-input");
      assert.match(
        application.details,
        {
          accepted: /another application step/,
          preferred: /another application step/,
          registration: /another application step/,
          verification: /verification/,
          rejected: /available saved logins/,
          ambiguous: /could not confirm the sign-in/,
        }[outcome],
      );
      if (otherTask) {
        step = "sign-in";
        text = "Sign in";
        await runApplication(
          store,
          tmpdir(),
          otherTask,
          store.settings(),
          otherOptions(),
        );
        assert.equal(reopened, 1);
        assert.match(
          store.application(otherTask.jobId).details,
          /another application step/,
        );
      }
    });
  }
});

test("new portals register once with the first saved login", async (t) => {
  for (const outcome of [
    "created",
    "existing",
    "verification",
    "no-registration",
  ]) {
    await t.test(outcome, async (t) => {
      const store = new Store(":memory:");
      t.after(() => store.db.close());
      const logins = ["first", "second"].map((id) => ({
        id,
        identity: id + "@example.test",
        password: "fixture-password-" + id,
      }));
      for (const { id, identity } of logins)
        store.saveConnection(
          { id, identity, label: identity, kind: "site" },
          Buffer.from("fixture"),
        );
      const origin = "https://careers.example.com";
      const route = origin + "/apply";
      const loginUrl = origin + "/sign-in";
      const registrationUrl = origin + "/register";
      const id = store.ingest(posting()).jobId;
      store.saveApplication({
        ...newApplication(id, route, 1),
        state: "entry-point",
        autoSubmit: true,
      });
      store.enqueue("applying", id, { draftId: 1 });
      const task = store.claim("applying");
      const portal = portalLoginScope(new URL(route), store.job(id).company);
      let step = "sign-in";
      let text = "Sign in";
      const submitted = [];
      const values = new Map();
      const browser = {
        async open() {
          return { page: 1 };
        },
        async navigate(_tab, url) {
          assert.equal(step, "register");
          assert.equal(url, loginUrl);
          step = "sign-in";
          text = "Sign in";
          values.clear();
        },
        async snapshot() {
          const registering = step === "register";
          const signingIn = step === "sign-in";
          const fields =
            registering || signingIn
              ? [
                  { key: "email", label: "Email", type: "email" },
                  { key: "password", label: "Password", type: "password" },
                  ...(registering
                    ? [
                        {
                          key: "confirm",
                          label: "Confirm password",
                          type: "password",
                        },
                      ]
                    : []),
                ].map((field) => ({
                  ...field,
                  autocomplete: "",
                  form: 0,
                  required: true,
                  filled: values.has(field.key),
                  invalid: false,
                  options: [],
                }))
              : [];
          const refs = fields.map(({ key, label }) => ({
            ref: key,
            role: "textbox",
            name: label,
          }));
          if (signingIn) {
            refs.push({ ref: "login", role: "button", name: "Sign in" });
            if (outcome !== "no-registration")
              refs.push({
                ref: "open",
                role: "link",
                name: "Create an account",
              });
          }
          if (registering)
            refs.push({
              ref: "create",
              role: "button",
              name: "Create account",
            });
          if (step === "accepted")
            refs.push({ ref: "logout", role: "link", name: "Sign out" });
          const url = registering
            ? registrationUrl
            : signingIn
              ? loginUrl
              : route;
          return { url, text, fields, refs, formActions: [url] };
        },
        async fill(_tab, ref, value) {
          values.set(ref, value);
        },
        async click(_tab, ref) {
          if (ref === "open") {
            assert.equal(values.size, 0);
            step = "register";
            text = "Create an account";
            return;
          }
          assert.equal(values.get("email"), logins[0].identity);
          assert.equal(values.get("password"), logins[0].password);
          submitted.push(ref);
          if (ref === "create") {
            assert.equal(portalAccount(store, portal).state, "registering");
            assert.equal(values.get("confirm"), logins[0].password);
            if (outcome === "existing") {
              text = "An account with this email already exists.";
              return;
            }
            if (outcome === "verification") {
              step = "verify";
              text = "Check your email to activate your account.";
              return;
            }
          } else {
            assert.equal(ref, "login");
            assert.equal(portalAccount(store, portal).state, "sign-in");
          }
          step = "accepted";
          text = "Application";
        },
      };
      await runApplication(store, tmpdir(), task, store.settings(), {
        browser: async () => browser,
        logins: () => logins,
      });
      assert.deepEqual(
        submitted,
        {
          created: ["create"],
          existing: ["create", "login"],
          verification: ["create"],
          "no-registration": [],
        }[outcome],
      );
      assert.deepEqual(
        portalAccount(store, portal),
        outcome === "no-registration"
          ? null
          : {
              id: "first",
              state: outcome === "verification" ? "registering" : "verified",
            },
      );
      assert.match(
        store.application(id).details,
        outcome === "verification"
          ? /verification/
          : outcome === "no-registration"
            ? /complete registration/i
            : /another application step/,
      );
    });
  }
});

test("applying carries the chosen CV through the form, resumes missing answers, and submits once", async (t) => {
  for (const mode of ["confirmed", "lost confirmation", "original CV", "approved CV"]) {
    await t.test(mode, async () => {
      const root = await mkdtemp(join(tmpdir(), "falcon-submit-"));
      const store = new Store(":memory:");
      const settings = { ...store.settings(), profile: sampleProfile() };
      if (mode === "approved CV") settings.profile.cvMode = "latex";
      store.set("settings", settings);
      const id = store.ingest(posting()).jobId;
      const disconnected = mode === "lost confirmation";
      const coverLetter =
        mode === "confirmed" ? Buffer.from("pinned cover letter") : null;
      let cv = Buffer.from("pinned CV");
      let originalCvId;
      let approvedCv;
      let draftId = null;
      if (mode === "original CV") {
        const pdf = await PDFDocument.create();
        pdf.addPage();
        cv = Buffer.from(await pdf.save());
        const file = join(root, "uploaded.pdf");
        await writeFile(file, cv);
        const [original] = await importDocuments(store, root, [file], "cv");
        originalCvId = original.id;
        queueApplication(store, id, { originalCvId }, true);
        assert.deepEqual(
          store.queues().map(({ lane }) => lane),
          ["applying"],
        );
        pdf.addPage();
        await writeFile(file, await pdf.save());
        const [replacement] = await importDocuments(store, root, [file], "cv");
        store.set("settings", {
          ...settings,
          profile: { ...settings.profile, source: replacement.id },
        });
        store.enqueue("tailoring", id);
      } else if (mode === "approved CV") {
        const pdf = await PDFDocument.create();
        pdf.addPage();
        cv = Buffer.from(await pdf.save());
        approvedCv = { layoutId: "approved-layout", language: "de" };
        const layout = join(root, "cv-layouts", approvedCv.layoutId);
        await mkdir(layout, { recursive: true });
        await writeFile(join(layout, "de.pdf"), cv);
        await writeFile(join(layout, "en.pdf"), Buffer.from("Different PDF"));
        queueApplication(store, id, { approvedCv }, true);
        assert.deepEqual(store.queues().map(({ lane }) => lane), ["applying"]);
        store.enqueue("tailoring", id);
      } else {
        draftId = store.saveDraft(1, {
          jobId: id,
          createdAt: "",
          profileUpdatedAt: "",
          language: "en",
          files: coverLetter ? ["cv.pdf", "cover-letter.pdf"] : ["cv.pdf"],
          folder: root,
          status: "ready",
          pages: 1,
          notes: "",
        }).id;
        await writeFile(join(root, "cv.pdf"), cv);
        if (coverLetter)
          await writeFile(join(root, "cover-letter.pdf"), coverLetter);
        queueApplication(store, id, draftId, true);
      }
      const tab = { page: 42 };
      const answers = new Map();
      let opens = 0;
      let submits = 0;
      let uploads = 0;
      let page = 0;
      const stepFields = [
        [
          { key: "email", label: "Email", type: "email" },
          { key: "cv", label: "CV", type: "file" },
          ...(coverLetter
            ? [
                { key: "letter", label: "Cover letter", type: "file" },
                { key: "bundle", label: "Complete application (single PDF)", type: "file" },
              ]
            : []),
          {
            key: "right",
            label: "Are you authorized to work in Germany?",
            type: "select-one",
          },
          {
            key: "student",
            label: "Are you currently enrolled at a university?",
            type: "text",
          },
        ],
        [{ key: "summary", label: "Why this role?", type: "textarea" }],
        [],
      ];
      const href = new URL("/apply", store.job(id).url).href;
      const browser = {
        async open(url) {
          assert.equal(url, href);
          opens++;
          return tab;
        },
        async snapshot(selected) {
          assert.equal(selected.page, tab.page);
          const fields = stepFields[page].map((field) => ({
            ...field,
            required: field.key !== "bundle",
            filled: answers.has(field.key),
            invalid: field.key !== "bundle" && !answers.has(field.key),
            autocomplete: "",
            options:
              field.type === "select-one" ? [{ value: "ja", label: "Ja" }] : [],
          }));
          const refs = fields.map(({ key, label, type }) => ({
            ref: key,
            name: label,
            role: type === "file" ? "button" : "textbox",
          }));
          if (page < 2)
            refs.push({
              ref: "advance",
              role: "button",
              name: page === 0 ? "Continue" : "Submit application",
            });
          return {
            url: page ? href + "/" + page : href,
            fields,
            refs,
            formActions: [href],
            text:
              page === 2
                ? "Thank you for applying\nApplication reference: FIXTURE-42"
                : "Application",
          };
        },
        async upload(_tab, ref, file) {
          assert.ok(ref === "cv" || (ref === "letter" && coverLetter));
          assert.equal(
            basename(file),
            ref === "cv" ? "AlexExampleCV.pdf" : "AlexExampleCoverLetter.pdf",
          );
          assert.deepEqual(await readFile(file), ref === "cv" ? cv : coverLetter);
          uploads++;
          answers.set(ref, true);
        },
        async fill(_tab, ref, value) {
          answers.set(ref, value);
        },
        async click(_tab, ref) {
          assert.equal(ref, "advance");
          assert.equal(store.application(id).state, "uncertain");
          if (page++ === 1) {
            submits++;
            if (disconnected) throw new Error("Connection lost after click");
          }
        },
      };
      const options = {
        transport: async () =>
          new Response('<h1>Job</h1><a href="/apply">Apply now</a>'),
        browser: async () => browser,
      };
      const first = store.claim("applying");
      await runApplication(store, root, first, settings, options);
      store.settle(first.id, "done");
      const pending = store.application(id);
      assert.equal(pending.state, "needs-input");
      assert.equal(pending.originalCvId, originalCvId);
      assert.deepEqual(pending.approvedCv, approvedCv);
      assert.deepEqual(pending.questions, [
        { key: "portal:summary", label: "Why this role?" },
      ]);
      store.saveApplication({
        ...pending,
        preparedAnswers: {
          ...pending.preparedAnswers,
          "portal:summary": "Relevant work",
        },
      });
      resumeApplication(store, id);
      const second = store.claim("applying");
      await runApplication(store, root, second, settings, options);
      await runApplication(store, root, second, settings, options);
      assert.equal(opens, 1);
      assert.equal(uploads, coverLetter ? 2 : 1);
      assert.equal(submits, 1);
      assert.equal(answers.get("email"), settings.profile.masters.en.email);
      assert.equal(answers.get("right"), "ja");
      assert.equal(answers.get("student"), "Yes");
      assert.equal(answers.get("summary"), "Relevant work");
      if (disconnected) {
        assert.equal(store.application(id).state, "uncertain");
        assert.throws(
          () => queueApplication(store, id, draftId, true),
          /existing application/,
        );
      } else {
        assert.equal(store.application(id).state, "submitted");
        assert.equal(store.application(id).reference, "FIXTURE-42");
        const record = JSON.parse(
          await readFile(
            join(
              root,
              "applications",
              folderName(store.job(id)),
              "submission-record.json",
            ),
            "utf8",
          ),
        );
        assert.equal(record.draftId, draftId);
        assert.equal(record.originalCvId, originalCvId);
        assert.deepEqual(record.approvedCv, approvedCv);
        assert.deepEqual(
          record.uploadedFiles,
          coverLetter
            ? ["AlexExampleCV.pdf", "AlexExampleCoverLetter.pdf"]
            : ["AlexExampleCV.pdf"],
        );
        assert.equal(record.actualAnswers["Why this role?"], "Relevant work");
      }
      store.db.close();
    });
  }
});
