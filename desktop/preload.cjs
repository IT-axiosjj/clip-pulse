const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("clipPulseDesktop", {
  isDesktop: true,
  platform: process.platform,
  openExportsFolder: () => ipcRenderer.invoke("desktop:open-exports-folder"),
  revealExportFile: (filename) => ipcRenderer.invoke("desktop:reveal-export-file", filename),
  openInBrowser: () => ipcRenderer.invoke("desktop:open-in-browser"),
  openVideoWindow: (url, title) => ipcRenderer.invoke("desktop:open-video-window", { url, title }),
});
