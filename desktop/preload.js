// Gives the app (src/platform/files.web.ts) access to the karaoke folder on the PC.
const { contextBridge, ipcRenderer } = require('electron');

const sep = process.platform === 'win32' ? '\\' : '/';

contextBridge.exposeInMainWorld('ikfsDesktop', {
  pickFolder: (initial) => ipcRenderer.invoke('ikfs:pickFolder', initial),
  listFolder: (folder) => ipcRenderer.invoke('ikfs:listFolder', folder),
  exists: (p) => ipcRenderer.invoke('ikfs:exists', p),
  readFile: (p) => ipcRenderer.invoke('ikfs:readFile', p),
  writeFile: (p, data) => ipcRenderer.invoke('ikfs:writeFile', p, data),
  deleteFile: (p) => ipcRenderer.invoke('ikfs:deleteFile', p),
  ensureFolder: (folder, name) => ipcRenderer.invoke('ikfs:ensureFolder', folder, name),
  moveFile: (p, folder) => ipcRenderer.invoke('ikfs:moveFile', p, folder),
  fileSize: (p) => ipcRenderer.invoke('ikfs:fileSize', p),
  renameFile: (p, newName) => ipcRenderer.invoke('ikfs:renameFile', p, newName),
  cacheFolder: (parts) => ipcRenderer.invoke('ikfs:cacheFolder', parts),
  join: (folder, name) => (/[\\/]$/.test(folder) ? folder + name : folder + sep + name),
});
