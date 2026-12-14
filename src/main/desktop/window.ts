import { BrowserWindow } from "electron";
import type { Store } from "../storage/store.js";

export function createWorkspaceWindow(
  icon: string,
  preload: string,
  store: Pick<Store, "revision" | "onChange">,
) {
  const desktop = new BrowserWindow({
    title: "Falcon",
    icon: icon,
    width: 1420,
    height: 920,
    minWidth: 760,
    minHeight: 540,
    show: false,
    backgroundColor: "#eceee3",
    // Falcon draws its own title strip and window buttons (macOS keeps its own).
    ...(process.platform !== "darwin" && { titleBarStyle: "hidden" as const }),
    webPreferences: {
      preload,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  desktop.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  desktop.webContents.on("will-navigate", (event) => event.preventDefault());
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
  return desktop;
}
