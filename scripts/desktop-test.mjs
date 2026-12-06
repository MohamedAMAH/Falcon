import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { _electron, expect } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { appInfo } from "../dist/desktop/main/app-info.js";
import { Store } from "../dist/desktop/main/store.js";
import { SETUP_STEP } from "../dist/desktop/shared/types.js";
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
      postedAt: new Date(Date.now() - 3_600_000).toISOString(),
    }),
    posting({
      externalId: "new",
      url: "https://jobs.example.com/new",
      title: "Newest Data Engineer",
      postedAt: new Date().toISOString(),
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
async function chooseApproach(page, mode, letter) {
  await heading(page, "How should Falcon apply?");
  await expect(page.locator(".sp-count")).toContainText("Step 1 of 8");
  await page.getByRole("radio", { name: mode }).click();
  await page.getByRole("radio", { name: letter }).click();
  await button(page, "Continue").click();
  await heading(page, "Choose your AI");
  await expect(page.locator(".sp-count")).toContainText("Step 2 of 8");
}

async function changeApproachFromDocuments(page, mode, letter) {
  await button(page, "Back").click();
  await heading(page, "Choose your AI");
  await button(page, "Back").click();
  await chooseApproach(page, mode, letter);
  await button(page, "Continue").click();
  await heading(page, "Bring your CV");
}

const today = (page) =>
  expect(
    page.getByRole("heading", {
      name: /^Good (morning|afternoon|evening)$/,
      level: 1,
    }),
  ).toBeVisible({ timeout: 15_000 });

try {
  let page = await start();
  page.on("pageerror", (error) => console.error("Renderer:", error.message));
  await heading(page, "Welcome to Falcon");
  await screenshot(page, "welcome");
  await button(page, "Get started").click();
  await expect(button(page, "Continue")).toBeDisabled();
  await chooseApproach(
    page,
    /Tailor it for each job/,
    /Write one for each job/,
  );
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
    name: "Sorting model",
  });
  const applyPicker = page.getByRole("combobox", { name: "Applying model" });
  await expect(picker).toHaveText("GPT-6-Luna");
  await expect(applyPicker).toHaveText("GPT-6.2-Sol");
  await expect(picker).toHaveAccessibleDescription(
    "Checks how well each posting fits.",
  );
  await expect(applyPicker).toHaveAccessibleDescription(
    "Matches form questions to saved answers.",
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
  const tailorPicker = page.getByRole("combobox", { name: "Tailoring model" });
  await expect(tailorPicker).toHaveText("GPT-6-Luna");
  await expect(
    page.getByRole("combobox", { name: "CV review model" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Inbox matching model" }),
  ).toHaveText("GPT-6-Luna");
  await tailorPicker.click();
  await list.getByRole("option", { name: "Extra model 1" }).click();
  await expect(page.getByText("Sessions at once", { exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByText("Request capacity", { exact: true })).toHaveCount(
    0,
  );
  await button(page, "Continue").click();
  await heading(page, "Bring your CV");
  await button(page, "Back").click();
  await heading(page, "Choose your AI");
  await expect(picker).toHaveText("Other model");
  await expect(tailorPicker).toHaveText("Extra model 1");
  await button(page, "Continue").click();
  await heading(page, "Bring your CV");
  await desktop.close();
  desktop = await launch();
  page = await start();
  await heading(page, "Bring your CV");
  assert.deepEqual(
    await page.evaluate(async () => {
      const {
        models,
        tailoringModels,
        applyingModels,
        inboxModels,
        concurrency,
        contextChars,
      } = (await window.falcon.snapshot()).settings;
      return [
        models.codex,
        tailoringModels.codex,
        applyingModels.codex,
        inboxModels.codex,
        concurrency,
        contextChars,
      ];
    }),
    ["other-model", "extra-1", "gpt-6.2-sol", "gpt-6-luna", 3, 170000],
  );
  await changeApproachFromDocuments(
    page,
    /Send my CV as it is/,
    /No cover letter/,
  );
  await desktop.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, blankPath);
  await expect(button(page, "Continue")).toBeDisabled();
  const cvStatus = page.locator(".sp-cv-status");
  await expect(cvStatus).toHaveCount(0);
  await assert.rejects(
    page.evaluate(
      (step) => window.falcon.run({ type: "settings", patch: { step } }),
      SETUP_STEP.answers,
    ),
    /Upload your PDF CV/,
  );
  await page.getByRole("button", { name: /Upload your CV/ }).click();
  await expect(page.getByText("image-only.pdf", { exact: true })).toBeVisible();
  await expect(cvStatus).toHaveText(
    "Analyze the selected CV before continuing.",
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
  const previews = page.getByRole("region", { name: "CV previews" });
  await expect(button(page, "Continue")).toBeEnabled();
  await expect(previews).toHaveCount(0);

  await button(page, "Continue").click();
  await heading(page, "Set up your applications");
  const originalProfile = (await page.evaluate(() => window.falcon.snapshot()))
    .settings.profile;
  assert.equal(originalProfile.cvMode, "original-pdf");
  assert.equal(originalProfile.coverLetter, false);
  await expect(page.getByRole("combobox", { name: "CV language" })).toHaveCount(
    0,
  );
  await button(page, "Back").click();
  await heading(page, "Bring your CV");
  await changeApproachFromDocuments(
    page,
    /Tailor it for each job/,
    /Write one for each job/,
  );
  await expect(cvStatus).toHaveText("Upload your LaTeX CV to continue.");
  await expect(button(page, "Continue")).toBeDisabled();

  const invalidTex = join(sandbox, "invalid-cv.tex");
  await writeFile(invalidTex, "This is not a LaTeX document.");
  await desktop.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, invalidTex);
  await page
    .getByRole("button", { name: /Upload your CV as a .tex file/ })
    .click();
  await expect(page.getByRole("alert")).toContainText("self-contained .tex");
  await expect(button(page, "Continue")).toBeDisabled();

  const texFile = join(sandbox, "custom-cv.tex");
  await writeFile(
    texFile,
    String.raw`\documentclass{article}
\begin{document}
\parindent=0pt
Alex Example\par
Software Engineer\par
alex@example.test\par
WORK EXPERIENCE\par
Data Engineering Intern\par
\textbullet{} Built a public dashboard in Python.\par
Profile\par
Builds data products with Python.\par
Education\par
Example University\par
M.Sc. in Data Science, 2024.\par
\textbullet{} Database Systems coursework.\par
Graduated with distinction.\par
\end{document}
`,
  );
  await desktop.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, texFile);
  await page
    .getByRole("button", { name: /Upload your CV as a .tex file/ })
    .click();
  await expect(page.getByText("custom-cv.tex")).toBeVisible({
    timeout: 180_000,
  });
  await expect(previews.locator("canvas")).toHaveCount(2, { timeout: 15_000 });
  await expect(button(previews, "Approve CVs")).toBeEnabled();
  await expect(button(page, "Continue")).toBeDisabled();
  await button(previews, "Approve CVs").click();
  await expect(previews.getByText("CVs approved")).toBeVisible();
  await screenshot(page, "cv-pdf-previews");
  const originals = await page.evaluate(async () => {
    const { settings, documents } = await window.falcon.snapshot();
    return {
      profile: settings.profile,
      cv: documents.find((item) => item.filename === "sample-cv.pdf"),
    };
  });
  assert.equal(
    originals.profile.masters.en.sections[0].entries[0].title,
    "Data Engineering Intern",
  );
  assert.equal(originals.profile.masters.en.firstName, "Alex");
  assert.equal(originals.profile.masters.en.lastName, "Example");
  assert.deepEqual(
    originals.profile.masters.en.sections[2].entries[0].paragraphIndexes,
    [0, 2],
  );
  assert.equal(
    originals.profile.masters.en.sections[2].entries[0].bullets[2],
    "Graduated with distinction.",
  );
  assert.equal(
    originals.profile.masters.de.sections[0].heading,
    "Berufserfahrung",
  );
  assert.equal(originals.profile.masters.de.headline, "Softwareentwickler");
  assert.deepEqual(originals.profile.cvLayout.pages, { en: 1, de: 1 });
  assert.equal(originals.profile.cvLayout.uploadedSource, "custom-cv.tex");
  assert.deepEqual(originals.profile.approved, { en: true, de: true });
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
  await button(additional, "Upload").click();
  await expect(button(additional, "Open sample-cv.pdf")).toBeVisible();
  await expect(button(additional, "Remove")).toBeVisible();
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
  await expect(page.getByText("CVs approved")).toBeVisible();
  await expect(page.getByText("custom-cv.tex")).toBeVisible();
  await expect(page.locator(".sp-cv-pdf-pages canvas")).toHaveCount(2);
  await screenshot(page, "documents-setup");
  await button(page, "Continue").click();
  await heading(page, "Set up your applications");
  const uploaded = await page.evaluate(() => window.falcon.snapshot());
  assert.equal(uploaded.documents[0].kind, "recommendation");
  assert.equal(uploaded.settings.profile.cvMode, "latex");
  assert.equal(uploaded.settings.profile.coverLetter, true);
  assert.equal(uploaded.stagedAttachments.length, 0);
  await expect(page.locator(".db-side")).toHaveCount(0);
  const documents = uploaded.sessions.filter(
    ({ task }) => task === "Extract CV" || task === "Translate CV details",
  );
  assert.equal(documents.length, 3);
  assert.ok(documents[0].sessionId);
  assert.equal(documents[0].sessionId, documents[1].sessionId);
  assert.ok(documents.every(({ model }) => model === "gpt-6.2-sol"));
  assert.equal(uploaded.sessions.length, 4);
  assert.ok(
    uploaded.sessions.some(({ task }) => task === "Translate CV LaTeX"),
  );
  const cvLanguage = page.getByRole("combobox", { name: "CV language" });
  await expect(cvLanguage).toHaveText("Match the posting");
  await screenshot(page, "setup-answers");
  await cvLanguage.click();
  await page.getByRole("option", { name: "English", exact: true }).click();
  await expect(page.getByLabel("Enrollment", { exact: true })).toHaveCount(0);
  await expect(
    page.getByLabel("Work authorization", { exact: true }),
  ).toHaveCount(0);
  await page.getByRole("radio", { name: "Start later" }).click();
  for (let week = 4; week > 1; week--) await button(page, "Less weeks").click();
  await expect(
    page.getByRole("group", { name: "Weeks", exact: true }).locator("output"),
  ).toHaveText("1 week");
  await expect(
    page.getByText("Available in 1 week", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Weekly hours", { exact: true })).toHaveCount(0);
  const hourly = page.getByRole("region", {
    name: "Working student / part-time roles",
  });
  const yearly = page.getByRole("region", { name: "Full-time roles" });
  await expect(hourly.locator("output")).toHaveText("14 € per hour");
  await expect(yearly.locator("output")).toHaveText("46,000 €");
  await button(hourly, "More hourly rate").click();
  await button(yearly, "Less yearly salary").click();
  await button(page, "Continue").click();
  await heading(page, "What are you looking for?");
  await screenshot(page, "setup-search");
  await button(page, "Choose fields").click();
  const fields = page.getByRole("combobox", {
    name: "Search fields",
  });
  await fields.fill("Softwareentwickler");
  await fields.press("Enter");
  await fields.press("Escape");
  await desktop.close();
  desktop = await launch();
  page = await start();
  await heading(page, "What are you looking for?");
  assert.deepEqual(
    (await page.evaluate(() => window.falcon.snapshot())).setupDrafts.search
      .preferences.occupations,
    ["software-engineering"],
  );
  await button(page, "Continue").click();
  await heading(page, "Where should Falcon look?");
  await screenshot(page, "setup-sources");
  await page
    .getByRole("switch", { name: "Bundesagentur für Arbeit", exact: true })
    .click();
  await button(page, "Continue").click();
  await heading(page, "Connect the browser");
  await expect(page.locator(".sp-count")).toContainText("Step 7 of 8");
  await desktop.evaluate(({ shell }) => {
    shell.openExternal = async (url) => {
      globalThis.falconOpenedSetupUrl = url;
    };
  });
  await expect(page.getByText("BrowserOS Neo was not detected")).toBeVisible();
  await button(page, "Get BrowserOS").click();
  await expect
    .poll(() => desktop.evaluate(() => globalThis.falconOpenedSetupUrl))
    .toBe("https://browseros.com/download/");
  await screenshot(page, "browser-setup");
  await button(page, "Check again").click();
  await expect(button(page, "Check again")).toBeEnabled({ timeout: 12_000 });
  await button(page, "Skip").click();
  await heading(page, "Follow the replies");
  await screenshot(page, "setup-inbox");
  await button(page, "Finish setup").click();
  await heading(page, "Setup complete");
  assert.equal(
    (await page.evaluate(() => window.falcon.snapshot())).settings.step,
    SETUP_STEP.inbox,
  );
  await button(page, "Go to dashboard").click();
  await today(page);
  const configured = (await page.evaluate(() => window.falcon.snapshot()))
    .settings;
  assert.equal(configured.answers.hourlySalary, 15);
  assert.equal(configured.answers.annualSalary, 45000);
  assert.equal(configured.answers.relativeWeeks, 1);
  assert.deepEqual(configured.preferences.occupations, [
    "software-engineering",
  ]);
  assert.equal(configured.profile.preferredLanguage, "en");
  if (setupOnly) {
    await desktop.close();
    desktop = await launch();
    page = await start();
    await today(page);
    console.log(
      "Eight-step setup passed through CV review, application settings, and restart.",
    );
  } else {
    await screenshot(page, "first-search");
    await expect(button(page.locator(".db-side"), "Search now")).toHaveCount(0);
    await button(page.getByRole("main"), "Search now").click();
    await expect(
      page.getByText("Newest Data Engineer", { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(button(page.locator(".db-side"), "Search now")).toBeVisible();
    await screenshot(page, "overview");
    await button(page, "Pause all").click();
    await expect(button(page, "Resume all")).toBeVisible();
    await page
      .getByRole("navigation", { name: "Workspace" })
      .getByRole("button", { name: /^Jobs/ })
      .click();
    await heading(page, "Jobs");
    await expect(page.locator(".db-item").first()).toContainText(
      "Newest Data Engineer",
    );
    await page.getByRole("option", { name: /Newest Data Engineer/ }).click();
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
    await button(page, "Resume all").click();
    await button(page, "Tailor CV and letter").click();
    await expect(page.getByRole("button", { name: /^CV English/ })).toBeVisible(
      { timeout: 20_000 },
    );
    await page.getByRole("button", { name: /^CV English/ }).click();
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
    await expect(
      page.getByRole("button", { name: /^CV English/ }),
    ).toBeFocused();
    await button(page, "Approve drafts").click();
    await button(page, "Apply and submit").click();
    await expect(page.getByText(/Application ready/).first()).toBeVisible({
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
    await button(page, "Pause all").click();
    await desktop.close();
    desktop = await launch();
    page = await start();
    await today(page);
    await expect(button(page, "Resume all")).toBeVisible();
    const state = await page.evaluate(() => window.falcon.snapshot());
    assert.equal(state.documents.length, 3);
    assert.equal(state.applications[0].state, "entry-point");
    assert.equal(state.applications[0].preparedAnswers.pay, "55000");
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
          session.task === "Tailor documents" && session.model === "extra-1",
      ),
    );
    assert.ok(
      state.sessions.some(
        (session) =>
          session.task === "Match application answers" &&
          session.model === "gpt-6.2-sol",
      ),
    );
    assert.ok(state.drafts[0].approvedAt);
    await button(page, "Mark all seen").click();
    await expect(button(page, "Mark all seen")).toBeDisabled();
    await button(page, "Change goal").click();
    await page.getByLabel("Weekly goal").fill("12");
    await button(page, "Save goal").click();
    await expect(page.getByText(/of 12 applications sent/)).toBeVisible();

    await button(page, "Applications").click();
    await heading(page, "Applications");
    await expect(page.locator(".db-column.is-applying")).toContainText(
      "Newest Data Engineer",
    );
    await screenshot(page, "applications");

    await button(page, "Sources").click();
    await heading(page, "Sources");
    const activeSource = state.settings.sources.find((item) => item.enabled);
    const sourceSwitch = page.getByRole("switch", {
      name: `Search ${activeSource.label}`,
      exact: true,
    });
    await expect(sourceSwitch).toBeChecked();
    await sourceSwitch.click();
    await expect(sourceSwitch).not.toBeChecked();
    assert.equal(
      (
        await page.evaluate(() => window.falcon.snapshot())
      ).settings.sources.find((item) => item.id === activeSource.id).enabled,
      false,
    );
    await screenshot(page, "sources");

    await expect(button(page, "Settings")).toHaveCount(0);
    await button(page, "Profile").click();
    await heading(page, "Profile");
    await expect(
      page
        .getByRole("group", { name: "CV language", exact: true })
        .getByRole("button", { name: "English", pressed: true }),
    ).toBeVisible();
    await button(page, "Workflow").click();
    await heading(page, "Workflow");
    await expect(page.getByText("Start date", { exact: true })).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Background work" })
        .getByRole("switch", { checked: false }),
    ).toHaveCount(3);
    await screenshot(page, "workflow");

    await desktop.close();
    desktop = await launch();
    page = await start();
    await today(page);
    await expect(button(page, "Mark all seen")).toBeDisabled();
    await expect(page.getByText(/of 12 applications sent/)).toBeVisible();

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
