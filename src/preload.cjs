const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "dev",
  Object.freeze({
    choose: () => ipcRenderer.invoke("dev:choose"),
    state: () => ipcRenderer.invoke("dev:state"),
    scan: () => ipcRenderer.invoke("dev:scan"),
    favorite: (id) => ipcRenderer.invoke("dev:favorite", id),
    open: (id, target) => ipcRenderer.invoke("dev:open", id, target),
    document: (id, name) => ipcRenderer.invoke("dev:document", id, name),
    context: (id) => ipcRenderer.invoke("dev:context", id),
    git: (id) => ipcRenderer.invoke("dev:git", id),
    start: (id, template) => ipcRenderer.invoke("dev:start", id, template),
    stop: (id) => ipcRenderer.invoke("dev:stop", id),
    port: (value) => ipcRenderer.invoke("dev:port", value),
  }),
);
