// IKFS Karaoke for Windows. Serves the app's web build (desktop/app, made by
// `npx expo export --platform web`) in a window, gives it file access through
// preload.js, and updates itself from the latest GitHub release.
const { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { autoUpdater } = require('electron-updater');

const APP_DIR = path.join(__dirname, 'app');

// A secure custom scheme, so the page gets cross-origin isolation (needed by
// the SQLite database) and browser storage, like a real website.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

function serveApp() {
  protocol.handle('app', async (request) => {
    const { pathname } = new URL(request.url);
    let file = path.normalize(path.join(APP_DIR, decodeURIComponent(pathname)));
    if (!file.startsWith(APP_DIR)) return new Response('Not found', { status: 404 });
    try {
      if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
    } catch {
      file = path.join(APP_DIR, 'index.html'); // single-page app
    }
    const response = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(response.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    if (file.endsWith('.wasm')) headers.set('Content-Type', 'application/wasm');
    return new Response(response.body, { status: response.status, headers });
  });
}

function registerFileAccess() {
  ipcMain.handle('ikfs:pickFolder', async (_e, initial) => {
    const result = await dialog.showOpenDialog({
      title: 'Choose your karaoke folder',
      defaultPath: initial || undefined,
      properties: ['openDirectory'],
    });
    return result.canceled ? null : result.filePaths[0];
  });
  ipcMain.handle('ikfs:listFolder', async (_e, folder) => {
    const entries = await fs.readdir(folder, { withFileTypes: true });
    return entries.map((d) => ({ name: d.name, path: path.join(folder, d.name), isFolder: d.isDirectory() }));
  });
  ipcMain.handle('ikfs:exists', async (_e, p) => {
    try {
      await fs.access(p);
      return true;
    } catch {
      return false;
    }
  });
  ipcMain.handle('ikfs:ensureFolder', async (_e, folder, name) => {
    if (!name || /[\\/]/.test(name) || name === '.' || name === '..') throw new Error(`Not a valid folder name: ${name}`);
    const dir = path.join(folder, name);
    await fs.mkdir(dir, { recursive: true });
    return dir;
  });
  // Moves a file into another folder, keeping its name. Never overwrites.
  ipcMain.handle('ikfs:moveFile', async (_e, p, folder) => {
    const target = path.join(folder, path.basename(p));
    if (target === p) return p;
    try {
      await fs.access(target);
      throw new Error(`"${path.basename(p)}" is already in ${folder}.`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    try {
      await fs.rename(p, target);
    } catch (error) {
      if (error.code !== 'EXDEV') throw error;
      // Another drive: copy, then remove the original.
      await fs.copyFile(p, target, require('node:fs').constants.COPYFILE_EXCL);
      await fs.rm(p);
    }
    return target;
  });
  ipcMain.handle('ikfs:fileSize', async (_e, p) => {
    try {
      return (await fs.stat(p)).size;
    } catch {
      return null;
    }
  });
  ipcMain.handle('ikfs:readFile', async (_e, p) => new Uint8Array(await fs.readFile(p)));
  // Writes to a temporary file first and then swaps it in, so a failed write
  // never leaves a half-written song.
  ipcMain.handle('ikfs:writeFile', async (_e, p, data) => {
    await fs.mkdir(path.dirname(p), { recursive: true });
    const tmp = `${p}.ikfs-tmp`;
    await fs.writeFile(tmp, typeof data === 'string' ? data : Buffer.from(data));
    await fs.rename(tmp, p);
  });
  ipcMain.handle('ikfs:deleteFile', async (_e, p) => fs.rm(p, { force: true }));
  // Renames a file in its own folder. Refuses a name with a folder in it, and
  // never overwrites another file (a change of letter case only is allowed).
  ipcMain.handle('ikfs:renameFile', async (_e, p, newName) => {
    if (!newName || /[\\/]/.test(newName) || newName === '.' || newName === '..') {
      throw new Error(`Not a valid file name: ${newName}`);
    }
    const target = path.join(path.dirname(p), newName);
    if (target === p) return p;
    const sameFile = target.toLowerCase() === p.toLowerCase();
    if (!sameFile) {
      try {
        await fs.access(target);
        throw new Error(`A file named "${newName}" is already there.`);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    await fs.rename(p, target);
    return target;
  });
  ipcMain.handle('ikfs:cacheFolder', async (_e, parts) => {
    const dir = path.join(app.getPath('userData'), 'cache', ...parts);
    await fs.mkdir(dir, { recursive: true });
    return dir;
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    backgroundColor: '#0B0E13',
    title: 'IKFS Karaoke',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  // Links (e.g. GitHub) open in the normal browser, not inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadURL('app://ikfs/');
}

app.whenReady().then(() => {
  serveApp();
  registerFileAccess();
  createWindow();
  if (app.isPackaged) {
    // Downloads a newer build in the background and installs it on quit,
    // with a Windows notification when it's ready.
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  }
});

app.on('window-all-closed', () => app.quit());
