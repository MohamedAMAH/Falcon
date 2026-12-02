import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { DesktopApi } from "../shared/types.js";

const bridge: DesktopApi = {
  snapshot: () => ipcRenderer.invoke("falcon:snapshot"),
  run: (command) => ipcRenderer.invoke("falcon:run", command),
  setupSecret: (kind) => ipcRenderer.invoke("falcon:setup-secret", kind),
  connectionSecret: (id) => ipcRenderer.invoke("falcon:connection-secret", id),
  onCvSelected: (listener) => {
    const selected = () => listener();
    ipcRenderer.on("falcon:cv-selected", selected);
    return () => {
      ipcRenderer.removeListener("falcon:cv-selected", selected);
    };
  },
  dropCv: (file) => {
    const path = webUtils.getPathForFile(file);
    if (!path) throw new Error("Choose a PDF from your computer.");
    return ipcRenderer.invoke("falcon:drop-cv", path);
  },
  preview: (id, file) => ipcRenderer.invoke("falcon:preview", id, file),
};
contextBridge.exposeInMainWorld("falcon", bridge);
