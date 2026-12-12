import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  safeStorage,
  shell,
  Tray,
  type IpcMainInvokeEvent,
} from "electron";
import { existsSync } from "node:fs";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  ActivityTaskGroupKey,
  ApifyUsage,
  BrowserStatus,
  ClaudeUsage,
  Command,
  Connection,
  CvProgress,
  Detection,
  Provider,
  Settings,
  SetupSecretKind,
} from "../shared/types.js";
import {
  BROWSEROS_DOWNLOAD_URL,
  MAX_CONCURRENCY,
  modelKeys,
  ONBOARDING_COMPLETE,
  SETUP_STEP,
  PROVIDER_INSTALL_URLS,
} from "../shared/types.js";
import { appInfo } from "./app-info.js";
import {
  apiModelIdentity,
  apiModelInfo,
  apiProviders,
  apiProviderNames,
  apiTasks,
  isApiModel,
  isApiProvider,
  readSubscriptionTarget,
  routeEffortLevels,
  routedSubscriptions,
  subscriptionLabels,
  supportsApiTask,
  type ApiProvider,
  type ApiTask,
  type ModelRoute,
} from "../shared/model-api.js";
import { gmailActivity } from "../shared/gmail-activity.js";
import { modelDefaults } from "./defaults.js";
import { engineRoot, localFiles } from "./paths.js";
import { Store, folderName, lanes, now } from "./store.js";
import { Engine } from "./engine.js";
import { claudeUsage, codexQuota, detectProvider } from "./subscription.js";
import { detectBrowser, openApplicationInNeo } from "./browser.js";
import { resumeApplication, runApplication } from "./portal.js";
import { loginsForPortal } from "./portal-logins.js";
import {
  applicationLanguage,
  extractResume,
  importDocuments,
  renderPdf,
  resumeHtml,
  saveMaster,
  tailor,
  translateResume,
} from "./documents.js";
import {
  buildCvLayout,
  cvLayoutPdfPath,
  readCvLayoutPdf,
  readCvLayoutSource,
  validateCvTex,
} from "./cv-latex.js";
import { compileTex, texCompiler } from "./tectonic.js";
import { chooseDocuments } from "./document-dialog.js";
import { AttachmentDrafts } from "./attachment-drafts.js";
import { pruneEmptyApplicationFolders } from "./application-folders.js";
import { ModelApi, ModelApiUnavailable } from "./model-api.js";
import {
  cvSetupIssue,
  matchingCvPageCounts,
  setupApplying,
  setupCvDocuments,
  uploadedCvLayout,
} from "../shared/setup-cv.js";
import {
  addBusinessDays,
  dateInBerlin,
  dueReminders,
  newApplication,
  hasPreparedApplicationFiles,
  prepareApplication,
  queueApplication,
} from "./applications.js";
import {
  authorizeGmail,
  GmailReconnectError,
  GmailRequestError,
  gmailMailbox,
  reconnectGmail,
  syncMailbox,
} from "./mail.js";
import { publicAddress } from "./sources.js";
import { loadTestFixture } from "./test-fixture.js";
import { jevClient, checkJevKey } from "./jev.js";
import { checkApifyToken, readApifyUsage } from "./apify-usage.js";

const here = dirname(fileURLToPath(import.meta.url));
const project = resolve(here, "../../..");
const assets = join(project, "assets");
const testRoot = process.env.FALCON_TEST_ROOT;
const startupArgs = ["--start-in-tray"];
app.setName(appInfo.productName);
if (testRoot) {
  app.setPath("userData", resolve(testRoot));
} else {
  const current = app.getPath("userData");
  const previous = join(app.getPath("appData"), "Falcon Desktop");
  if (
    !existsSync(join(engineRoot(current), "falcon.sqlite")) &&
    existsSync(join(engineRoot(previous), "falcon.sqlite"))
  ) {
    app.setPath("userData", previous);
  }
}
app.setAppUserModelId("local.falcon.desktop");
const primary = app.requestSingleInstanceLock();
let window: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let store: Store;
let attachmentDrafts: AttachmentDrafts;
let fixture: Awaited<ReturnType<typeof loadTestFixture>> | undefined;
let engine: Engine;
let modelApi: ModelApi;
let root: string;
let background: ReturnType<typeof setInterval>;
let maintenanceRunning = false;
let inboxChecking = false;
let nextMail = 0;
let nextQuota = 0;
let nextApifyUsage = 0;
let nextApplicationFolderCleanup = 0;
let applicationFolderOperations = 0;

function present() {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function updateTray() {
  if (!tray) return;
  const active = store.runningTaskCount();
  const searching = store.isCollecting();
  const status = searching
    ? "Searching for jobs"
    : active
      ? `${active} background ${active === 1 ? "task" : "tasks"}`
      : "Falcon is running";
  tray.setToolTip(status);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: status, enabled: false },
      { type: "separator" },
      { label: "Show Falcon", click: present },
      { label: "Quit", click: () => app.quit() },
    ]),
  );
}

function encryptionAvailable() {
  return (
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== "linux" ||
      safeStorage.getSelectedStorageBackend() !== "basic_text")
  );
}
function decrypt(id: string) {
  const data = store.secret(id);
  if (!data || !encryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(data);
  } catch {
    return null;
  }
}

function configuredJev() {
  const key = testRoot ? null : decrypt("typesafe");
  return key ? jevClient(key, fetch, recordJevUsage) : undefined;
}

const usageMonth = () => now().slice(0, 7);

function recordJevUsage(tokens: number) {
  if (quitting) return;
  const month = usageMonth();
  const previous = store.get<{ month: string; tokens: number } | null>(
    "jev-usage",
    null,
  );
  store.set("jev-usage", {
    month,
    tokens: (previous?.month === month ? previous.tokens : 0) + tokens,
  });
}

async function refreshApifyUsage() {
  const encrypted = store.secret("apify");
  if (!encrypted) return;
  const token = decrypt("apify");
  const usage = token ? await readApifyUsage(token) : null;
  if (quitting || !store.secret("apify")?.equals(encrypted)) return;
  store.set("apify-usage", usage);
}

function setupSecretKey(kind: SetupSecretKind) {
  if (!["apify", "gmail", "openai", "anthropic", "typesafe"].includes(kind))
    throw new Error("Unknown setup credential.");
  return kind === "gmail" || kind === "apify"
    ? `setup-secret:${kind}`
    : `setup-secret:verified:${kind}`;
}

function readSetupCredential(key: string) {
  if (store.settings().step >= ONBOARDING_COMPLETE || !encryptionAvailable())
    return "";
  const cipher = store.get(key, "");
  return cipher ? safeStorage.decryptString(Buffer.from(cipher, "base64")) : "";
}

function readSetupSecret(kind: SetupSecretKind) {
  return readSetupCredential(setupSecretKey(kind));
}

function careerSiteLogins(url: URL) {
  return loginsForPortal(store.connections(), url).flatMap(
    ({ id, identity }) => {
      const password = decrypt(id);
      return password ? [{ id, identity, password }] : [];
    },
  );
}
function connect(
  kind: Connection["kind"],
  label: string,
  secret: string,
  identity?: string,
) {
  if (!label.trim() || !secret.trim())
    throw new Error("Enter a name and credential.");
  if (!encryptionAvailable())
    throw new Error("Your operating-system secret store is unavailable.");
  const id =
    kind === "apify" || kind === "typesafe" || isApiProvider(kind)
      ? kind
      : kind +
        "-" +
        createHash("sha256")
          .update(label.toLowerCase() + "\n" + (identity ?? "").toLowerCase())
          .digest("hex")
          .slice(0, 24);
  store.saveConnection(
    { id, kind, label: label.trim(), identity: identity?.trim() || undefined },
    safeStorage.encryptString(secret),
  );
}

async function checkBrowser() {
  store.set("browser", await detectBrowser());
}

let providerCheck: Promise<void[]> | undefined;
const quotaChecks: Partial<Record<Provider, Promise<void>>> = {};

function refreshSubscriptionUsage(provider: Provider) {
  if (quotaChecks[provider]) return quotaChecks[provider];
  const detected = store.get<Partial<Record<Provider, Detection>>>("providers", {});
  if (detected[provider]?.signIn !== "subscription") return;
  const settings = store.settings();
  if (!routedSubscriptions(settings.modelApi, settings.provider).has(provider)) return;
  const request = provider === "codex" ? codexQuota() : claudeUsage();
  quotaChecks[provider] = request
    .catch(() => null)
    .then((usage) => {
      if (!quitting) store.set(provider === "codex" ? "quota" : "claude-usage", usage);
    })
    .finally(() => {
      delete quotaChecks[provider];
    });
}

function detectConnections() {
  return (providerCheck ??= Promise.all(
    (["codex", "claude"] as const).map(async (provider) => {
      const checked = await detectProvider(provider);
      const providers = store.get<Partial<Record<Provider, Detection>>>(
        "providers",
        {},
      );
      store.set("providers", { ...providers, [provider]: checked });
      void refreshSubscriptionUsage(provider);
    }),
  ).finally(() => {
    providerCheck = undefined;
  }));
}

async function maintain() {
  if (
    !testRoot &&
    !quitting &&
    Date.now() >= nextApifyUsage &&
    store.settings().step === ONBOARDING_COMPLETE
  ) {
    nextApifyUsage = Date.now() + 5 * 60_000;
    void refreshApifyUsage();
  }
  if (maintenanceRunning || quitting) return;
  maintenanceRunning = true;
  try {
    updateTray();
    if (Date.now() >= nextApplicationFolderCleanup) {
      nextApplicationFolderCleanup = Date.now() + 60 * 60_000;
      await pruneEmptyApplicationFolders(
        root,
        store,
        () => applicationFolderOperations > 0,
      ).catch(() =>
        store.event(
          "Falcon could not check for empty application folders.",
          true,
        ),
      );
    }
    const today = dateInBerlin();
    const reminders = dueReminders(store.applications(), today).filter(
      (item) => item.remindedOn !== today,
    );
    if (reminders.length) {
      for (const item of reminders)
        store.saveApplication({ ...item, remindedOn: today });
      if (Notification.isSupported()) {
        const notification = new Notification({
          title: "Application follow-up",
          body:
            reminders.length === 1
              ? `Follow up with ${store.job(reminders[0].jobId).company}.`
              : `${reminders.length} applications are ready for follow-up.`,
        });
        notification.on("click", present);
        notification.show();
      }
    }
    if (testRoot) return;
    if (
      Date.now() >= nextMail &&
      !store.get("inboxPaused", false) &&
      !engine.stagesOff().inbox
    ) {
      nextMail = Date.now() + 60 * 60_000;
      const accounts = store
        .connections()
        .filter(
          (item) => item.kind === "gmail" && !item.gmailReconnectReason,
        );
      if (accounts.length) {
        inboxChecking = true;
        store.notifySnapshotChanged();
      }
      for (const account of accounts) {
        if (store.get("inboxPaused", false) || engine.stagesOff().inbox) break;
        const encrypted = store.secret(account.id);
        try {
          const secret = decrypt(account.id);
          if (!secret)
            throw new GmailRequestError(
              "Falcon could not open the system’s secret store.",
              gmailActivity.credentials,
            );
          await syncMailbox(
            store,
            root,
            account.id,
            await gmailMailbox(secret),
            undefined,
            undefined,
            store.settings().jev?.inbox ? configuredJev() : undefined,
            modelApi,
          );
        } catch (error) {
          if (error instanceof ModelApiUnavailable) {
            nextMail = Math.min(nextMail, Date.parse(error.retryAt));
            store.event(`Inbox matching is waiting. ${error.message}`, true);
            continue;
          }
          if (error instanceof GmailReconnectError && encrypted) {
            if (
              store.markGmailReconnectNeeded(account, encrypted, error.message)
            )
              store.event(error.activityMessage, true);
            continue;
          }
          store.event(
            error instanceof GmailRequestError
              ? error.activityMessage
              : gmailActivity.failed,
            true,
          );
        }
      }
      if (inboxChecking) {
        inboxChecking = false;
        store.notifySnapshotChanged();
      }
    }
    if (Date.now() >= nextQuota) {
      nextQuota = Date.now() + 5 * 60_000;
      void refreshSubscriptionUsage("codex");
      void refreshSubscriptionUsage("claude");
    }
  } finally {
    if (inboxChecking) {
      inboxChecking = false;
      store.notifySnapshotChanged();
    }
    maintenanceRunning = false;
  }
}

function checkSubscriptionTarget(
  selection: NonNullable<ReturnType<typeof readSubscriptionTarget>>,
  detections: Partial<Record<Provider, Detection>>,
  settings: Settings,
) {
  const { provider, model } = selection;
  const attached = detections[provider];
  if (attached?.signIn !== "subscription")
    throw new Error(`Sign in to ${subscriptionLabels[provider]} and check again.`);
  if (
    model &&
    !(attached.models?.length
      ? attached.models.some(({ id }) => id === model)
      : modelKeys.some(
          (key) => settings[key][provider] === model || modelDefaults[key][provider].id === model,
        ))
  )
    throw new Error(`Choose a model from the current ${subscriptionLabels[provider]} list.`);
}

function settingsPatch(patch: Partial<Settings>) {
  const current = store.settings();
  if (
    current.step === ONBOARDING_COMPLETE &&
    patch.step !== undefined &&
    patch.step !== ONBOARDING_COMPLETE
  )
    throw new Error(
      "Setup is already complete. Use the sidebar to make changes.",
    );
  const updated = { ...current, ...patch };
  const providers = store.get<Partial<Record<Provider, Detection>>>(
    "providers",
    {},
  );
  if (patch.modelApi !== undefined) {
    const config = patch.modelApi;
    if (!config || typeof config !== "object" || Array.isArray(config))
      throw new Error("Check the API routing settings.");
    const catalog = modelApi.catalog();
    for (const [task, route] of Object.entries(config.routes ?? {})) {
      if (
        !apiTasks.some((item) => item.task === task) ||
        !route ||
        route.primary === route.fallback
      )
        throw new Error("Choose a different fallback model for this task.");
      const saved = current.modelApi?.routes?.[task as ApiTask];
      if (
        route.effort !== undefined &&
        (route.primary !== saved?.primary || route.effort !== saved?.effort) &&
        !routeEffortLevels(route.primary, catalog, providers).includes(route.effort)
      )
        throw new Error("Choose an effort level supported by the selected model.");
      const targets =
        route.fallback === undefined
          ? [route.primary]
          : [route.primary, route.fallback];
      for (const target of targets) {
        const selection = readSubscriptionTarget(target, updated.provider);
        if (selection) {
          if (selection.model && target !== saved?.primary && target !== saved?.fallback)
            checkSubscriptionTarget(selection, providers, updated);
          continue;
        }
        const model = apiModelIdentity(target);
        if (!model)
          throw new Error("Choose an available API model.");
        const info = apiModelInfo(target, catalog);
        if (
          (!info || !supportsApiTask(info, task as ApiTask)) &&
          target !== saved?.primary && target !== saved?.fallback
        )
          throw new Error("Choose an API model that supports this task.");
        if (
          !decrypt(model.provider) &&
          !Object.values(current.modelApi?.routes ?? {}).some(
            (saved) => saved.primary === target || saved.fallback === target,
          )
        )
          throw new Error(
            `Save an API key for ${apiProviderNames[model.provider]} first.`,
          );
      }
    }
  }
  if (patch.jev) {
    if (
      typeof patch.jev.sorting !== "boolean" ||
      typeof patch.jev.inbox !== "boolean"
    )
      throw new Error("Check the Jev settings before saving.");
    if ((patch.jev.sorting || patch.jev.inbox) && !decrypt("typesafe"))
      throw new Error("Save a Jev API key before turning Jev on.");
  }
  for (const provider of ["codex", "claude"] as const) {
    for (const key of modelKeys) {
      const model = updated[key][provider];
      if (
        model !== current[key][provider] &&
        !providers[provider]?.models?.some((option) => option.id === model)
      )
        throw new Error("Choose a model from the subscription’s current list.");
    }
  }
  if (
    !["codex", "claude"].includes(updated.provider) ||
    typeof updated.setupStarted !== "boolean" ||
    !Number.isInteger(updated.step) ||
    updated.step < 0 ||
    updated.step > ONBOARDING_COMPLETE ||
    (Object.keys(MAX_CONCURRENCY) as (keyof typeof MAX_CONCURRENCY)[]).some(
      (field) =>
        !Number.isInteger(updated[field]) ||
        updated[field] < 1 ||
        updated[field] > MAX_CONCURRENCY[field],
    ) ||
    !Number.isInteger(updated.contextChars) ||
    updated.contextChars < 1000 ||
    updated.contextChars > 2_000_000 ||
    !Number.isInteger(updated.preferences.intervalMinutes) ||
    updated.preferences.intervalMinutes < 15 ||
    !["posting", "en", "de"].includes(updated.profile.preferredLanguage)
  ) {
    throw new Error("Check the settings values before saving.");
  }
  if (
    current.step === SETUP_STEP.documents &&
    updated.step > SETUP_STEP.documents
  ) {
    const drafts = store.setupDrafts();
    const { mode, coverLetter } = setupApplying(
      current.profile,
      drafts.applying,
    );
    const issue = cvSetupIssue(
      store.documents(),
      current.profile,
      drafts.cv,
      mode,
    );
    if (issue) throw new Error(issue);
    updated.profile = {
      ...updated.profile,
      cvMode: mode === "tailored" ? "latex" : "original-pdf",
      coverLetter,
      ...(mode === "as-is" && {
        cvLayout: undefined,
        approved: { [current.profile.originalLanguage]: true },
      }),
    };
  }
  if (
    current.step === SETUP_STEP.approach &&
    updated.step > SETUP_STEP.approach
  ) {
    const applying = store.setupDrafts().applying;
    if (!applying?.mode || applying.coverLetter === undefined)
      throw new Error("Choose how Falcon applies before continuing.");
  }
  if (patch.profile) {
    const master = (settings: Settings) => ({
      masters: settings.profile.masters,
      library: settings.profile.library,
      corrections: settings.profile.corrections,
      preferredLanguage: settings.profile.preferredLanguage,
    });
    if (JSON.stringify(master(current)) !== JSON.stringify(master(updated)))
      updated.profile = { ...updated.profile, updatedAt: now() };
  }
  store.set("settings", updated);
  if (updated.step === ONBOARDING_COMPLETE) {
    store.run(
      "DELETE FROM kv WHERE key IN ('setup-drafts', 'setup-attachment-drafts') OR key GLOB 'setup-secret:*'",
    );
  } else if (patch.step !== undefined && store.setupDrafts().ready) {
    store.saveSetupDraft({ ready: undefined });
  }
}

function setupAiSelection() {
  const drafts = store.setupDrafts();
  const { mode } = setupApplying(store.settings().profile, drafts.applying);
  const routes = apiTasks.map(({ task, label }) => ({
    task,
    label,
    route: drafts.engine?.routes?.[
      task === "tailoring" && mode === "as-is" ? "applying" : task
    ],
  }));
  // "My subscription" uses no API keys, even if some were typed earlier.
  const subscriptionOnly = drafts.engine?.heavy === "subscription";
  const keys = Object.fromEntries(
    apiProviders.map((provider) => [
      provider,
      subscriptionOnly ? "" : readSetupSecret(provider).trim(),
    ]),
  ) as Record<ApiProvider, string>;
  return { draft: drafts.engine, routes, keys };
}

function saveAiSetup(patch: Partial<Settings>) {
  const { draft, routes: choices, keys } = setupAiSelection();
  if (
    draft?.heavy !== "api" &&
    draft?.heavy !== "subscription" &&
    draft?.heavy !== "both"
  )
    throw new Error("Choose how Falcon runs its AI before continuing.");
  const jevTasks = {
    sorting: Boolean(draft.jev?.sorting),
    inbox: Boolean(draft.jev?.inbox),
  };
  const useJev = jevTasks.sorting || jevTasks.inbox;
  const jevKey = useJev ? readSetupSecret("typesafe").trim() : "";
  if (useJev && !jevKey)
    throw new Error("Test your Jev API key or turn Jev off.");

  const routes = Object.fromEntries(
    choices.map(({ task, label, route }) => {
      if (!route?.primary)
        throw new Error(`Choose a model for ${label.toLowerCase()}.`);
      if (route.primary === route.fallback)
        throw new Error(`Choose a different fallback for ${label.toLowerCase()}.`);
      return [task, route];
    }),
  ) as Record<ApiTask, ModelRoute>;
  const settings = { ...store.settings(), ...patch };
  const detections = store.get<Partial<Record<Provider, Detection>>>(
    "providers",
    {},
  );
  // "API keys" uses no subscriptions.
  const enabled =
    draft.heavy === "api" ? [] : (draft.subscriptions ?? []);
  for (const { task, label } of apiTasks) {
    const { primary, fallback } = routes[task];
    for (const target of [primary, fallback]) {
      if (target === undefined) continue;
      const selection = readSubscriptionTarget(target, settings.provider);
      if (selection) {
        if (!enabled.includes(selection.provider))
          throw new Error(`Select ${subscriptionLabels[selection.provider]} to use its models.`);
        checkSubscriptionTarget(selection, detections, settings);
        continue;
      }
      const info = apiModelInfo(target, modelApi.catalog());
      if (!isApiModel(target) || !info || !supportsApiTask(info, task))
        throw new Error(`Choose an available model for ${label.toLowerCase()}.`);
      if (!keys[info.provider])
        throw new Error(`Test the key for ${apiProviderNames[info.provider]} before continuing.`);
    }
  }

  if (draft.heavy !== "subscription" && !apiProviders.some((provider) => keys[provider]))
    throw new Error("Test an OpenAI or Anthropic API key before continuing.");

  if (
    draft.heavy !== "api" &&
    !enabled.some((provider) => detections[provider]?.signIn === "subscription")
  )
    throw new Error("Select at least one signed-in subscription.");

  store.atomic(() => {
    for (const provider of apiProviders) {
      if (keys[provider])
        connect(provider, apiProviderNames[provider], keys[provider]);
      else store.run("DELETE FROM connections WHERE id=?", provider);
    }
    if (jevKey) connect("typesafe", "Jev", jevKey);
    settingsPatch({
      ...patch,
      modelApi: { routes },
      jev: {
        sorting: Boolean(jevKey) && jevTasks.sorting,
        inbox: Boolean(jevKey) && jevTasks.inbox,
      },
    });
  });
}

let cvLayoutBusy = false;

function reportCvProgress(stage: CvProgress) {
  if (window && !window.isDestroyed())
    window.webContents.send("falcon:cv-progress", stage);
}

function setupCvMode() {
  return setupApplying(store.settings().profile, store.setupDrafts().applying)
    .mode;
}

/* Rebuilds the previews from the same uploaded .tex and extracted CV details.
   The previous preview remains available until the new one succeeds. */
async function rebuildSetupCvLayout() {
  if (store.settings().step !== SETUP_STEP.documents)
    throw new Error("Open Documents during setup to render the CVs again.");
  if (setupCvMode() !== "tailored")
    throw new Error("Rendering again needs a LaTeX CV.");
  const { profile } = store.settings();
  const layout = profile.cvLayout;
  if (!layout || layout.source !== profile.source)
    throw new Error("Upload your LaTeX CV first.");
  if (cvLayoutBusy) return false;
  cvLayoutBusy = true;
  try {
    const original = profile.originalLanguage;
    const [source, pdf] = await Promise.all([
      readCvLayoutSource(root, layout.id, original),
      readCvLayoutPdf(root, layout.id, original),
    ]);
    reportCvProgress("translating");
    await buildCvLayout(
      store,
      root,
      { filename: layout.uploadedSource ?? `${original}.tex`, source, pdf },
      fixture?.runner,
      () => reportCvProgress("rendering-previews"),
      modelApi,
    );
    return true;
  } finally {
    cvLayoutBusy = false;
  }
}

async function uploadSetupCvLatex(owner: BrowserWindow) {
  if (store.settings().step !== SETUP_STEP.documents)
    throw new Error("Open Documents during setup to prepare a CV preview.");
  if (setupCvMode() !== "tailored")
    throw new Error("Upload a PDF for the applying approach you chose.");
  if (cvLayoutBusy) return false;
  cvLayoutBusy = true;
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
      title: "Choose LaTeX source",
      properties: ["openFile"],
      filters: [{ name: "LaTeX source", extensions: ["tex"] }],
    });
    if (canceled || !filePaths[0]) return false;
    reportCvProgress("preparing-compiler");
    const path = filePaths[0];
    if (
      extname(path).toLowerCase() !== ".tex" ||
      (await stat(path)).size > 200_000
    )
      throw new Error(
        "Choose a self-contained .tex document of 200 KB or less.",
      );
    const filename = basename(path);
    const source = await readFile(path, "utf8");
    validateCvTex(source);
    const stage = await mkdtemp(join(root, "cv-upload-"));
    const previous = store.settings().profile;
    let imported: string | undefined;
    try {
      const compiler = await texCompiler(root);
      reportCvProgress("compiling");
      const pdf = await compileTex(compiler, stage, "source", source);
      const namedPdf = join(
        stage,
        basename(filename, extname(filename)) + ".pdf",
      );
      await writeFile(namedPdf, pdf);
      const [document] = await importDocuments(store, root, [namedPdf], "cv");
      imported = document.id;
      store.updateDocument({ ...document, cvInput: "latex" });
      await extractResume(
        store,
        root,
        document.id,
        undefined,
        fixture?.runner,
        true,
        reportCvProgress,
        modelApi,
      );
      reportCvProgress("translating");
      await translateResume(store, fixture?.runner, root, true, modelApi);
      await buildCvLayout(
        store,
        root,
        { filename, source, pdf },
        fixture?.runner,
        () => reportCvProgress("rendering-previews"),
        modelApi,
      );
      store.saveSetupDraft({ cv: { selectedId: document.id } });
      return true;
    } catch (error) {
      if (imported) {
        const settings = store.settings();
        store.atomic(() => {
          if (settings.profile.source === imported)
            store.set("settings", { ...settings, profile: previous });
          store.removeDocument(imported!);
        });
        const original = join(root, "originals", imported);
        if (dirname(resolve(original)) === resolve(root, "originals"))
          await rm(original, { recursive: true, force: true });
      }
      throw error;
    } finally {
      if (dirname(resolve(stage)) === resolve(root))
        await rm(stage, { recursive: true, force: true });
    }
  } finally {
    cvLayoutBusy = false;
  }
}

async function run(command: Command) {
  if (!window) return;
  switch (command.type) {
    case "settings":
      if (
        store.settings().step === SETUP_STEP.ai &&
        command.patch.step === SETUP_STEP.documents
      )
        saveAiSetup(command.patch);
      else store.atomic(() => settingsPatch(command.patch));
      if (command.patch.modelApi !== undefined) {
        engine.resumeModelApiWork();
        nextMail = 0;
        if (!testRoot && store.settings().step === ONBOARDING_COMPLETE) {
          void refreshSubscriptionUsage("codex");
          void refreshSubscriptionUsage("claude");
        }
      } else engine.tick();
      return;
    case "setup-draft": {
      const { step } = store.settings();
      if (step >= ONBOARDING_COMPLETE) return false;
      if (command.patch.ready && step !== ONBOARDING_COMPLETE - 1)
        throw new Error("Finish the remaining setup steps first.");
      const applying = command.patch.applying;
      if (
        applying &&
        ((applying.mode !== undefined &&
          applying.mode !== "as-is" &&
          applying.mode !== "tailored") ||
          (applying.coverLetter !== undefined &&
            typeof applying.coverLetter !== "boolean") ||
          (applying.cvLanguage !== undefined &&
            !["posting", "en", "de"].includes(applying.cvLanguage)))
      )
        throw new Error("Choose a supported applying approach.");
      store.saveSetupDraft(command.patch);
      return;
    }
    case "setup-secret": {
      const key = setupSecretKey(command.kind);
      if (store.settings().step >= ONBOARDING_COMPLETE) return false;
      if (!command.value) {
        store.run(
          "DELETE FROM kv WHERE key IN (?,?)",
          key,
          `setup-secret:${command.kind}`,
        );
        return;
      }
      if (command.kind !== "gmail")
        throw new Error("Test the key before saving it.");
      if (!encryptionAvailable())
        throw new Error("Your operating-system secret store is unavailable.");
      store.set(
        key,
        safeStorage.encryptString(command.value).toString("base64"),
      );
      return;
    }
    case "detect":
      return detectConnections();
    case "provider-install": {
      const { provider } = command;
      if (provider !== "codex" && provider !== "claude")
        throw new Error("Unknown subscription provider.");
      return shell.openExternal(PROVIDER_INSTALL_URLS[provider]);
    }
    case "detect-browser":
      return checkBrowser();
    case "finish-browser-setup": {
      if (store.settings().step !== SETUP_STEP.browser) return false;
      if (
        !command.skip &&
        store.get<BrowserStatus | null>("browser", null) !== "ready"
      )
        throw new Error("Connect BrowserOS Neo or skip this step.");
      store.atomic(() => {
        if (command.skip)
          store.set("stages-off", { ...engine.stagesOff(), applying: true });
        settingsPatch({ step: SETUP_STEP.inbox });
      });
      engine.tick();
      return;
    }
    case "browser-download":
      return shell.openExternal(BROWSEROS_DOWNLOAD_URL);
    case "retry-source":
      if (typeof command.id !== "string" || !command.id)
        throw new Error("Choose a source to retry.");
      return engine.retrySource(command.id);
    case "search":
      if (engine.stagesOff().search)
        throw new Error("Turn search on to start one.");
      if (store.get("searchPaused", false))
        throw new Error("Resume search to start one.");
      if (!store.settings().sources.some((source) => source.enabled))
        throw new Error("Enable at least one source first.");
      void engine
        .search()
        .catch(() =>
          store.event("The search failed. See Sources for details.", true),
        );
      return;
    case "source-config": {
      const { id, patch } = command;
      const { sources } = store.settings();
      const source = sources.find((item) => item.id === id);
      if (!source) throw new Error("This source could not be found.");
      if (
        patch.budget !== undefined &&
        (!source.paid ||
          !Number.isInteger(patch.budget) ||
          patch.budget < 0 ||
          patch.budget > 500)
      )
        throw new Error("Choose a result limit between 0 and 500.");
      if (patch.enabled !== undefined && typeof patch.enabled !== "boolean")
        throw new Error("Choose whether this source is enabled.");
      store.atomic(() =>
        settingsPatch({
          sources: sources.map((item) =>
            item === source
              ? {
                  ...item,
                  budget: patch.budget ?? item.budget,
                  enabled: patch.enabled ?? item.enabled,
                }
              : item,
          ),
        }),
      );
      return;
    }
    case "pause":
      return engine.pause(command.lane, command.paused);
    case "pause-all":
      return engine.pauseAll(command.paused);
    case "pause-stage":
      return engine.pauseStage(command.stage, command.paused);
    case "stage-off":
      return engine.setStageOff(command.stage, command.off);
    case "search-interval":
      return store.atomic(() =>
        settingsPatch({
          preferences: {
            ...store.settings().preferences,
            intervalMinutes: command.minutes,
          },
        }),
      );
    case "tailoring-mode": {
      const { profile } = store.settings();
      const layout = uploadedCvLayout(profile);
      if (command.enabled &&
        (!layout || !matchingCvPageCounts(layout) || !profile.approved.en || !profile.approved.de))
        throw new Error("Tailoring needs an approved LaTeX CV.");
      if (!command.enabled && !store.documents().some(({ id, kind }) => kind === "cv" && id === profile.source))
        throw new Error("Upload a PDF CV in Profile before turning tailoring off.");
      store.atomic(() =>
        settingsPatch({
          profile: { ...profile, cvMode: command.enabled ? "latex" : "original-pdf" },
        }),
      );
      engine.tick();
      return;
    }
    case "mark-jobs-seen": {
      store.job(command.through);
      const selected = store.settings().preferences.opportunities;
      if (selected.length) {
        const seen = store.get<Record<string, number>>("jobs-seen-by-type", {});
        for (const kind of selected)
          seen[kind] = Math.max(seen[kind] ?? 0, command.through);
        store.set("jobs-seen-by-type", seen);
        return;
      }
      store.set(
        "jobs-seen-through",
        Math.max(command.through, store.get("jobs-seen-through", 0)),
      );
      return;
    }
    case "weekly-application-goal":
      if (
        !Number.isInteger(command.goal) ||
        command.goal < 1 ||
        command.goal > 100
      )
        throw new Error("Choose a weekly goal between 1 and 100.");
      store.set("weekly-application-goal", command.goal);
      return;
    case "launch-at-login":
      if (process.platform !== "win32" || !app.isPackaged)
        throw new Error("Start with Windows is available in installed Falcon.");
      app.setLoginItemSettings({ openAtLogin: command.enabled, args: startupArgs });
      store.notifySnapshotChanged();
      return;
    case "decision": {
      const job = store.reviewableJob(command.id);
      const { decision } = job;
      const assessment =
        decision?.method === "user" ? decision.assessment : decision;
      const verdict =
        command.verdict === "Fits"
          ? assessment?.verdict === "Strong match"
            ? "Strong match"
            : "Possible match"
          : command.verdict;
      store.decide(job.id, {
        verdict,
        reason:
          command.verdict === "Fits"
            ? "You marked this posting as a fit."
            : verdict === "Filtered out"
              ? "You excluded this posting."
              : "You changed this decision.",
        evidence: assessment?.evidence ?? [],
        method: "user",
        ...(assessment && { assessment }),
      });
      return;
    }
    case "import": {
      const setupCv =
        command.kind === "cv" && store.settings().step === SETUP_STEP.documents;
      if (setupCv && setupCvMode() !== "as-is")
        throw new Error(
          "Upload a LaTeX CV for the applying approach you chose.",
        );
      const imported = await chooseDocuments(
        window,
        store,
        root,
        command.kind,
        setupCv ? () => reportCvProgress("importing") : undefined,
      );
      if (imported && setupCv)
        store.saveSetupDraft({ cv: { selectedId: null } });
      return imported;
    }
    case "stage-attachment":
      if (store.settings().step !== SETUP_STEP.documents)
        throw new Error(
          "Choose additional documents during the Documents step.",
        );
      return attachmentDrafts.pick(window, command.id);
    case "open-staged-attachment":
      return attachmentDrafts.open(command.id);
    case "open-cv-layout": {
      // Opens the rendered English or German CV of the current layout.
      const { profile } = store.settings();
      const layout = profile.cvLayout;
      if (
        (command.language !== "en" && command.language !== "de") ||
        !layout ||
        layout.source !== profile.source
      )
        throw new Error("Upload your LaTeX CV first.");
      const error = await shell.openPath(
        cvLayoutPdfPath(root, layout.id, command.language),
      );
      if (error) throw new Error("The CV could not be opened.");
      return;
    }
    case "edit-attachments":
      if (store.settings().step !== SETUP_STEP.documents)
        throw new Error("Edit additional documents during the Documents step.");
      return attachmentDrafts.edit(command.changes);
    case "finish-documents":
      await attachmentDrafts.save(root, command.changes, () => {
        const settings = store.settings();
        if (settings.step !== SETUP_STEP.documents || cvLayoutBusy)
          throw new Error("Return to the Documents step before saving.");
        settingsPatch({ step: SETUP_STEP.answers });
      });
      engine.tick();
      return;
    case "extract": {
      const settings = store.settings();
      const setup = settings.step === SETUP_STEP.documents;
      if (setup && setupCvMode() !== "as-is")
        throw new Error(
          "Upload a LaTeX CV for the applying approach you chose.",
        );
      const id = setup
        ? setupCvDocuments(store.documents(), settings.profile, "as-is").find(
            (document) => !command.id || document.id === command.id,
          )?.id
        : command.id;
      if (setup && !id)
        throw new Error("Upload your PDF CV before analyzing it.");
      return extractResume(
        store,
        root,
        id,
        command.language,
        fixture?.runner,
        setup,
        setup ? reportCvProgress : undefined,
        modelApi,
      );
    }
    case "translate":
      if (store.settings().profile.cvMode === "original-pdf")
        throw new Error("CV translation is available with tailoring.");
      return translateResume(
        store,
        fixture?.runner,
        store.settings().step === SETUP_STEP.documents ? root : undefined,
        false,
        modelApi,
      );
    case "upload-cv-latex":
      return uploadSetupCvLatex(window);
    case "rebuild-cv-layout":
      return rebuildSetupCvLayout();
    case "accept-cv-layout":
      return store.atomic(() => {
        const settings = store.settings();
        const { profile } = settings;
        const cv = store.setupDrafts().cv;
        const approved = { ...profile, approved: { en: true, de: true } };
        if (settings.step !== SETUP_STEP.documents || cvLayoutBusy)
          throw new Error("Wait until your CV previews are ready.");
        if (setupCvMode() !== "tailored")
          throw new Error("Your applying approach uses an original PDF.");
        const issue = cvSetupIssue(store.documents(), approved, cv, "tailored");
        if (issue) throw new Error(issue);
        if (uploadedCvLayout(profile)?.id !== command.layoutId)
          throw new Error("Review the latest CV previews before approving.");
        store.set("settings", { ...settings, profile: approved });
        store.saveSetupDraft({ cv: { selectedId: profile.source } });
      });
    case "save-master":
      return saveMaster(store, command.resume, command.approved);
    case "tailor": {
      store.reviewableJob(command.id);
      if (store.settings().profile.cvMode === "original-pdf")
        throw new Error("This setup uses your original PDF for applications.");
      if (
        !store.enqueue("tailoring", command.id, { comments: command.comments })
      )
        throw new Error("This job already has a tailoring task.");
      engine.tick();
      return;
    }
    case "approve-draft":
      return store.approveDraft(command.id);
    case "apply":
      if (
        command.reviewed &&
        (!command.draftId ||
          !store.draft(command.draftId)?.approvedAt ||
          store.active("tailoring", command.id))
      )
        throw new Error(
          "Review and approve the finished draft before applying.",
        );
      queueApplication(store, command.id, command.draftId, !fixture);
      engine.tick();
      return;
    case "apply-after-review": {
      const job = store.reviewableJob(command.id);
      if (job.decision)
        throw new Error(
          "Use the application controls for the current verdict.",
        );
      const { profile } = store.settings();
      const draft = store.drafts().find((item) => item.jobId === job.id);
      const selected =
        profile.cvMode !== "latex" && profile.source
          ? { originalCvId: profile.source }
          : draft?.id;
      queueApplication(store, job.id, selected, !fixture, true);
      engine.tick();
      return;
    }
    case "apply-original": {
      const { source } = store.settings().profile;
      if (!source)
        throw new Error(
          "Choose an original CV in Profile and CV before applying.",
        );
      queueApplication(store, command.id, { originalCvId: source }, !fixture);
      engine.tick();
      return;
    }
    case "apply-approved-cv": {
      const settings = store.settings();
      const job = store.reviewableJob(command.id);
      const layout = uploadedCvLayout(settings.profile);
      const language = applicationLanguage(job, settings);
      if (settings.profile.cvMode !== "latex" || !layout || !settings.profile.approved[language])
        throw new Error("Approve the CV in the application’s language before applying.");
      queueApplication(store, job.id, { approvedCv: { layoutId: layout.id, language } }, !fixture);
      engine.tick();
      return;
    }
    case "application-outcome": {
      const item = store.application(command.id);
      if (
        !item?.submittedAt ||
        !["submitted", "interview", "offer", "rejected"].includes(item.state) ||
        store.active("applying", command.id)
      )
        throw new Error("Record the submission before changing the outcome.");
      if (!["interview", "offer", "rejected"].includes(command.outcome))
        throw new Error("Choose a valid application outcome.");
      const label = {
        interview: "Interview",
        offer: "Offer",
        rejected: "Rejection",
      }[command.outcome];
      store.saveApplication({
        ...item,
        state: command.outcome,
        details: `${label} recorded manually.`,
        lastMailAt: now(),
        dismissed: true,
      });
      store.event(`Application outcome recorded as ${label.toLowerCase()}.`);
      return;
    }
    case "record-application": {
      const job = store.reviewableJob(command.id);
      if (store.active("applying", job.id))
        throw new Error("Wait for Falcon to finish this application first.");
      const existing =
        store.application(job.id) ??
        newApplication(job.id, job.route ?? job.url, null);
      if (
        ["rejected", "interview", "submitted", "offer"].includes(existing.state)
      )
        throw new Error("This application is already recorded.");
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(command.submittedAt) ||
        command.submittedAt > dateInBerlin() ||
        !Number.isFinite(Date.parse(command.submittedAt))
      )
        throw new Error("Choose a valid submission date.");
      const submittedAt = new Date(
        command.submittedAt + "T12:00:00Z",
      ).toISOString();
      const reference = command.reference.trim() || null;
      const folder = join(root, "applications", folderName(job));
      await mkdir(folder, { recursive: true });
      const actualAnswers = command.actualAnswers?.trim() ?? "";
      await writeFile(
        join(folder, "submission-record.json"),
        JSON.stringify(
          {
            submittedAt,
            reference,
            route: existing.route,
            draftId: existing.draftId,
            originalCvId: existing.originalCvId,
            approvedCv: existing.approvedCv,
            recordedAt: now(),
            actualAnswers,
          },
          null,
          2,
        ),
      );
      store.saveApplication({
        ...existing,
        submittedAt,
        reference,
        state: "submitted",
        details: "Submission recorded manually.",
      });
      nextMail = 0;
      return;
    }
    case "application-answers": {
      const item = store.application(command.id);
      if (
        !item ||
        item.state !== "needs-input" ||
        !item.questions?.length ||
        !hasPreparedApplicationFiles(item)
      )
        throw new Error("No application questions are waiting on this job.");
      const answers = { ...item.preparedAnswers };
      for (const question of item.questions) {
        const value = command.answers[question.key];
        if (typeof value === "string" && value.trim())
          answers[question.key] = value.trim();
        if (!answers[question.key])
          throw new Error(
            `Answer this required question before continuing — ${question.label}`,
          );
      }
      const folder = join(
        root,
        "applications",
        folderName(store.job(command.id)),
      );
      await writeFile(
        join(folder, "prepared-answers.json"),
        JSON.stringify(answers, null, 2),
      );
      store.saveApplication({
        ...item,
        preparedAnswers: answers,
        state: "entry-point",
        details: item.autoSubmit
          ? "Application answers saved. Continuing in BrowserOS Neo."
          : "Application answers saved. Open the employer’s form when ready.",
      });
      if (item.autoSubmit) {
        resumeApplication(store, command.id);
        engine.tick();
      }
      return;
    }
    case "resume-application": {
      resumeApplication(store, command.id);
      engine.tick();
      return;
    }
    case "application-uncertain": {
      const item = store.application(command.id);
      if (item?.state !== "entry-point" || item.autoSubmit)
        throw new Error("The application entry point must be ready.");
      store.saveApplication({
        ...item,
        state: "uncertain",
        details:
          "Check the employer portal or wait for a receipt before attempting to submit again.",
      });
      nextMail = 0;
      return;
    }
    case "application-receipt": {
      const item = store.application(command.id);
      if (!item) throw new Error("Application not found.");
      const result = await dialog.showOpenDialog(window, {
        title: "Save an application receipt",
        properties: ["openFile"],
        filters: [
          { name: "Receipts", extensions: ["pdf", "txt", "png", "jpg", "eml"] },
        ],
      });
      if (result.canceled) return;
      const source = result.filePaths[0];
      const extension = extname(source).toLowerCase();
      if (![".pdf", ".txt", ".png", ".jpg", ".eml"].includes(extension))
        throw new Error("Choose a supported receipt file.");
      const folder = join(
        root,
        "applications",
        folderName(store.job(command.id)),
      );
      await mkdir(folder, { recursive: true });
      await copyFile(source, join(folder, `receipt-${Date.now()}${extension}`));
      store.event("Application receipt saved.");
      return;
    }
    case "open-posting":
      return shell.openExternal(await publicAddress(store.job(command.id).url));
    case "open-entry": {
      const item = store.application(command.id);
      if (item?.state !== "entry-point" || item.autoSubmit)
        throw new Error("Prepare the application first.");
      const url = await publicAddress(item.route);
      if (command.browser === "neo") return openApplicationInNeo(url);
      return shell.openExternal(url);
    }
    case "folder": {
      const folder = join(
        root,
        "applications",
        folderName(store.job(command.id)),
      );
      await mkdir(folder, { recursive: true });
      const error = await shell.openPath(folder);
      if (error) throw new Error("The application folder could not be opened.");
      return;
    }
    case "open-file": {
      const file = localFiles(
        store,
        root,
        command.group,
        command.id,
        command.file,
      );
      const error = await shell.openPath(file);
      if (error) throw new Error("The document could not be opened.");
      return;
    }
    case "test-key": {
      if (store.settings().step !== SETUP_STEP.ai) return false;
      const secret = command.secret.trim();
      if (!secret) throw new Error("Paste the key first.");
      if (!encryptionAvailable())
        throw new Error("Your operating-system secret store is unavailable.");
      if (command.kind === "typesafe") await checkJevKey(secret);
      else if (isApiProvider(command.kind))
        await modelApi.checkKey(command.kind, secret);
      else throw new Error("Choose a key to test.");
      if (store.settings().step !== SETUP_STEP.ai) return false;
      store.atomic(() => {
        store.set(
          setupSecretKey(command.kind),
          safeStorage.encryptString(secret).toString("base64"),
        );
        store.run("DELETE FROM kv WHERE key=?", `setup-secret:${command.kind}`);
      });
      return;
    }
    case "test-apify-token":
    case "connection": {
      const { kind, label, identity } =
        command.type === "test-apify-token"
          ? { kind: "apify" as const, label: "Apify", identity: undefined }
          : command;
      if (isApiProvider(kind))
        throw new Error("Connect this key from AI Integration.");
      const secret =
        kind === "apify" || kind === "typesafe"
          ? command.secret.trim()
          : command.secret;
      if (!secret.trim())
        throw new Error(
          kind === "apify" ? "Paste your Apify token first." : "Enter a credential.",
        );
      if (!encryptionAvailable())
        throw new Error("Your operating-system secret store is unavailable.");
      if (kind === "apify") await checkApifyToken(secret);
      if (kind === "typesafe") await checkJevKey(secret);
      connect(kind, label, secret, identity);
      if (kind !== "apify") return;
      store.run("DELETE FROM kv WHERE key=?", setupSecretKey("apify"));
      store.set("apify-usage", null);
      nextApifyUsage = 0;
      return;
    }
    case "save-model-api-key":
    case "check-model-api-key": {
      const { provider } = command;
      if (!isApiProvider(provider)) throw new Error("Choose an API provider.");
      const key =
        command.type === "save-model-api-key"
          ? command.key.trim()
          : decrypt(provider);
      if (!key) throw new Error("Enter an API key.");
      if (!encryptionAvailable())
        throw new Error("Your operating-system secret store is unavailable.");
      await modelApi.checkKey(provider, key);
      if (command.type === "save-model-api-key")
        connect(provider, apiProviderNames[provider], key);
      modelApi.clearLimit(provider);
      engine.resumeModelApiWork();
      nextMail = 0;
      return;
    }
    case "save-portal-login": {
      const identity = command.identity.trim();
      if (!identity || !command.secret.trim())
        throw new Error("Enter a username and password.");
      if (!encryptionAvailable())
        throw new Error("Your operating-system secret store is unavailable.");
      store.saveConnection(
        {
          id: `site-${randomUUID()}`,
          kind: "site",
          label: command.label.trim() || identity,
          identity,
        },
        safeStorage.encryptString(command.secret),
      );
      return;
    }
    case "open-gmail-setup": {
      const routes = {
        // Personal mode onboarding: a Desktop client for the user's own
        // account, with the Workspace APIs (Gmail) turned on.
        personal: "/auth/overview/personal?apis=ws&clientType=desktop",
        project: "/projectcreate",
        api: "/apis/library/gmail.googleapis.com",
        branding: "/auth/branding",
        audience: "/auth/audience",
        clients: "/auth/clients",
      } as const;
      if (!Object.hasOwn(routes, command.page)) return false;
      const url = new URL(
        routes[command.page],
        "https://console.cloud.google.com",
      );
      if (command.page === "api" && typeof command.clientId === "string") {
        const projectNumber =
          /^(\d+)-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.exec(
            command.clientId.trim(),
          )?.[1];
        if (projectNumber) url.searchParams.set("project", projectNumber);
      }
      return shell.openExternal(url.href);
    }
    case "gmail-connect":
    case "gmail-reconnect": {
      if (testRoot || !encryptionAvailable())
        throw new Error(
          "An operating-system secret store is required for Gmail.",
        );
      const open = (url: string) => shell.openExternal(url);
      if (command.type === "gmail-connect") {
        const gmail = await authorizeGmail(
          command.clientId.trim(),
          command.clientSecret.trim(),
          open,
        );
        connect("gmail", gmail.email, gmail.secret);
        store.run("DELETE FROM kv WHERE key=?", setupSecretKey("gmail"));
      } else {
        const account = store.connections().find(({ id }) => id === command.id);
        const encrypted = store.secret(command.id);
        const secret = decrypt(command.id);
        if (account?.kind !== "gmail" || !encrypted || !secret)
          throw new Error(
            "Falcon could not open this Gmail connection. Enter your Desktop app credentials again.",
          );
        const gmail = await reconnectGmail(secret, open);
        if (gmail.email.toLowerCase() !== account.label.toLowerCase())
          throw new Error(
            `Sign in as ${account.label} to reconnect this inbox.`,
          );
        if (!store.secret(command.id)?.equals(encrypted))
          throw new Error(
            "This Gmail connection changed during sign-in. Try again from Connections.",
          );
        store.saveConnection(
          { ...account, gmailReconnectReason: undefined },
          safeStorage.encryptString(gmail.secret),
        );
      }
      nextMail = 0;
      return;
    }
    case "disconnect":
      store.atomic(() => {
        store.run("DELETE FROM connections WHERE id=?", command.id);
        if (command.id === "apify") store.set("apify-usage", null);
        if (command.id === "typesafe") {
          store.set("settings", {
            ...store.settings(),
            jev: { sorting: false, inbox: false },
          });
        }
      });
      if (isApiProvider(command.id)) {
        modelApi.clearLimit(command.id);
        engine.resumeModelApiWork();
        nextMail = 0;
      }
      return;
    case "reminder": {
      const item = store.application(command.id);
      if (!item) throw new Error("Application not found.");
      store.saveApplication(
        command.action === "snooze"
          ? {
              ...item,
              snoozedUntil: addBusinessDays(dateInBerlin(), 1),
            }
          : { ...item, dismissed: true },
      );
      return;
    }
    case "retry": {
      const task = store
        .queues()
        .find((item) => item.id === command.id && item.state === "failed");
      if (!task) throw new Error("Only failed tasks can be retried.");
      if (task.lane === "applying") {
        const item = store.application(task.jobId);
        if (item?.autoSubmit && (item.draftId || item.originalCvId || item.approvedCv))
          resumeApplication(store, task.jobId);
        else
          queueApplication(
            store,
            task.jobId,
            item?.approvedCv
              ? { approvedCv: item.approvedCv }
              : item?.originalCvId
              ? { originalCvId: item.originalCvId }
              : task.payload.draftId,
            item?.autoSubmit,
          );
      } else store.enqueue(task.lane, task.jobId, task.payload);
      engine.tick();
      return;
    }
  }
}

async function initialize() {
  root = engineRoot(app.getPath("userData"));
  await mkdir(root, { recursive: true });
  store = new Store(join(root, "falcon.sqlite"));
  attachmentDrafts = new AttachmentDrafts(store, root);
  if (!testRoot) store.set("providers", {});
  fixture =
    testRoot && process.env.FALCON_TEST_FIXTURE
      ? await loadTestFixture(process.env.FALCON_TEST_FIXTURE)
      : undefined;
  modelApi = new ModelApi(store, decrypt, fixture?.modelApiTransport);
  engine = new Engine(
    store,
    {
      tailoring: (task) =>
        tailor(store, root, task, store.settings(), { ...fixture, modelApi }),
      applying: (task) =>
        fixture
          ? prepareApplication(
              store,
              root,
              task,
              store.settings(),
              fixture.transport,
              fixture.runner,
              modelApi,
            )
          : runApplication(store, root, task, store.settings(), {
              logins: careerSiteLogins,
              modelApi,
            }),
    },
    {
      credential: () => decrypt("apify"),
      paid: !testRoot,
      jev: configuredJev,
      modelApi,
      ...fixture,
    },
  );
  const requireMainFrame = (event: IpcMainInvokeEvent) => {
    if (
      !window ||
      event.sender.id !== window.webContents.id ||
      event.senderFrame !== window.webContents.mainFrame
    )
      throw new Error("The Falcon desktop window is required.");
  };
  ipcMain.handle(
    "falcon:window",
    (event, action: "minimize" | "maximize" | "close" | "state") => {
      requireMainFrame(event);
      if (!window) return false;
      if (action === "minimize") window.minimize();
      else if (action === "maximize")
        if (window.isMaximized()) window.unmaximize();
        else window.maximize();
      // Closing goes through the normal close handler, which keeps Falcon in the tray.
      else if (action === "close") window.close();
      return window.isMaximized();
    },
  );
  let lastSnapshotRevision: number | undefined;
  const metadata = new Map<string, string | undefined>();
  const rowFields = new Set([
    "jobs",
    "queues",
    "jobSources",
    "changedJobs",
    "changedTasks",
    "oldestRecentTask",
    "revision",
    "jobsVersion",
  ]);
  ipcMain.handle(
    "falcon:snapshot",
    (event, jobsVersion?: number, revision?: number) => {
      requireMainFrame(event);
      const snapshot = engine.snapshot([], jobsVersion);
      const apifyUsage = store.get<ApifyUsage | null>("apify-usage", null);
      const jevUsage = store.get<{ month: string; tokens: number } | null>(
        "jev-usage",
        null,
      );
      const snapshotFields = {
        ...snapshot,
        apifyUsage:
          apifyUsage?.cycleEndsAt &&
          Date.parse(apifyUsage.cycleEndsAt) < Date.now()
            ? null
            : apifyUsage,
        jevInputTokens: jevUsage?.month === usageMonth() ? jevUsage.tokens : 0,
        modelApiUsage: Object.fromEntries(
          apiProviders.map((provider) => [
            provider,
            modelApi.usage(provider),
          ]),
        ),
        modelApiCatalog: modelApi.catalog(),
        claudeUsage: store.get<ClaudeUsage | null>("claude-usage", null),
        reminders: dueReminders(snapshot.applications).map(
          (item) => item.jobId,
        ),
        ...attachmentDrafts.snapshot(),
        setupDrafts: store.setupDrafts(),
        inboxChecking,
        nextInboxAt: nextMail ? new Date(nextMail).toISOString() : null,
        ...(process.platform === "win32" && app.isPackaged
          ? {
              launchAtLogin: app.getLoginItemSettings({
                args: startupArgs,
              }).executableWillLaunchAtLogin,
            }
          : {}),
      };
      const incremental =
        revision !== undefined && revision === lastSnapshotRevision;
      lastSnapshotRevision = snapshot.revision;
      return Object.fromEntries(
        Object.entries(snapshotFields).filter(([key, value]) => {
          if (rowFields.has(key)) return true;
          const encoded = JSON.stringify(value);
          const changed = encoded !== metadata.get(key);
          metadata.set(key, encoded);
          return !incremental || changed;
        }),
      );
    },
  );
  ipcMain.handle("falcon:job-text", (event, id: number) => {
    requireMainFrame(event);
    if (!Number.isSafeInteger(id) || id < 1)
      throw new Error("Choose a job to read.");
    const { description, sourceText } = store.job(id);
    return { description, sourceText };
  });
  ipcMain.handle("falcon:activity-task-groups", (event) => {
    requireMainFrame(event);
    return store.activityTaskGroups();
  });
  ipcMain.handle("falcon:activity-tasks", (event, group: ActivityTaskGroupKey, page: number) => {
    requireMainFrame(event);
    if (
      !group || !lanes.includes(group.lane) ||
      !Number.isSafeInteger(page) || page < 0 ||
      ("runId" in group
        ? !Number.isSafeInteger(group.runId) || group.runId < 1
        : typeof group.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(group.day))
    ) throw new Error("Choose a valid activity group.");
    return store.activityTasks(group, page);
  });
  ipcMain.handle("falcon:run", async (event, command: Command) => {
    requireMainFrame(event);
    if (command.type !== "folder" && command.type !== "record-application")
      return run(command);
    applicationFolderOperations++;
    try {
      return await run(command);
    } finally {
      applicationFolderOperations--;
    }
  });
  ipcMain.handle("falcon:setup-secret", (event, kind: SetupSecretKind) => {
    requireMainFrame(event);
    const saved = readSetupSecret(kind);
    if (kind === "gmail" || kind === "apify")
      return { value: saved, verified: false };
    return {
      value: saved || readSetupCredential(`setup-secret:${kind}`),
      verified: Boolean(saved),
    };
  });
  ipcMain.handle("falcon:api-model-catalog", (event) => {
    requireMainFrame(event);
    return modelApi.refreshCatalog();
  });
  // Only the Apify token and the Jev key can be shown again; other secrets never leave the store.
  ipcMain.handle("falcon:connection-secret", (event, id: string) => {
    requireMainFrame(event);
    const account = store.connections().find((item) => item.id === id);
    if (account?.kind !== "apify" && account?.kind !== "typesafe")
      throw new Error("This credential cannot be shown.");
    return decrypt(id) ?? "";
  });
  ipcMain.handle("falcon:drop-cv", async (event, path: string) => {
    requireMainFrame(event);
    if (!path || store.settings().step !== SETUP_STEP.documents)
      throw new Error("Drop the CV in Documents during setup.");
    if (setupCvMode() !== "as-is")
      throw new Error("Upload a LaTeX CV for the applying approach you chose.");
    await importDocuments(store, root, [path], "cv");
    store.saveSetupDraft({ cv: { selectedId: null } });
  });
  ipcMain.handle(
    "falcon:setup-cv-pdf",
    async (event, id: string, language: string) => {
      requireMainFrame(event);
      const { profile } = store.settings();
      const layout = profile.cvLayout;
      if (
        (language !== "en" && language !== "de") ||
        !layout ||
        layout.id !== id ||
        layout.source !== profile.source
      )
        throw new Error("Choose a current CV preview.");
      return new Uint8Array(await readCvLayoutPdf(root, layout.id, language));
    },
  );
  ipcMain.handle(
    "falcon:profile-cv-pdf",
    async (event, id: string, language: string) => {
      requireMainFrame(event);
      const { profile } = store.settings();
      const original = store
        .documents()
        .find((file) => file.id === id && file.kind === "cv");
      if (
        !original ||
        profile.source !== id ||
        (language !== "en" && language !== "de")
      )
        throw new Error("Choose a current CV preview.");
      if (language === profile.originalLanguage)
        return new Uint8Array(
          await readFile(localFiles(store, root, "originals", id)),
        );
      const layout = profile.cvLayout;
      if (layout?.source === id)
        return new Uint8Array(await readCvLayoutPdf(root, layout.id, language));
      const resume = profile.masters[language];
      if (!resume || profile.cvMode === "original-pdf")
        throw new Error("This CV language is unavailable.");
      const { buffer } = await renderPdf(
        resumeHtml(resume, resume.sections, ""),
      );
      return new Uint8Array(buffer);
    },
  );
  ipcMain.handle("falcon:preview", async (event, id: number, file: string) => {
    requireMainFrame(event);
    if (!file.endsWith(".pdf")) throw new Error("Choose a PDF to preview.");
    return new Uint8Array(
      await readFile(localFiles(store, root, "draft", id, file)),
    );
  });
  window = new BrowserWindow({
    title: "Falcon",
    icon: join(assets, "icon.png"),
    width: 1420,
    height: 920,
    minWidth: 760,
    minHeight: 540,
    show: false,
    backgroundColor: "#eceee3",
    // Falcon draws its own title strip and window buttons (macOS keeps its own).
    ...(process.platform !== "darwin" && { titleBarStyle: "hidden" as const }),
    webPreferences: {
      preload: join(here, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  const desktop = window;
  let snapshotNotice: ReturnType<typeof setTimeout> | undefined;
  const isShowing = () =>
    !desktop.isDestroyed() && desktop.isVisible() && !desktop.isMinimized();
  const sendSnapshotNotice = () => {
    if (isShowing())
      desktop.webContents.send("falcon:snapshot-changed", store.revision);
  };
  const unsubscribe = store.onChange(() => {
    if (snapshotNotice || !isShowing()) return;
    snapshotNotice = setTimeout(() => {
      snapshotNotice = undefined;
      sendSnapshotNotice();
    }, 150);
  });
  desktop.on("show", sendSnapshotNotice);
  desktop.on("restore", sendSnapshotNotice);
  desktop.once("closed", () => {
    clearTimeout(snapshotNotice);
    unsubscribe();
  });
  window.on("close", (event) => {
    if (!quitting && tray) {
      event.preventDefault();
      window?.hide();
    }
  });
  const sendWindowState = () =>
    window?.webContents.send("falcon:window-state", window.isMaximized());
  window.on("maximize", sendWindowState);
  window.on("unmaximize", sendWindowState);
  window.once("ready-to-show", () => {
    if (
      tray &&
      process.argv.includes(startupArgs[0]) &&
      store.settings().step >= ONBOARDING_COMPLETE
    ) return;
    window?.maximize();
    present();
  });
  try {
    tray = new Tray(nativeImage.createFromPath(join(assets, "tray.png")));
    tray.on("click", present);
    tray.on("double-click", present);
  } catch {
    store.event("The system tray is unavailable.", true);
  }
  await window.loadFile(join(project, "dist", "renderer", "index.html"));
  engine.start();
  background = setInterval(() => void maintain(), 4000);
  if (!testRoot) {
    void detectConnections();
    void checkBrowser();
  }
  void maintain();
}

if (!primary) app.quit();
else {
  app.on("second-instance", present);
  app.on("activate", present);
  app.on("before-quit", () => {
    quitting = true;
    clearInterval(background);
    engine?.stop();
    tray?.destroy();
  });
  app.on("window-all-closed", () => app.quit());
  void app
    .whenReady()
    .then(initialize)
    .catch((error) => {
      dialog.showErrorBox("Falcon could not start", String(error));
      app.quit();
    });
}
