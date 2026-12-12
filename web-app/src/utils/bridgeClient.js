import { BRIDGE_BASE_URL } from '../config/appLinks';
import { uint8ArrayToBase64 } from './pdfBuilder';

async function fetchWithTimeout(url, options = {}, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function checkBridgeStatus(timeoutMs = 2500) {
  try {
    const res = await fetchWithTimeout(
      `${BRIDGE_BASE_URL}/status`,
      { method: 'GET' },
      timeoutMs
    );
    if (!res.ok) return { online: false };
    const data = await res.json();
    return {
      online: data?.status === 'online',
      data,
    };
  } catch {
    return { online: false };
  }
}

export async function fetchBridgePrinters() {
  try {
    const res = await fetch(`${BRIDGE_BASE_URL}/printers`);
    if (!res.ok) return { printers: [], defaultPrinter: '' };
    const data = await res.json();
    return {
      printers: Array.isArray(data?.printers) ? data.printers : [],
      defaultPrinter: data?.defaultPrinter || '',
    };
  } catch {
    return { printers: [], defaultPrinter: '' };
  }
}

export async function fetchBridgeScanners() {
  try {
    const res = await fetch(`${BRIDGE_BASE_URL}/scanners`);
    if (!res.ok) return { scanners: [], error: null };
    const data = await res.json();
    return {
      scanners: Array.isArray(data?.scanners) ? data.scanners : [],
      error: data?.error || null,
    };
  } catch {
    return { scanners: [], error: null };
  }
}

export async function openPdfInDesktopApp({ pdfBytes, side, title, fileName }) {
  const pdfBase64 = uint8ArrayToBase64(pdfBytes);
  const res = await fetch(`${BRIDGE_BASE_URL}/open-in-app`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pdfBase64,
      side,
      title,
      fileName,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.error || 'Could not open PDF in ShopToolsHub Print Studio.');
  }
  return data;
}

export async function printDirectViaBridge(payload) {
  const res = await fetch(`${BRIDGE_BASE_URL}/print-direct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.error || 'Direct print failed.');
  }
  return data;
}

export async function openBridgePrinterProperties(printer) {
  await fetch(`${BRIDGE_BASE_URL}/printer-properties`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ printer }),
  }).catch(() => {});
}

export async function scanViaBridge({ deviceId, dpi, colorMode, useDialog = false }) {
  const res = await fetch(`${BRIDGE_BASE_URL}/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId, dpi, colorMode, useDialog }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.error || 'Scanner capture failed.');
  }
  return data;
}

export async function fetchBridgePrintLogs(timeoutMs = 2500) {
  try {
    const res = await fetchWithTimeout(
      `${BRIDGE_BASE_URL}/print-logs`,
      { method: 'GET' },
      timeoutMs
    );
    if (!res.ok) return { online: false, logs: [] };
    const data = await res.json();
    return {
      online: true,
      logs: Array.isArray(data?.logs) ? data.logs : [],
    };
  } catch {
    return { online: false, logs: [] };
  }
}

export async function clearBridgePrintLogs() {
  await fetch(`${BRIDGE_BASE_URL}/print-logs`, { method: 'DELETE' }).catch(() => {});
}

export function createBridgeLogStream() {
  if (typeof EventSource === 'undefined') return null;
  return new EventSource(`${BRIDGE_BASE_URL}/print-logs/stream`);
}
