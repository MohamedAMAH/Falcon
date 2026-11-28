import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { _electron, expect } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { appInfo } from "../dist/desktop/main/app-info.js";
import { Store } from "../dist/desktop/main/store.js";
import { posting, sampleProfile } from "../tests/samples.mjs";

const packaged = process.argv.includes("--packaged");
const setupOnly = process.argv.includes("--setup-only");
const out = resolve(
  "test-results",
  process.platform + (packaged ? "-package" : "-desktop"),
);
await mkdir(out, { recursive: true });
const sandbox = await mkdtemp(join(out, "run-"));
const data = join(sandbox, "data");
await mkdir(join(data, "workspace"), { recursive: true });
const filename = join(data, "workspace", "falcon.sqlite");
const source = new Store(filename);
source.set("settings", {
  ...source.settings(),
  concurrency: 3,
  contextChars: 170_000,
});
source.set("providers", {
  codex: {
    installed: true,
    signIn: "subscription",
    detail: "Signed in with ChatGPT (fixture)",
    models: [
      { id: "gpt-6-luna", label: "GPT-6-Luna" },
      { id: "gpt-6.2-sol", label: "GPT-6.2-Sol" },
      { id: "other-model", label: "Other model" },
      ...Array.from({ length: 8 }, (_, index) => ({
        id: `extra-${index + 1}`,
        label: `Extra model ${index + 1}`,
      })),
    ],
  },
  claude: {
    installed: true,
    signIn: "signed-out",
    detail: "Sign in with Claude Code (fixture)",
    models: [
      { id: "haiku", label: "Haiku 5.5" },
      { id: "sonnet", label: "Sonnet 5.5" },
      { id: "opus", label: "Opus" },
    ],
  },
});
source.set("browser", "not-detected");
source.db.close();

const fixtureName = join(sandbox, "postings.json");
await writeFile(
  fixtureName,
  JSON.stringify([
    posting({
      externalId: "older",
      url: "https://jobs.example.com/older",
      title: "Earlier Software Engineer",
    }),
    posting({
      externalId: "new",
      url: "https://jobs.example.com/new",
      title: "Newest Data Engineer",
      postedAt: "2026-11-20T08:00:00.000Z",
    }),
  ]),
);
const cvPath = join(sandbox, "sample-cv.pdf");
const pdf = await PDFDocument.create();
const pdfPage = pdf.addPage();
const font = await pdf.embedFont(StandardFonts.Helvetica);
[
  "Alex Example",
  "Software Engineer",
  "alex@example.test",
  "WORK EXPERIENCE",
  "Data Engineering Intern",
  "• Built a public dashboard in Python.",
  "Profile",
  "Builds data products with Python.",
  "Education",
  "Example University",
  "M.Sc. in Data Science, 2024.",
  "• Database Systems coursework.",
  "Graduated with distinction.",
].forEach((line, index) =>
  pdfPage.drawText(line, { x: 50, y: 760 - index * 20, size: 14, font }),
);
await writeFile(cvPath, await pdf.save());
const blankPath = join(sandbox, "image-only.pdf");
const blank = await PDFDocument.create();
blank.addPage();
await writeFile(blankPath, await blank.save());

const packageDirectory = process.env.FALCON_PACKAGE_DIR ?? "release";
const executablePath = packaged
  ? process.platform === "win32"
    ? resolve(packageDirectory, "win-unpacked", appInfo.productName + ".exe")
    : resolve(packageDirectory, "linux-unpacked", appInfo.name)
  : undefined;
const flags =
  process.platform === "linux" && process.getuid?.() === 0
    ? ["--no-sandbox"]
    : [];
const launch = () =>
  _electron.launch({
    executablePath,
    args: [...flags, ...(packaged ? [] : [resolve(".")])],
    env: {
      ...process.env,
      FALCON_TEST_ROOT: data,
      FALCON_TEST_FIXTURE: fixtureName,
    },
    timeout: 30_000,
  });

let desktop = await launch();
const start = async () => {
  const page = await desktop.firstWindow();
  await page.waitForLoadState("domcontentloaded");
  return page;
};
const screenshot = async (page, name) => {
  if (process.env.FALCON_TEST_SCREENSHOTS === "0") return;
  await page.waitForFunction(
    () => !document.documentElement.dataset.setupMotion,
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  return page.screenshot({ path: join(out, name + ".png"), fullPage: true });
};
const heading = (page, name) =>
  expect(
    page.getByRole("heading", { name, level: 1, exact: true }),
  ).toBeVisible({ timeout: 15_000 });
const button = (page, name) => page.getByRole("button", { name, exact: true });

try {
  let page = await start();
  page.on("pageerror", (error) => console.error("Renderer:", error.message));
  await heading(page, "Welcome to Falcon");
  await screenshot(page, "welcome");
  await button(page, "Get started").click();
  await heading(page, "Choose your AI");
  await desktop.close();
  desktop = await launch();
  page = await start();
  await heading(page, "Choose your AI");
  assert.deepEqual(
    await desktop.evaluate(({ app }) => ({
      name: app.getName(),
      version: app.getVersion(),
    })),
    { name: appInfo.productName, version: appInfo.version },
  );
  await expect
    .poll(() =>
      desktop.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().some((window) => window.isMaximized()),
      ),
    )
    .toBe(true);
  await screenshot(page, "onboarding");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to workspace" }),
  ).toBeFocused();
  const list = page.getByRole("listbox");
  const picker = page.getByRole("combobox", {
    name: "Sorting and tailoring model",
  });
  const applyPicker = page.getByRole("combobox", { name: "Applying model" });
  await expect(picker).toHaveText("GPT-6-Luna");
  await expect(applyPicker).toHaveText("GPT-6.2-Sol");
  await expect(picker).toHaveAccessibleDescription(
    "Reads postings and tailors documents.",
  );
  await expect(applyPicker).toHaveAccessibleDescription(
    "Matches form questions.",
  );
  await picker.press("ArrowDown");
  await expect(picker).toBeFocused();
  const selectedModel = list.getByRole("option", { selected: true });
  await expect(selectedModel).toHaveText("GPT-6-Luna");
  await expect(selectedModel).toHaveCSS("font-weight", "400");
  const fieldBounds = await picker.boundingBox();
  const menuBounds = await list.boundingBox();
  assert.ok(fieldBounds && menuBounds);
  assert.ok(Math.abs(fieldBounds.width - menuBounds.width) < 1);
  assert.ok(Math.abs(fieldBounds.x - menuBounds.x) < 1);
  await expect(list.getByRole("option", { name: /recommended/i })).toHaveCount(
    0,
  );
  if (process.env.FALCON_TEST_SCREENSHOTS !== "0") {
    await page.screenshot({
      path: join(out, "model-dropdown.png"),
      animations: "disabled",
    });
  }
  await picker.press("End");
  const lastModel = list.getByRole("option", { name: "Extra model 8" });
  await expect(lastModel).toBeInViewport();
  await expect(picker).toHaveAttribute(
    "aria-activedescendant",
    (await lastModel.getAttribute("id")) ?? "",
  );
  await picker.press("Escape");
  await expect(list).toBeHidden();
  await expect(picker).toHaveText("GPT-6-Luna");
  await page.getByRole("radio", { name: /Claude Code/ }).click();
  await expect(button(page, "Continue")).toBeDisabled();
  await expect(picker).toBeDisabled();
  await expect(
    page.getByText("claude auth login", { exact: true }),
  ).toBeVisible();
  await desktop.evaluate(({ shell }) => {
    shell.openExternal = async (url) => {
      globalThis.falconOpenedSetupUrl = url;
    };
  });
  const fixtures = new Store(filename);
  const providerFixtures = fixtures.get("providers", {});
  fixtures.set("providers", {
    ...providerFixtures,
    claude: { ...providerFixtures.claude, installed: false },
  });
  await button(page, "How to install").click();
  await expect
    .poll(() => desktop.evaluate(() => globalThis.falconOpenedSetupUrl))
    .toBe("https://code.claude.com/docs/en/quickstart");
  fixtures.set("providers", {
    ...providerFixtures,
    claude: { ...providerFixtures.claude, signIn: "subscription" },
  });
  fixtures.db.close();
  await expect(picker).toHaveText("Haiku 5.5");
  await expect(applyPicker).toHaveText("Sonnet 5.5");
  await applyPicker.click();
  await expect(list.getByRole("option")).toHaveText([
    "Haiku 5.5",
    "Sonnet 5.5",
    "Opus",
  ]);
  await list.getByRole("option", { name: "Opus" }).click();
  await expect(applyPicker).toHaveText("Opus");
  await page.getByRole("radio", { name: /Codex/ }).click();
  await page.getByRole("radio", { name: /Codex/ }).press("ArrowRight");
  await expect(applyPicker).toHaveText("Opus");
  await page.getByRole("radio", { name: /Claude Code/ }).press("ArrowLeft");
  await picker.press("o");
  await picker.press("Enter");
  await expect(picker).toHaveText("Other model");
  await expect(applyPicker).toHaveText("GPT-6.2-Sol");
  await expect(picker).toBeFocused();
  await expect(page.getByText("Sessions at once", { exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByText("Request capacity", { exact: true })).toHaveCount(
    0,
  );
  await button(page, "Continue").click();
  await heading(page, "Connect the browser");
  await expect(page.getByText("BrowserOS Neo was not detected")).toBeVisible();
  await button(page, "Get BrowserOS").click();
  await expect
    .poll(() => desktop.evaluate(() => globalThis.falconOpenedSetupUrl))
    .toBe("https://browseros.com/download/");
  await screenshot(page, "browser-setup");
  await button(page, "Check again").click();
  await expect(button(page, "Check again")).toBeEnabled({ timeout: 12_000 });
  await button(page, "Back").click();
  await heading(page, "Choose your AI");
  await expect(picker).toHaveText("Other model");
  await button(page, "Continue").click();
  await heading(page, "Connect the browser");
  await desktop.close();
  desktop = await launch();
  page = await start();
  await heading(page, "Connect the browser");
  await button(page, "Skip").click();
  await heading(page, "Bring your CV");
  assert.deepEqual(
    await page.evaluate(async () => {
      const { models, applyingModels, concurrency, contextChars } = (
        await window.falcon.snapshot()
      ).settings;
      return [models.codex, applyingModels.codex, concurrency, contextChars];
    }),
    ["other-model", "gpt-6.2-sol", 3, 170000],
  );
  await desktop.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, blankPath);
  await expect(button(page, "Continue")).toBeDisabled();
  const cvStatus = page.locator(".sp-cv-status");
  await expect(cvStatus).toHaveText("Upload your CV as a PDF to continue.");
  await assert.rejects(
    page.evaluate(() =>
      window.falcon.run({ type: "settings", patch: { step: 3 } }),
    ),
    /Upload your CV as a PDF/,
  );
  await page.getByRole("button", { name: /Upload your CV/ }).click();
  await expect(page.getByText("image-only.pdf", { exact: true })).toBeVisible();
  await expect(cvStatus).toHaveText(
    "Wait until Falcon finishes analyzing your CV.",
  );
  await expect(page.getByRole("alert")).toContainText("Upload a readable CV.");
  await expect(button(page, "Continue")).toBeDisabled();
  await expect(button(page, "Try again")).toBeVisible();
  await expect(page.getByLabel("First name", { exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.id = "fixture-drop";
    document.body.append(input);
  });
  await page.locator("#fixture-drop").setInputFiles(cvPath);
  await page.evaluate(() => {
    const input = document.querySelector("#fixture-drop");
    const files = new DataTransfer();
    files.items.add(input.files[0]);
    document.querySelector(".sp-cv-file").dispatchEvent(
      new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer: files,
      }),
    );
    input.remove();
  });
  await expect(page.locator(".sp-cv-file")).toContainText("sample-cv.pdf");
  const review = page.locator(".sp-document-editor");
  await expect(
    review.getByRole("heading", { name: "Review your CV" }),
  ).toBeVisible();
  await expect(page.locator(".sp-master")).toHaveCount(0);
  await expect(button(page, "Close review")).toHaveCount(0);
  await expect(review.getByRole("button")).toHaveText(["Save"]);
  await expect(page.getByLabel("First name", { exact: true })).toHaveValue(
    "Alex",
  );
  await expect(page.getByLabel("Last name", { exact: true })).toHaveValue(
    "Example",
  );
  await expect(page.getByLabel("Professional title")).toHaveValue(
    "Software Engineer",
  );
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
    "alex@example.test",
  );
  const [experience, profile, education] = await review
    .locator(".cv-section")
    .all();
  await expect(experience.getByLabel("Heading", { exact: true })).toHaveValue(
    "WORK EXPERIENCE",
  );
  await expect(experience.getByLabel("Heading", { exact: true })).toHaveCSS(
    "text-transform",
    "none",
  );
  await expect(experience.getByText("Bullets", { exact: true })).toBeVisible();
  await expect(experience.locator("li textarea")).toHaveValue(
    "Built a public dashboard in Python.",
  );
  await expect(profile.getByRole("list")).toHaveCount(0);
  await expect(profile.getByText("Bullets", { exact: true })).toHaveCount(0);
  await expect(profile.getByLabel("Paragraph 1")).toHaveValue(
    "Builds data products with Python.",
  );
  await expect(education.locator(".cv-body-group textarea")).toHaveCount(3);
  await expect(education.getByLabel("Paragraph 1")).toHaveValue(
    "M.Sc. in Data Science, 2024.",
  );
  await expect(education.locator("li textarea")).toHaveValue(
    "Database Systems coursework.",
  );
  await expect(education.getByText("Bullets", { exact: true })).toHaveCount(1);
  await expect(review.getByLabel("Phone", { exact: true })).toHaveCount(0);
  await expect(education.getByLabel("Paragraph 3")).toHaveValue(
    "Graduated with distinction.",
  );
  await screenshot(page, "cv-review");
  await education.getByLabel("Paragraph 3").fill("Graduated with honors.");
  await review.locator(".cv-review-actions").scrollIntoViewIfNeeded();
  await screenshot(page, "cv-review-footer");
  await experience.getByLabel("Title", { exact: true }).fill("Data Engineer");
  await experience.getByLabel("Title", { exact: true }).clear();
  await experience.getByLabel("Title", { exact: true }).fill("Data Engineer");
  await experience.getByLabel("Lock wording").check();
  await expect(cvStatus).toHaveText(
    "Review and save your CV details to continue.",
  );
  await button(page, "Save").click();
  await expect(
    review.getByRole("heading", { name: "Review the German translation" }),
  ).toBeVisible();
  await expect(review.getByLabel("Professional title")).toHaveValue(
    "Softwareentwickler",
  );
  await expect(review.getByLabel("Paragraph 1").first()).toHaveValue(
    "Entwickelt Datenprodukte mit Python.",
  );
  await review.getByLabel("Professional title").fill("Softwareentwicklung");
  await button(page, "Save").click();
  await expect(
    page.getByRole("heading", { name: "CV versions" }),
  ).toBeVisible();
  const versions = page.getByRole("region", { name: "CV versions" });
  await expect(button(versions, "Review English CV")).toBeVisible();
  await expect(button(versions, "Review German CV")).toBeVisible();
  await expect(versions.getByText("Saved", { exact: true })).toHaveCount(2);
  const originals = await page.evaluate(async () => {
    const { settings, documents } = await window.falcon.snapshot();
    return {
      profile: settings.profile,
      cv: documents.find((item) => item.filename === "sample-cv.pdf"),
    };
  });
  assert.equal(
    originals.profile.masters.en.sections[0].entries[0].title,
    "Data Engineer",
  );
  assert.equal(originals.profile.masters.en.firstName, "Alex");
  assert.equal(originals.profile.masters.en.lastName, "Example");
  assert.deepEqual(
    originals.profile.masters.en.sections[2].entries[0].paragraphIndexes,
    [0, 2],
  );
  assert.equal(
    originals.profile.masters.en.sections[2].entries[0].bullets[2],
    "Graduated with honors.",
  );
  assert.equal(
    originals.profile.masters.de.sections[0].heading,
    "Berufserfahrung",
  );
  assert.equal(originals.profile.masters.de.headline, "Softwareentwicklung");
  assert.equal(
    originals.profile.masters.en.layout.textRuns[0].text,
    "Alex Example",
  );
  assert.deepEqual(
    await readFile(
      join(
        data,
        "workspace",
        "originals",
        originals.cv.id,
        originals.cv.filename,
      ),
    ),
    await readFile(cvPath),
  );
  const additional = page.getByRole("region", { name: "Additional documents" });
  await desktop.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, cvPath);
  await expect(additional.getByText("No file selected")).toBeVisible();
  await button(additional, "Upload PDF").click();
  await expect(button(additional, "Open sample-cv.pdf")).toBeVisible();
  await expect(button(additional, "Choose another file")).toBeVisible();
  const pending = await page.evaluate(() => window.falcon.snapshot());
  assert.equal(pending.documents.filter(({ kind }) => kind !== "cv").length, 0);
  assert.equal(pending.stagedAttachments[0].filename, "sample-cv.pdf");
  await desktop.close();
  desktop = await launch();
  page = await start();
  await heading(page, "Bring your CV");
  const restoredDocuments = page.getByRole("region", {
    name: "Additional documents",
  });
  await expect(button(restoredDocuments, "Open sample-cv.pdf")).toBeVisible();
  await screenshot(page, "documents-setup");
  await button(page, "Continue").click();
  await heading(page, "How Falcon tailors");
  const uploaded = await page.evaluate(() => window.falcon.snapshot());
  assert.equal(uploaded.documents[0].kind, "recommendation");
  assert.equal(uploaded.stagedAttachments.length, 0);
  await expect(page.locator(".sidebar")).toHaveCount(0);
  await button(page, "Continue").click();
  await heading(page, "Talk to Falcon about your rules");
  const setupSessions = () =>
    page.evaluate(async () => (await window.falcon.snapshot()).sessions);
  const tailoringPreparations = async () =>
    (await setupSessions()).filter(
      ({ task }) => task === "Prepare setup tailoring",
    );
  assert.equal((await tailoringPreparations()).length, 1);
  await button(page, "Back").click();
  await heading(page, "How Falcon tailors");
  await button(page, "Continue").click();
  await heading(page, "Talk to Falcon about your rules");
  assert.equal((await tailoringPreparations()).length, 1);
  await button(page, "Back").click();
  await heading(page, "How Falcon tailors");
  await button(page, "More pages").click();
  await button(page, "Continue").click();
  await heading(page, "Talk to Falcon about your rules");
  assert.equal((await tailoringPreparations()).length, 2);
  await page
    .getByLabel("Message", { exact: true })
    .fill("Show B2 German when the posting asks for German.");
  await button(page, "Send").click();
  const rule = page.getByRole("textbox", { name: /^Rule: Show B2 German/ });
  await expect(rule).toBeVisible();
  await page
    .getByLabel("Message", { exact: true })
    .fill("Can you check that wording?");
  await button(page, "Send").click();
  await expect(
    page.getByText("I’ve suggested a rule for you to review.", { exact: true }),
  ).toHaveCount(2);
  const sessions = await setupSessions();
  const documents = sessions.filter(
    ({ task }) => task === "Extract CV" || task === "Translate CV details",
  );
  const tailoring = await tailoringPreparations();
  const rules = sessions.filter(({ task }) => task === "Profile conversation");
  for (const step of [documents, tailoring, rules]) {
    assert.equal(step.length, 2);
    assert.ok(step[0].sessionId);
    assert.equal(step[0].sessionId, step[1].sessionId);
  }
  assert.equal(
    new Set([documents[0].sessionId, tailoring[0].sessionId, rules[0].sessionId])
      .size,
    3,
  );
  await rule.fill(
    "Show my confirmed B2 German when the posting asks for German.",
  );
  await button(page, "Approve").click();
  await expect(button(page, "Approved")).toBeVisible();
  await screenshot(page, "setup-rules-chat");
  await button(page, "Continue").click();
  await heading(page, "Save common answers");
  await screenshot(page, "setup-answers");
  await page.getByLabel("Enrollment", { exact: true }).fill("Enrolled");
  await button(page, "Set weekly hours").click();
  await button(page, "Continue").click();
  await heading(page, "What are you looking for?");
  await screenshot(page, "setup-search");
  await page
    .getByLabel("Add an occupation", { exact: true })
    .fill("Softwareentwickler");
  await page.getByLabel("Add an occupation", { exact: true }).press("Enter");
  await button(page, "Continue").click();
  await heading(page, "Where should Falcon look?");
  await screenshot(page, "setup-sources");
  await page
    .getByRole("switch", { name: "Bundesagentur für Arbeit", exact: true })
    .click();
  await button(page, "Continue").click();
  await heading(page, "Follow the replies");
  await screenshot(page, "setup-inbox");
  await button(page, "Finish setup").click();
  await heading(page, "Setup complete");
  assert.equal(
    (await page.evaluate(() => window.falcon.snapshot())).settings.step,
    8,
  );
  await button(page, "Go to dashboard").click();
  await heading(page, "Overview");
  const configured = (await page.evaluate(() => window.falcon.snapshot()))
    .settings;
  assert.equal(configured.answers.weeklyHours, 20);
  assert.deepEqual(configured.preferences.occupations, ["Softwareentwickler"]);
  assert.ok(
    configured.profile.rules.some(
      ({ text, approved }) =>
        approved &&
        text ===
          "Show my confirmed B2 German when the posting asks for German.",
    ),
  );
  if (setupOnly) {
    await desktop.close();
    desktop = await launch();
    page = await start();
    await heading(page, "Overview");
    console.log(
      "Centered setup passed through CV review, tailoring, rules, and restart.",
    );
  } else {
    await screenshot(page, "first-search");
    await button(page, "Run first search").click();
    await expect(
      page.getByText("Newest Data Engineer", { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await screenshot(page, "overview");
    await button(page, "Pause sorting").click();
    await expect(button(page, "Resume sorting")).toBeVisible();
    await button(page, "Jobs").click();
    await heading(page, "Jobs");
    await expect(page.locator(".job-rows > li").first()).toContainText(
      "Newest Data Engineer",
    );
    await page.getByRole("button", { name: /^Newest Data Engineer/ }).click();
    const draft = sampleProfile().masters.en;
    const previous = await page.evaluate(() => window.falcon.snapshot());
    await page.evaluate(
      (profile) => window.falcon.run({ type: "settings", patch: { profile } }),
      {
        ...previous.settings.profile,
        masters: { en: draft },
        approved: { en: true },
      },
    );
    await button(page, "Tailor").click();
    await expect(button(page, "Preview CV")).toBeVisible({ timeout: 20_000 });
    await button(page, "Preview CV").click();
    await expect(page.locator("canvas")).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByRole("region", { name: "CV preview", exact: true }),
    ).toBeFocused();
    await expect(button(page, "Open original draft PDF")).toBeVisible();
    await screenshot(page, "job-preview");
    await desktop.evaluate(({ shell }) => {
      shell.openPath = async (path) => {
        globalThis.falconOpenedTestPath = path;
        return "";
      };
    });
    await button(page, "Open original draft PDF").click();
    const openedPdf = await desktop.evaluate(
      () => globalThis.falconOpenedTestPath,
    );
    assert.match(
      openedPdf,
      /example-systems-newest-data-engineer.*draft-\d+.*cv\.pdf$/,
    );
    assert.equal(
      (await readFile(openedPdf)).subarray(0, 5).toString(),
      "%PDF-",
    );
    await button(page, "Close preview").click();
    await expect(button(page, "Preview CV")).toBeFocused();
    await button(page, "Apply").click();
    await expect(page.getByText(/Entry point ready/).first()).toBeVisible({
      timeout: 20_000,
    });
    await button(page, "Open application folder").click();
    const opened = await desktop.evaluate(
      () => globalThis.falconOpenedTestPath,
    );
    assert.match(opened, /example-systems-newest-data-engineer/);
    assert.match(await readFile(join(opened, "posting.txt"), "utf8"), /Python/);

    await desktop.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((window) => window.isVisible())
        .close(),
    );
    await expect
      .poll(() =>
        desktop.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows().some(
            (window) => !window.isDestroyed() && !window.isVisible(),
          ),
        ),
      )
      .toBe(true);
    await desktop.evaluate(({ app }) => app.emit("second-instance"));
    await expect
      .poll(() =>
        desktop.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows().some((window) => window.isVisible()),
        ),
      )
      .toBe(true);
    await desktop.close();
    desktop = await launch();
    page = await start();
    await heading(page, "Overview");
    await expect(button(page, "Resume sorting")).toBeVisible();
    const state = await page.evaluate(() => window.falcon.snapshot());
    assert.equal(state.documents.length, 3);
    assert.equal(state.applications[0].state, "entry-point");
    assert.equal(state.applications[0].preparedAnswers.schedule, "20");
    assert.equal(state.drafts.length, 1);
    assert.ok(state.sessions.some((session) => session.usage.input === 120));
    assert.ok(
      state.sessions.some(
        (session) =>
          session.task === "Sort posting" && session.model === "other-model",
      ),
    );
    assert.ok(
      state.sessions.some(
        (session) =>
          session.task === "Tailor documents" &&
          session.model === "other-model",
      ),
    );
    assert.ok(
      state.sessions.some(
        (session) =>
          session.task === "Match application answers" &&
          session.model === "gpt-6.2-sol",
      ),
    );
    await page.getByRole("button", { name: /^Drafts ready/ }).click();
    const jobFilter = page.getByRole("combobox", { name: "Filter jobs" });
    await expect(jobFilter).toHaveText("Ready drafts");
    await expect(page.locator(".job-rows > li")).toHaveCount(1);
    await screenshot(page, "ready-drafts");
    await jobFilter.click();
    await expect(page.getByRole("option", { selected: true })).toHaveText(
      "Ready drafts",
    );
    await page.getByRole("option", { name: "All jobs" }).click();
    await expect(page.locator(".job-rows > li")).toHaveCount(2);
    await writeFile(
      join(out, "result.json"),
      JSON.stringify(
        {
          platform: process.platform,
          packaged,
          onboarding: true,
          keyboard: true,
          persistAfterRestart: true,
          newestPostingFirst: true,
          folderOpened: opened,
          trayHideRestore: true,
          pdfPreview: true,
          independentQueues: true,
          submissions: 0,
          emailsSent: 0,
          accountsCreated: 0,
          paidCalls: 0,
        },
        null,
        2,
      ),
    );
    console.log(
      "Desktop smoke passed",
      process.platform,
      packaged ? "packaged" : "development",
    );
  }
} finally {
  await desktop.close();
}
