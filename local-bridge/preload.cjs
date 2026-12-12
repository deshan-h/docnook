const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('desktopApi', {
  openFileDialog: () => ipcRenderer.invoke('dialog:openFile'),
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  getPrinters: () => ipcRenderer.invoke('printers:list'),
  openPrinterProperties: (printer) => ipcRenderer.invoke('printer:openProperties', printer),
  generatePrintPreview: (payload) => ipcRenderer.invoke('print:preview', payload),
  executePrint: (payload) => ipcRenderer.invoke('print:execute', payload),
  getBridgeInfo: () => ipcRenderer.invoke('app:getBridgeInfo'),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  onOpenDocument: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('open-document', listener);
    return () => ipcRenderer.removeListener('open-document', listener);
  },
});
