import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { _electron, expect } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { appInfo } from "../dist/desktop/main/app-info.js";
import { Store } from "../dist/desktop/main/store.js";
import { posting, sampleProfile } from "../tests/samples.mjs";

const packaged = process.argv.includes("--packaged");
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
pdfPage.drawText("Alex Example", {
  x: 50,
  y: 760,
  size: 14,
  font: await pdf.embedFont(StandardFonts.Helvetica),
});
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
  await button(page, "More sessions").click();
  await button(page, "More capacity").click();
  await expect(
    page
      .getByRole("group", { name: "Sessions", exact: true })
      .locator("output"),
  ).toHaveText("3 sessions");
  await expect(
    page
      .getByRole("group", { name: "Capacity", exact: true })
      .locator("output"),
  ).toHaveText("170,000 characters");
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
  const cvStatus = page.locator(".sp-foot").getByRole("status");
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
  await expect(page.getByRole("alert")).toContainText(
    "Upload a PDF with selectable text.",
  );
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
  await expect(page.getByLabel("First name", { exact: true })).toHaveValue(
    "Alex",
  );
  await expect(page.getByLabel("Last name", { exact: true })).toHaveValue(
    "Example",
  );
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
    "alex@example.test",
  );
  await expect(page.getByLabel("Heading", { exact: true })).toHaveValue(
    "Experience",
  );
  await page.getByLabel("Title", { exact: true }).fill("Data Engineer");
  await page.getByLabel("Lock wording").check();
  await expect(cvStatus).toHaveText(
    "Review and confirm your CV details to continue.",
  );
  await button(page, "Confirm English CV details").click();
  await expect(
    page.locator(".sp-master").getByText("Confirmed for applications."),
  ).toBeVisible();
  await button(page, "Translate to German").click();
  await expect(button(page, "Confirm German CV details")).toBeVisible();
  await button(page, "Confirm German CV details").click();
  await expect(
    page
      .locator(".sp-documents .sp-row")
      .getByText("Confirmed for applications."),
  ).toBeVisible();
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
  assert.equal(
    originals.profile.masters.de.sections[0].heading,
    "Berufserfahrung",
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
  await button(page, "Upload PDF").click();
  await expect(
    page
      .locator(".sp-attachments")
      .getByText("Recommendation letter or reference"),
  ).toBeVisible();
  await button(page, "Close review").click();
  await screenshot(page, "documents-setup");
  await button(page, "Continue").click();
  await heading(page, "Tailoring library");
  await page.getByRole("spinbutton", { name: "CV page limit" }).fill("2");
  await button(page, "Continue").click();
  await heading(page, "Profile conversation");
  await page.getByLabel("Factual corrections").fill("Fixture correction");
  await button(page, "Continue").click();
  await heading(page, "Application answers");
  await page.getByLabel("Enrollment").fill("Enrolled");
  await page.getByLabel("Weekly hours", { exact: true }).fill("20");
  await button(page, "Continue").click();
  await heading(page, "Search preferences");
  const saved = await page.evaluate(
    async () => (await window.falcon.snapshot()).settings,
  );
  assert.equal(saved.profile.pageLimit, 2);
  assert.deepEqual(saved.profile.corrections, ["Fixture correction"]);
  assert.equal(saved.answers.enrollment, "Enrolled");
  await desktop.close();

  desktop = await launch();
  page = await start();
  await heading(page, "Search preferences");
  await page
    .getByLabel("Occupations", { exact: true })
    .fill("Softwareentwickler");
  await button(page, "Add occupation").click();
  await button(page, "Continue").click();
  await heading(page, "Sources");
  await page.getByLabel("Bundesagentur für Arbeit", { exact: true }).uncheck();
  await button(page, "Continue").click();
  await heading(page, "Optional inboxes");
  await button(page, "Go to Overview").click();
  await heading(page, "Overview");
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
  assert.equal((await readFile(openedPdf)).subarray(0, 5).toString(), "%PDF-");
  await button(page, "Close preview").click();
  await expect(button(page, "Preview CV")).toBeFocused();
  await button(page, "Apply").click();
  await expect(page.getByText(/Entry point ready/).first()).toBeVisible({
    timeout: 20_000,
  });
  await button(page, "Open application folder").click();
  const opened = await desktop.evaluate(() => globalThis.falconOpenedTestPath);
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
        session.task === "Tailor documents" && session.model === "other-model",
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
} finally {
  await desktop.close();
}
