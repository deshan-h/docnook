import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const MAX_LOG_ENTRIES = 5000;

export function getDefaultDataDir() {
  return path.join(os.homedir(), '.shoptoolshub');
}

export function getLogsFilePath(dataDir = getDefaultDataDir()) {
  return path.join(dataDir, 'print-logs.json');
}

/**
 * Counts how many pages are matched by a page-range string like "1-3, 5".
 */
export function countPagesInRange(totalDocPages, pagesRange) {
  const docPages = Math.max(1, Number(totalDocPages) || 1);
  if (!pagesRange || typeof pagesRange !== 'string' || !pagesRange.trim()) {
    return docPages;
  }

  const selected = new Set();
  const parts = pagesRange.split(',');

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;

    if (part.includes('-')) {
      const [startRaw, endRaw] = part.split('-').map((s) => Number(s.trim()));
      if (Number.isInteger(startRaw) && Number.isInteger(endRaw)) {
        const start = Math.max(1, Math.min(startRaw, endRaw));
        const end = Math.min(docPages, Math.max(startRaw, endRaw));
        for (let p = start; p <= end; p += 1) {
          selected.add(p);
        }
      }
    } else {
      const single = Number(part);
      if (Number.isInteger(single) && single >= 1 && single <= docPages) {
        selected.add(single);
      }
    }
  }

  return selected.size > 0 ? selected.size : docPages;
}

export async function loadPrintLogs(dataDir = getDefaultDataDir()) {
  const filePath = getLogsFilePath(dataDir);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return [];
    }
    console.error('Failed to read print logs:', error);
    return [];
  }
}

async function savePrintLogs(logs, dataDir = getDefaultDataDir()) {
  await fs.mkdir(dataDir, { recursive: true });
  const filePath = getLogsFilePath(dataDir);
  const tempPath = `${filePath}.${Date.now()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(logs, null, 2), 'utf8');
  await fs.rename(tempPath, filePath);
}

export async function recordPrintJob(
  {
    fileName = 'Untitled Document',
    fileType = 'pdf',
    source = 'desktop-app',
    printer = 'Default Printer',
    docPages = 1,
    pagesRange = '',
    copies = 1,
    scale = 'noscale',
    monochrome = false,
  },
  dataDir = getDefaultDataDir()
) {
  const logs = await loadPrintLogs(dataDir);
  const safeCopies = Math.max(1, Math.round(Number(copies) || 1));
  const printedPagesPerCopy = countPagesInRange(docPages, pagesRange);
  const totalPages = printedPagesPerCopy * safeCopies;

  const entry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    fileName: String(fileName || 'Untitled Document'),
    fileType: fileType === 'image' ? 'image' : 'pdf',
    source: source === 'web-app' ? 'web-app' : 'desktop-app',
    printer: String(printer || 'Default Printer'),
    docPages: Math.max(1, Number(docPages) || 1),
    printedPagesPerCopy,
    copies: safeCopies,
    totalPages,
    scale: String(scale || 'noscale'),
    monochrome: Boolean(monochrome),
  };

  const nextLogs = [entry, ...logs].slice(0, MAX_LOG_ENTRIES);
  await savePrintLogs(nextLogs, dataDir);
  return entry;
}

export function computePrintStats(logs) {
  const todayKey = new Date().toISOString().slice(0, 10);

  const stats = {
    totalJobs: logs.length,
    totalPagesPrinted: 0,
    todayJobs: 0,
    todayPagesPrinted: 0,
    pdfJobs: 0,
    pdfPagesPrinted: 0,
    imageJobs: 0,
    imagePagesPrinted: 0,
    webAppJobs: 0,
    webAppPagesPrinted: 0,
    desktopAppJobs: 0,
    desktopAppPagesPrinted: 0,
    byPrinter: {},
  };

  for (const entry of logs) {
    const pages = Number(entry.totalPages) || 0;
    stats.totalPagesPrinted += pages;

    if (typeof entry.timestamp === 'string' && entry.timestamp.slice(0, 10) === todayKey) {
      stats.todayJobs += 1;
      stats.todayPagesPrinted += pages;
    }

    if (entry.fileType === 'image') {
      stats.imageJobs += 1;
      stats.imagePagesPrinted += pages;
    } else {
      stats.pdfJobs += 1;
      stats.pdfPagesPrinted += pages;
    }

    if (entry.source === 'web-app') {
      stats.webAppJobs += 1;
      stats.webAppPagesPrinted += pages;
    } else {
      stats.desktopAppJobs += 1;
      stats.desktopAppPagesPrinted += pages;
    }

    const printerName = entry.printer || 'Default Printer';
    if (!stats.byPrinter[printerName]) {
      stats.byPrinter[printerName] = { jobs: 0, totalPages: 0 };
    }
    stats.byPrinter[printerName].jobs += 1;
    stats.byPrinter[printerName].totalPages += pages;
  }

  return stats;
}

export async function getPrintLogsAndStats(dataDir = getDefaultDataDir()) {
  const logs = await loadPrintLogs(dataDir);
  return {
    logs,
    stats: computePrintStats(logs),
  };
}

export async function clearPrintLogs(dataDir = getDefaultDataDir()) {
  await savePrintLogs([], dataDir);
  return { success: true };
}
