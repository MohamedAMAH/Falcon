// Opens the setup design preview in a desktop window.
// Build Falcon and start Vite (npm run build, then npx vite --port 5199).
//   npx electron scripts/setup-preview.cjs
const { app, BrowserWindow, ipcMain, shell } = require("electron");
const { mkdir } = require("node:fs/promises");
const { join } = require("node:path");

const url = new URL(
  process.env.FALCON_SETUP_PREVIEW ??
    "http://localhost:5199/setup-preview.html",
);
if (
  url.protocol !== "http:" ||
  !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
  url.username ||
  url.password
) {
  throw new Error("The setup preview requires a local Vite server.");
}

function isPreviewPage(address) {
  const target = new URL(address);
  return (
    target.origin === url.origin &&
    target.pathname === url.pathname &&
    target.search === url.search
  );
}

app.setName("Falcon setup preview");
app.whenReady().then(async () => {
  const root = join(app.getPath("userData"), "setup-preview-workspace");
  await mkdir(root, { recursive: true });
  const { Store } = await import("../dist/desktop/main/store.js");
  const { AttachmentDrafts } =
    await import("../dist/desktop/main/attachment-drafts.js");
  const store = new Store(join(root, "falcon.sqlite"));
  const attachmentDrafts = new AttachmentDrafts(store, root);
  let providers = {};
  const window = new BrowserWindow({
    title: "Falcon setup preview",
    icon: join(__dirname, "..", "assets", "icon.png"),
    width: 1420,
    height: 920,
    minWidth: 760,
    minHeight: 540,
    show: false,
    backgroundColor: "#eceee3",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      preload: join(__dirname, "setup-preview-preload.cjs"),
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => {
    if (!isPreviewPage(event.url)) event.preventDefault();
  });
  function requirePreviewFrame(event) {
    if (
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame ||
      !isPreviewPage(event.senderFrame.url)
    ) {
      throw new Error("The local setup preview window is required.");
    }
  }
  ipcMain.handle("falcon-setup-preview:drop-cv", async (event, path) => {
    requirePreviewFrame(event);
    const { importDocuments } =
      await import("../dist/desktop/main/documents.js");
    await importDocuments(store, root, [path], "cv");
  });
  ipcMain.handle("falcon-setup-preview:device", async (event, command) => {
    requirePreviewFrame(event);
    switch (command?.type) {
      case "detect": {
        const { detectProvider } =
          await import("../dist/desktop/main/subscription.js");
        const [codex, claude] = await Promise.all([
          detectProvider("codex"),
          detectProvider("claude"),
        ]);
        providers = { codex, claude };
        return providers;
      }
      case "detect-browser": {
        const { detectBrowser } =
          await import("../dist/desktop/main/browser.js");
        return detectBrowser();
      }
      case "provider-install": {
        if (command.provider !== "codex" && command.provider !== "claude")
          throw new Error("Unknown subscription provider.");
        const { PROVIDER_INSTALL_URLS } =
          await import("../dist/desktop/shared/types.js");
        return shell.openExternal(PROVIDER_INSTALL_URLS[command.provider]);
      }
      case "browser-download": {
        const { BROWSEROS_DOWNLOAD_URL } =
          await import("../dist/desktop/shared/types.js");
        return shell.openExternal(BROWSEROS_DOWNLOAD_URL);
      }
      case "document-snapshot":
        return {
          settings: store.settings(),
          setupDrafts: store.setupDrafts(),
          documents: store.documents(),
          ...attachmentDrafts.snapshot(),
        };
      case "setup-draft":
        store.saveSetupDraft(command.patch);
        return;
      case "settings": {
        const { provider } = command.patch;
        const { modelKeys } = await import("../dist/desktop/shared/types.js");
        const current = store.settings();
        if (
          (provider !== "codex" && provider !== "claude") ||
          providers[provider]?.signIn !== "subscription"
        ) {
          throw new Error("Sign in with a subscription to continue.");
        }
        const next = { ...current, provider, setupStarted: true };
        for (const key of modelKeys) {
          const model = command.patch[key]?.[provider];
          const previous = current[key][provider];
          if (
            typeof model !== "string" ||
            (model !== previous &&
              !providers[provider].models?.some((item) => item.id === model))
          ) {
            throw new Error("Choose an available model.");
          }
          next[key] = { ...current[key], [provider]: model };
        }
        store.set("settings", next);
        return;
      }
      case "import": {
        const { chooseDocuments } =
          await import("../dist/desktop/main/document-dialog.js");
        return chooseDocuments(
          window,
          store,
          root,
          command.kind,
          command.kind === "cv"
            ? () => window.webContents.send("falcon-setup-preview:cv-selected")
            : undefined,
        );
      }
      case "stage-attachment":
        return attachmentDrafts.pick(window, command.id);
      case "open-staged-attachment":
        return attachmentDrafts.open(command.id);
      case "edit-attachments":
        return attachmentDrafts.edit(command.changes);
      case "finish-documents": {
        const { cvSetupIssue } =
          await import("../dist/desktop/shared/setup-cv.js");
        return attachmentDrafts.save(root, command.changes, () => {
          const issue = cvSetupIssue(
            store.documents(),
            store.settings().profile,
            store.setupDrafts().cv,
          );
          if (issue) throw new Error(issue);
        });
      }
      case "extract": {
        const { extractResume } =
          await import("../dist/desktop/main/documents.js");
        return extractResume(
          store,
          root,
          command.id,
          command.language,
          undefined,
          true,
        );
      }
      case "translate": {
        const { translateResume } =
          await import("../dist/desktop/main/documents.js");
        return translateResume(store, undefined, root);
      }
      case "refresh-cv-format": {
        const { refreshCvFormat } =
          await import("../dist/desktop/main/documents.js");
        return refreshCvFormat(store, root);
      }
      case "save-master": {
        const { saveMaster } =
          await import("../dist/desktop/main/documents.js");
        return saveMaster(store, command.resume, command.approved);
      }
      case "open-file": {
        const { localFiles } = await import("../dist/desktop/main/paths.js");
        const error = await shell.openPath(
          localFiles(store, root, "originals", command.id),
        );
        if (error) throw new Error("The original PDF could not be opened.");
        return;
      }
      default:
        throw new Error("Unsupported setup action.");
    }
  });
  window.on("closed", () => store.db.close());
  window.once("ready-to-show", () => {
    window.maximize();
    window.show();
  });
  void window.loadURL(url.href);
});
app.on("window-all-closed", () => app.quit());
