import cors from 'cors';
import express from 'express';
import { exec, execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import pdfToPrinter from 'pdf-to-printer';
import {
  buildPrintablePdf,
  splitPdfForManualDuplex,
} from './pdfPrintTransform.js';
import {
  clearPrintLogs,
  getDefaultDataDir,
  getPrintLogsAndStats,
  recordPrintJob,
} from './printLogger.js';
import { listWiaScanners, scanWithWia } from './scannerBridge.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const A4_WIDTH_PT = (210 * 72) / 25.4;
const A4_HEIGHT_PT = (297 * 72) / 25.4;

function resolveSumatraPdfPath() {
  if (process.resourcesPath) {
    return path.join(
      process.resourcesPath,
      'app.asar.unpacked',
      'node_modules',
      'pdf-to-printer',
      'dist',
      'SumatraPDF-3.4.6-32.exe'
    );
  }
  return path.join(
    __dirname,
    'node_modules',
    'pdf-to-printer',
    'dist',
    'SumatraPDF-3.4.6-32.exe'
  );
}

async function getExecutableSumatraPath() {
  const candidate = resolveSumatraPdfPath();
  try {
    await fs.access(candidate);
    return candidate;
  } catch {
    return undefined;
  }
}

function openFileInSystemDefault(filePath) {
  return new Promise((resolve, reject) => {
    const platform = process.platform;
    let command;
    if (platform === 'win32') {
      command = `start "" "${filePath}"`;
    } else if (platform === 'darwin') {
      command = `open "${filePath}"`;
    } else {
      command = `xdg-open "${filePath}"`;
    }

    exec(command, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

export function openWindowsPrinterProperties(printerName) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(new Error('Printer Properties dialog is only supported on Windows.'));
      return;
    }

    const args = ['printui.dll,PrintUIEntry', '/e'];
    if (printerName && typeof printerName === 'string' && printerName.trim()) {
      args.push('/n', printerName.trim());
    }

    execFile('rundll32.exe', args, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve({ success: true });
    });
  });
}

function decodeBase64Payload(base64Input) {
  if (!base64Input || typeof base64Input !== 'string') {
    const err = new Error('Missing or invalid base64 file payload.');
    err.statusCode = 400;
    throw err;
  }
  const stripped = base64Input.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    const err = new Error('Decoded file buffer is empty.');
    err.statusCode = 400;
    throw err;
  }
  return buffer;
}

async function convertImageBytesToPdf(imageBuffer, mimeOrExt = 'png', orientation = 'portrait') {
  const pdfDoc = await PDFDocument.create();
  const isJpg = /jpe?g/i.test(mimeOrExt);
  const embedded = isJpg
    ? await pdfDoc.embedJpg(imageBuffer)
    : await pdfDoc.embedPng(imageBuffer);

  const isLandscape =
    orientation === 'landscape' ||
    (orientation === 'auto' && embedded.width > embedded.height);

  const pageW = isLandscape ? A4_HEIGHT_PT : A4_WIDTH_PT;
  const pageH = isLandscape ? A4_WIDTH_PT : A4_HEIGHT_PT;
  const page = pdfDoc.addPage([pageW, pageH]);

  const marginPt = (10 * 72) / 25.4;
  const availW = pageW - 2 * marginPt;
  const availH = pageH - 2 * marginPt;
  const imgRatio = embedded.width / embedded.height;
  const boxRatio = availW / availH;

  let drawW;
  let drawH;
  if (imgRatio > boxRatio) {
    drawW = availW;
    drawH = availW / imgRatio;
  } else {
    drawH = availH;
    drawW = availH * imgRatio;
  }

  page.drawImage(embedded, {
    x: marginPt + (availW - drawW) / 2,
    y: marginPt + (availH - drawH) / 2,
    width: drawW,
    height: drawH,
  });

  const saved = await pdfDoc.save();
  return Buffer.from(saved);
}

export async function listInstalledPrinters() {
  const [printers, defaultPrinter] = await Promise.all([
    pdfToPrinter.getPrinters(),
    pdfToPrinter.getDefaultPrinter().catch(() => null),
  ]);

  return {
    printers: Array.isArray(printers) ? printers : [],
    defaultPrinter: defaultPrinter?.name || defaultPrinter?.deviceId || null,
  };
}

export async function generatePrintPreview({
  filePath,
  fileBuffer,
  fileName = 'Document.pdf',
  fileType = 'pdf',
  printOptions = {},
}) {
  let rawBuffer = fileBuffer;
  if (!rawBuffer && filePath) {
    rawBuffer = await fs.readFile(filePath);
  }
  if (!rawBuffer) {
    throw new Error('No document available for print preview.');
  }

  let basePdfBuffer = rawBuffer;
  if (fileType === 'image') {
    const ext = path.extname(fileName).toLowerCase() || 'png';
    basePdfBuffer = await convertImageBytesToPdf(
      rawBuffer,
      ext,
      printOptions.orientation || 'auto'
    );
  }

  return buildPrintablePdf(basePdfBuffer, printOptions);
}

/**
 * Executes a silent print job with full Adobe-style handling options and
 * records the job in persistent print logs.
 */
export async function executeDirectPrint({
  filePath,
  fileBuffer,
  fileName = 'Document.pdf',
  fileType = 'pdf',
  source = 'desktop-app',
  printer,
  copies = 1,
  scale = 'fit',
  scaleMode,
  orientation = 'auto',
  monochrome = false,
  pages,
  pagesMode = 'all',
  currentPage = 1,
  pagesRange,
  subset = 'all',
  reversePages = false,
  handlingMode = 'size',
  customScale = 100,
  paperSize = 'A4',
  choosePaperByPdfSize = false,
  posterScale = 150,
  posterOverlapMm = 6,
  posterCutMarks = true,
  multiplePerSheet = 4,
  multipleCols = 2,
  multipleRows = 2,
  multipleOrder = 'horizontal',
  multipleBorder = false,
  bookletSubset = 'both',
  bookletBinding = 'left',
  duplexEnabled = false,
  duplexMode = 'manual',
  duplexFlip = 'long',
  duplexPhase = 'front',
  skipTransform = false,
  dataDir = getDefaultDataDir(),
  onPrintRecorded,
}) {
  let tempFilePath = null;

  try {
    let targetPdfBuffer = fileBuffer;
    if (!targetPdfBuffer && filePath) {
      targetPdfBuffer = await fs.readFile(filePath);
    }
    if (!targetPdfBuffer) {
      throw new Error('No file buffer or path provided for printing.');
    }

    if (fileType === 'image') {
      const ext = path.extname(fileName).toLowerCase() || 'png';
      targetPdfBuffer = await convertImageBytesToPdf(targetPdfBuffer, ext, orientation);
    }

    const resolvedScaleMode = scaleMode || scale || 'fit';
    let finalBuffer = targetPdfBuffer;
    let printedDocPages = 1;

    if (!skipTransform) {
      const transformed = await buildPrintablePdf(targetPdfBuffer, {
        pagesMode: pagesRange || pages ? 'range' : pagesMode,
        currentPage,
        pagesRange: pagesRange || pages || '',
        subset,
        reversePages,
        handlingMode,
        scaleMode: resolvedScaleMode,
        customScale,
        paperSize,
        orientation,
        choosePaperByPdfSize,
        posterScale,
        posterOverlapMm,
        posterCutMarks,
        multiplePerSheet,
        multipleCols,
        multipleRows,
        multipleOrder,
        multipleBorder,
        bookletSubset,
        bookletBinding,
      });
      finalBuffer = transformed.pdfBuffer;
      printedDocPages = transformed.pageCount;
    } else {
      const parsed = await PDFDocument.load(finalBuffer, { ignoreEncryption: true });
      printedDocPages = Math.max(1, parsed.getPageCount());
    }

    let manualDuplexInfo = null;
    if (duplexEnabled && duplexMode === 'manual' && !skipTransform && printedDocPages > 1) {
      const split = await splitPdfForManualDuplex(finalBuffer, duplexFlip);
      if (duplexPhase === 'back') {
        finalBuffer = split.backBuffer;
        printedDocPages = split.backPageCount;
      } else {
        finalBuffer = split.frontBuffer;
        printedDocPages = split.frontPageCount;
        if (split.backPageCount > 0) {
          manualDuplexInfo = {
            manualDuplexPending: true,
            backPdfBase64: split.backBuffer.toString('base64'),
            backPageCount: split.backPageCount,
            duplexFlip,
          };
        }
      }
    }

    tempFilePath = path.join(
      os.tmpdir(),
      `ShopToolsHub-Print-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.pdf`
    );
    await fs.writeFile(tempFilePath, finalBuffer);

    const parsedCopies = Math.min(99, Math.max(1, Math.round(Number(copies) || 1)));
    const sumatraPdfPath = await getExecutableSumatraPath();

    // Since buildPrintablePdf already baked exact scaling, orientation & borders,
    // send with noscale so SumatraPDF doesn't re-shrink our transformed layout.
    const printOpts = {
      silent: true,
      scale: skipTransform && (scale === 'fit' || scale === 'shrink') ? scale : 'noscale',
      copies: parsedCopies,
      monochrome: Boolean(monochrome),
    };

    if (duplexEnabled && duplexMode === 'auto') {
      printOpts.side = duplexFlip === 'short' ? 'duplexshort' : 'duplexlong';
    }

    if (sumatraPdfPath) {
      printOpts.sumatraPdfPath = sumatraPdfPath;
    }

    if (typeof printer === 'string' && printer.trim()) {
      printOpts.printer = printer.trim();
    }

    await pdfToPrinter.print(tempFilePath, printOpts);

    let resolvedPrinter = printOpts.printer;
    if (!resolvedPrinter) {
      const def = await pdfToPrinter.getDefaultPrinter().catch(() => null);
      resolvedPrinter = def?.name || def?.deviceId || 'Default Printer';
    }

    const logEntry = await recordPrintJob(
      {
        fileName: manualDuplexInfo
          ? `${fileName} (Fronts)`
          : duplexEnabled && duplexMode === 'manual' && duplexPhase === 'back'
            ? `${fileName} (Backs)`
            : fileName,
        fileType,
        source,
        printer: resolvedPrinter,
        docPages: printedDocPages,
        pagesRange: '',
        copies: parsedCopies,
        scale: resolvedScaleMode,
        monochrome: Boolean(monochrome),
      },
      dataDir
    );

    if (typeof onPrintRecorded === 'function') {
      onPrintRecorded(logEntry);
    }

    return {
      success: true,
      logEntry,
      printer: resolvedPrinter,
      copies: parsedCopies,
      scale: resolvedScaleMode,
      ...(manualDuplexInfo || {}),
    };
  } finally {
    if (tempFilePath) {
      await fs.unlink(tempFilePath).catch(() => {});
    }
  }
}

export function startBridgeServer({
  port = 9100,
  dataDir = getDefaultDataDir(),
  onOpenFileInApp,
  onPrintRecorded,
} = {}) {
  const app = express();
  app.use((req, res, next) => {
    if (req.headers['access-control-request-private-network']) {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    next();
  });
  app.use(cors());
  app.use(express.json({ limit: '100mb' }));

  const sseClients = new Set();

  async function broadcastPrintLogs() {
    if (sseClients.size === 0) return;
    try {
      const payload = await getPrintLogsAndStats(dataDir);
      const serialized = `event: print-logs\ndata: ${JSON.stringify(payload)}\n\n`;
      for (const client of sseClients) {
        client.write(serialized);
      }
    } catch (error) {
      console.error('Failed to broadcast print logs:', error);
    }
  }

  app.get('/status', (_req, res) => {
    res.json({
      status: 'online',
      service: 'ShopToolsHub Print Studio',
      appMode: typeof onOpenFileInApp === 'function' ? 'desktop-app' : 'headless',
      directPrint: true,
      tracking: true,
    });
  });

  app.get('/printers', async (_req, res) => {
    try {
      const result = await listInstalledPrinters();
      return res.json(result);
    } catch (error) {
      console.error('Failed to list printers:', error);
      return res.status(500).json({
        printers: [],
        defaultPrinter: null,
        error: error instanceof Error ? error.message : 'Unable to query printers',
      });
    }
  });

  app.get('/scanners', async (_req, res) => {
    try {
      const scanners = await listWiaScanners();
      return res.json({ scanners });
    } catch (error) {
      console.error('Failed to list scanners:', error);
      return res.status(500).json({
        scanners: [],
        error: error instanceof Error ? error.message : 'Unable to query scanners',
      });
    }
  });

  app.post('/scan', async (req, res) => {
    try {
      const { deviceId, dpi = 200, colorMode = 'color', useDialog = false } = req.body ?? {};
      const scanResult = await scanWithWia({ deviceId, dpi, colorMode, useDialog });
      return res.json({
        success: true,
        ...scanResult,
      });
    } catch (error) {
      console.error('Scan failed:', error);
      return res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Scanner failed',
      });
    }
  });

  app.post('/printer-properties', async (req, res) => {
    try {
      const { printer } = req.body ?? {};
      await openWindowsPrinterProperties(printer);
      return res.json({ success: true });
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Unable to open printer properties',
      });
    }
  });

  app.post('/print-preview', async (req, res) => {
    try {
      const { pdfBase64, fileBase64, fileName, fileType = 'pdf', options = {} } = req.body ?? {};
      const payloadBuffer = decodeBase64Payload(fileBase64 || pdfBase64);
      const preview = await generatePrintPreview({
        fileBuffer: payloadBuffer,
        fileName: fileName || 'Preview.pdf',
        fileType: fileType === 'image' ? 'image' : 'pdf',
        printOptions: options,
      });

      return res.json({
        success: true,
        pdfBase64: preview.pdfBuffer.toString('base64'),
        pageCount: preview.pageCount,
        paperLabel: preview.paperLabel,
        effectiveScalePercent: preview.effectiveScalePercent,
      });
    } catch (error) {
      const statusCode = error?.statusCode || 500;
      return res.status(statusCode).json({
        success: false,
        error: error instanceof Error ? error.message : 'Preview generation failed',
      });
    }
  });

  app.get('/print-logs', async (_req, res) => {
    try {
      const payload = await getPrintLogsAndStats(dataDir);
      return res.json(payload);
    } catch (error) {
      console.error('Failed to read print logs:', error);
      return res.status(500).json({
        logs: [],
        stats: null,
        error: error instanceof Error ? error.message : 'Unable to load print logs',
      });
    }
  });

  app.get('/print-logs/stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);

    try {
      const payload = await getPrintLogsAndStats(dataDir);
      res.write(`event: print-logs\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // ignore initial snapshot error
    }

    const heartbeat = setInterval(() => {
      res.write(': keep-alive\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  app.delete('/print-logs', async (_req, res) => {
    try {
      const result = await clearPrintLogs(dataDir);
      await broadcastPrintLogs();
      if (typeof onPrintRecorded === 'function') {
        onPrintRecorded(null);
      }
      return res.json(result);
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Unable to clear print logs',
      });
    }
  });

  app.post('/print-direct', async (req, res) => {
    try {
      const {
        pdfBase64,
        fileBase64,
        fileName,
        fileType = 'pdf',
        side,
        source = 'web-app',
        ...restOptions
      } = req.body ?? {};

      const payloadBuffer = decodeBase64Payload(fileBase64 || pdfBase64);
      const sanitizedSide =
        typeof side === 'string' && side.trim()
          ? side.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
          : '';

      const resolvedName =
        fileName ||
        (sanitizedSide
          ? `ShopToolsHub-Duplex-${sanitizedSide}.pdf`
          : 'ShopToolsHub-Document.pdf');

      const result = await executeDirectPrint({
        ...restOptions,
        fileBuffer: payloadBuffer,
        fileName: resolvedName,
        fileType: fileType === 'image' ? 'image' : 'pdf',
        source,
        dataDir,
        onPrintRecorded: (entry) => {
          broadcastPrintLogs();
          if (typeof onPrintRecorded === 'function') {
            onPrintRecorded(entry);
          }
        },
      });

      return res.json(result);
    } catch (error) {
      console.error('Direct print failed:', error);
      const statusCode = error?.statusCode || 500;
      return res.status(statusCode).json({
        success: false,
        error: error instanceof Error ? error.message : 'Direct print failed',
      });
    }
  });

  async function handleOpenInApp(req, res) {
    try {
      const { pdfBase64, fileBase64, side, fileName } = req.body ?? {};
      const buffer = decodeBase64Payload(fileBase64 || pdfBase64);

      const sanitizedSide =
        typeof side === 'string' && side.trim()
          ? side.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
          : 'DOCUMENT';

      const targetName =
        typeof fileName === 'string' && fileName.trim()
          ? fileName.trim()
          : `ShopToolsHub-Duplex-${sanitizedSide}-${Date.now()}.pdf`;

      const filePath = path.join(os.tmpdir(), targetName);
      await fs.writeFile(filePath, buffer);

      if (typeof onOpenFileInApp === 'function') {
        await onOpenFileInApp({ filePath, fileName: targetName, source: 'web-app' });
      } else {
        await openFileInSystemDefault(filePath);
      }

      return res.json({
        success: true,
        filePath,
        fileName: targetName,
      });
    } catch (error) {
      console.error('Failed to open PDF in app:', error);
      const statusCode = error?.statusCode || 500;
      return res.status(statusCode).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
      });
    }
  }

  app.post('/open-in-app', handleOpenInApp);
  app.post('/open-in-adobe', handleOpenInApp);

  return new Promise((resolve, reject) => {
    const server = app.listen(port, () => {
      console.log(`ShopToolsHub Print Bridge listening on http://localhost:${port}`);
      resolve({
        app,
        server,
        notifyPrintLogsUpdated: broadcastPrintLogs,
        close: () =>
          new Promise((resClose) => {
            for (const client of sseClients) {
              client.end();
            }
            sseClients.clear();
            server.close(() => resClose());
          }),
      });
    });
    server.on('error', reject);
  });
}
