import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  Tray,
} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  executeDirectPrint,
  generatePrintPreview,
  listInstalledPrinters,
  openWindowsPrinterProperties,
  startBridgeServer,
} from './bridgeServer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRIDGE_PORT = Number(process.env.PORT) || 9100;
const SUPPORTED_EXTS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.bmp',
  '.gif',
]);

let mainWindow = null;
let tray = null;
let bridgeHandle = null;
let pendingOpenPayload = null;
app.isQuitting = false;

function createAppIcon(size = null) {
  const iconPath = path.join(__dirname, 'build', 'icon.png');
  const loaded = nativeImage.createFromPath(iconPath);
  if (!loaded.isEmpty()) {
    return size ? loaded.resize({ width: size, height: size }) : loaded;
  }
  return createTrayIcon();
}

function createTrayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      const inBorder = x === 0 || y === 0 || x === size - 1 || y === size - 1;
      const isGlyph =
        (x >= 4 && x <= 11 && y >= 3 && y <= 5) ||
        (x >= 3 && x <= 12 && y >= 6 && y <= 10) ||
        (x >= 5 && x <= 10 && y >= 11 && y <= 13);

      if (isGlyph) {
        // White glyph (BGRA in Electron bitmap on Windows)
        buf[idx] = 255;
        buf[idx + 1] = 255;
        buf[idx + 2] = 255;
        buf[idx + 3] = 255;
      } else if (inBorder) {
        // Darker indigo border (BGRA)
        buf[idx] = 163;
        buf[idx + 1] = 48;
        buf[idx + 2] = 55;
        buf[idx + 3] = 255;
      } else {
        // Indigo-600 fill (#4f46e5 -> BGRA: e5, 46, 4f)
        buf[idx] = 229;
        buf[idx + 1] = 70;
        buf[idx + 2] = 79;
        buf[idx + 3] = 255;
      }
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function extractSupportedFileFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith('-')) continue;
    const ext = path.extname(arg).toLowerCase();
    if (SUPPORTED_EXTS.has(ext)) {
      return arg;
    }
  }
  return null;
}

async function readSupportedFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const buffer = await fs.readFile(filePath);
  const fileName = path.basename(filePath);
  const isPdf = ext === '.pdf';

  const mimeMap = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.gif': 'image/gif',
  };

  return {
    filePath,
    fileName,
    fileType: isPdf ? 'pdf' : 'image',
    mimeType: mimeMap[ext] || 'application/octet-stream',
    bytes: new Uint8Array(buffer),
  };
}

function showMainWindow() {
  if (!mainWindow) {
    createMainWindow();
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

async function dispatchFileToWindow({ filePath, fileName, source = 'desktop-app' }) {
  try {
    const fileData = await readSupportedFile(filePath);
    const payload = { ...fileData, fileName: fileName || fileData.fileName, source };

    showMainWindow();

    if (mainWindow?.webContents.isLoading()) {
      pendingOpenPayload = payload;
    } else {
      mainWindow?.webContents.send('open-document', payload);
    }
  } catch (error) {
    console.error('Failed to dispatch file to window:', error);
  }
}

function getTitleBarOverlay() {
  const isDark = nativeTheme.shouldUseDarkColors;
  return {
    color: isDark ? '#0b1120' : '#ffffff',
    symbolColor: isDark ? '#f8fafc' : '#0f172a',
    height: 44,
  };
}

function createMainWindow({ show = true } = {}) {
  const icon = createAppIcon();
  nativeTheme.themeSource = 'system';

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    show,
    title: 'ShopToolsHub Print Studio',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f172a' : '#f8fafc',
    titleBarStyle: 'hidden',
    titleBarOverlay: getTitleBarOverlay(),
    icon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  nativeTheme.on('updated', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitleBarOverlay(getTitleBarOverlay());
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingOpenPayload) {
      mainWindow?.webContents.send('open-document', pendingOpenPayload);
      pendingOpenPayload = null;
    }
  });

  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createAppTray() {
  const icon = createAppIcon(16);
  tray = new Tray(icon);
  tray.setToolTip(`ShopToolsHub Print Studio (Bridge Port ${BRIDGE_PORT})`);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open ShopToolsHub Print Studio',
      click: () => showMainWindow(),
    },
    {
      label: `Local Bridge Online (Port ${BRIDGE_PORT})`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Quit Completely',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => showMainWindow());
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const filePath = extractSupportedFileFromArgv(argv);
    if (filePath) {
      dispatchFileToWindow({ filePath, source: 'desktop-app' });
    } else {
      showMainWindow();
    }
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (app.isReady()) {
      dispatchFileToWindow({ filePath, source: 'desktop-app' });
    } else {
      pendingOpenPayload = { filePath, source: 'desktop-app' };
    }
  });

  app.whenReady().then(async () => {
    const userDataDir = app.getPath('userData');
    const startInTray = process.argv.includes('--tray');

    if (app.isPackaged && process.platform === 'win32') {
      try {
        app.setLoginItemSettings({
          openAtLogin: true,
          args: ['--tray'],
        });
      } catch {
        // ignore login-item registration errors
      }
    }

    bridgeHandle = await startBridgeServer({
      port: BRIDGE_PORT,
      dataDir: userDataDir,
      onOpenFileInApp: async ({ filePath, fileName, source }) => {
        await dispatchFileToWindow({ filePath, fileName, source });
      },
    });

    createMainWindow({ show: !startInTray });
    createAppTray();

    const initialFile = extractSupportedFileFromArgv(process.argv);
    if (initialFile) {
      dispatchFileToWindow({ filePath: initialFile, source: 'desktop-app' });
    }
  });

  app.on('before-quit', async () => {
    app.isQuitting = true;
    if (bridgeHandle) {
      await bridgeHandle.close().catch(() => {});
    }
  });

  app.on('window-all-closed', (event) => {
    event.preventDefault();
  });
}

// IPC Handlers
ipcMain.handle('dialog:openFile', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open PDF or Image',
    properties: ['openFile'],
    filters: [
      {
        name: 'PDF & Images',
        extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'],
      },
      { name: 'PDF Documents', extensions: ['pdf'] },
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] },
    ],
  });

  if (result.canceled || !result.filePaths?.[0]) {
    return null;
  }

  return readSupportedFile(result.filePaths[0]);
});

ipcMain.handle('file:read', async (_event, filePath) => {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('Invalid file path');
  }
  return readSupportedFile(filePath);
});

ipcMain.handle('printers:list', async () => {
  return listInstalledPrinters();
});

ipcMain.handle('printer:openProperties', async (_event, printer) => {
  return openWindowsPrinterProperties(printer);
});

ipcMain.handle('print:preview', async (_event, payload) => {
  const { filePath, pngBase64, fileName, fileType, options } = payload ?? {};

  let fileBuffer = null;
  if (typeof pngBase64 === 'string' && pngBase64.length > 0) {
    const stripped = pngBase64.replace(/^data:[^;]+;base64,/, '');
    fileBuffer = Buffer.from(stripped, 'base64');
  }

  const preview = await generatePrintPreview({
    filePath: fileBuffer ? undefined : filePath,
    fileBuffer,
    fileName,
    fileType,
    printOptions: options || {},
  });

  return {
    pdfBytes: new Uint8Array(preview.pdfBuffer),
    pageCount: preview.pageCount,
    paperLabel: preview.paperLabel,
    effectiveScalePercent: preview.effectiveScalePercent,
  };
});

ipcMain.handle('print:execute', async (_event, payload) => {
  const {
    filePath,
    pngBase64,
    pdfBase64Override,
    fileName,
    fileType,
    ...restOptions
  } = payload ?? {};

  let fileBuffer = null;
  const rawB64 = pdfBase64Override || pngBase64;
  if (typeof rawB64 === 'string' && rawB64.length > 0) {
    const stripped = rawB64.replace(/^data:[^;]+;base64,/, '');
    fileBuffer = Buffer.from(stripped, 'base64');
  }

  const result = await executeDirectPrint({
    ...restOptions,
    filePath: fileBuffer ? undefined : filePath,
    fileBuffer,
    fileName,
    fileType: pdfBase64Override ? 'pdf' : fileType,
    source: 'desktop-app',
    dataDir: app.getPath('userData'),
    onPrintRecorded: () => {
      bridgeHandle?.notifyPrintLogsUpdated();
    },
  });

  return result;
});

ipcMain.handle('app:getBridgeInfo', async () => {
  return {
    port: BRIDGE_PORT,
    status: 'online',
  };
});
