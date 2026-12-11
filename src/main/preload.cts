import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { CvProgress, DesktopApi } from "../shared/types.js";

const bridge: DesktopApi = {
  snapshot: () => ipcRenderer.invoke("falcon:snapshot"),
  snapshotUpdate: (jobsVersion, revision) =>
    ipcRenderer.invoke("falcon:snapshot", jobsVersion, revision),
  onSnapshotChanged: (listener) => {
    const changed = (_event: unknown, revision: number) => listener(revision);
    ipcRenderer.on("falcon:snapshot-changed", changed);
    return () => {
      ipcRenderer.removeListener("falcon:snapshot-changed", changed);
    };
  },
  jobText: (id) => ipcRenderer.invoke("falcon:job-text", id),
  activityTaskGroups: () => ipcRenderer.invoke("falcon:activity-task-groups"),
  activityTasks: (group, page) =>
    ipcRenderer.invoke("falcon:activity-tasks", group, page),
  run: (command) => ipcRenderer.invoke("falcon:run", command),
  setupSecret: (kind) => ipcRenderer.invoke("falcon:setup-secret", kind),
  refreshApiModelCatalog: () => ipcRenderer.invoke("falcon:api-model-catalog"),
  connectionSecret: (id) => ipcRenderer.invoke("falcon:connection-secret", id),
  windowControl: (action) => ipcRenderer.invoke("falcon:window", action),
  onWindowState: (listener) => {
    const changed = (_event: unknown, maximized: boolean) =>
      listener(maximized);
    ipcRenderer.on("falcon:window-state", changed);
    return () => {
      ipcRenderer.removeListener("falcon:window-state", changed);
    };
  },
  onCvProgress: (listener) => {
    const progress = (_event: unknown, stage: CvProgress) => listener(stage);
    ipcRenderer.on("falcon:cv-progress", progress);
    return () => {
      ipcRenderer.removeListener("falcon:cv-progress", progress);
    };
  },
  dropCv: (file) => {
    const path = webUtils.getPathForFile(file);
    if (!path) throw new Error("Choose a PDF from your computer.");
    return ipcRenderer.invoke("falcon:drop-cv", path);
  },
  preview: (id, file) => ipcRenderer.invoke("falcon:preview", id, file),
  setupCvPdf: (layoutId, language) =>
    ipcRenderer.invoke("falcon:setup-cv-pdf", layoutId, language),
  profileCvPdf: (id, language) =>
    ipcRenderer.invoke("falcon:profile-cv-pdf", id, language),
};
contextBridge.exposeInMainWorld("falcon", bridge);
