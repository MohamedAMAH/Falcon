const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("falconSetupPreview", {
  run: (command) => ipcRenderer.invoke("falcon-setup-preview:device", command),
  dropCv: (file) => {
    const path = webUtils.getPathForFile(file);
    if (!path) throw new Error("Choose a PDF from your computer.");
    return ipcRenderer.invoke("falcon-setup-preview:drop-cv", path);
  },
});
