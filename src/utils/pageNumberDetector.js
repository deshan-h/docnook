/**
 * Detects printed/scanned page numbers in image headers and footers using Tesseract OCR
 * so pages uploaded out of order can be sorted automatically in the browser.
 */

const STRIP_RATIO = 0.22;
const TARGET_STRIP_WIDTH = 1200;

function loadImageElement(srcUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image for page detection'));
    img.src = srcUrl;
  });
}

function renderZoneStripCanvas(img, rotationDeg, zone) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const rot = ((Number(rotationDeg) || 0) % 360 + 360) % 360;
  const swap = rot === 90 || rot === 270;

  const orientedW = swap ? srcH : srcW;
  const orientedH = swap ? srcW : srcH;

  // Render full rotated image at normalized width so crop math stays uniform
  const scale = Math.min(1.5, TARGET_STRIP_WIDTH / Math.max(1, orientedW));
  const fullW = Math.max(100, Math.round(orientedW * scale));
  const fullH = Math.max(100, Math.round(orientedH * scale));

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = fullW;
  fullCanvas.height = fullH;
  const fullCtx = fullCanvas.getContext('2d');
  fullCtx.fillStyle = '#ffffff';
  fullCtx.fillRect(0, 0, fullW, fullH);
  fullCtx.translate(fullW / 2, fullH / 2);
  fullCtx.rotate((rot * Math.PI) / 180);
  fullCtx.drawImage(
    img,
    -(srcW * scale) / 2,
    -(srcH * scale) / 2,
    srcW * scale,
    srcH * scale
  );

  const stripH = Math.max(48, Math.round(fullH * STRIP_RATIO));
  const sourceY = zone === 'top' ? 0 : Math.max(0, fullH - stripH);

  const stripCanvas = document.createElement('canvas');
  stripCanvas.width = fullW;
  stripCanvas.height = stripH;
  const stripCtx = stripCanvas.getContext('2d');
  stripCtx.fillStyle = '#ffffff';
  stripCtx.fillRect(0, 0, fullW, stripH);
  stripCtx.filter = 'grayscale(100%) contrast(1.45) brightness(1.06)';
  stripCtx.drawImage(
    fullCanvas,
    0,
    sourceY,
    fullW,
    stripH,
    0,
    0,
    fullW,
    stripH
  );
  stripCtx.filter = 'none';

  return stripCanvas;
}

function isLikelyYearOrNoise(num, contextLine) {
  if (!Number.isInteger(num) || num < 1 || num > 999) return true;
  if (/\b(?:words?|marks?|pts?|points?|%|mm|cm|px|dpi|am|pm)\b/i.test(contextLine)) {
    // Allow explicit "Page X" even if other words exist, otherwise skip mark/word-count lines
    if (!/\b(?:page|pg|p\.?)\s*\d+/i.test(contextLine)) {
      return true;
    }
  }
  return false;
}

export function extractPageNumberFromText(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;

  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let best = null;

  const consider = (pageNumber, score, rawMatch) => {
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 999) return;
    if (!best || score > best.score) {
      best = { pageNumber, score, rawMatch };
    }
  };

  for (const line of lines) {
    // Skip full dates like 12/05/2026 or 2026-12-13
    if (/\b\d{1,4}[/-]\d{1,2}[/-]\d{2,4}\b/.test(line)) {
      continue;
    }

    // 1. Explicit label: "Page 4", "Pg. 12", "P.No 3", "P 8"
    const explicitMatch = line.match(
      /(?:^|\b)(?:page|pg|p\.?\s*no\.?|p)\s*[:.#-]?\s*(\d{1,3})\b/i
    );
    if (explicitMatch) {
      consider(Number(explicitMatch[1]), 100, explicitMatch[0]);
      continue;
    }

    // 2. Fraction: "3 / 12", "3 of 12"
    const fractionMatch = line.match(/(?:^|\s)(\d{1,3})\s*(?:\/|of)\s*(\d{1,3})(?:\s|$)/i);
    if (fractionMatch) {
      const current = Number(fractionMatch[1]);
      const total = Number(fractionMatch[2]);
      if (current >= 1 && total >= current && total <= 999) {
        consider(current, 95, fractionMatch[0].trim());
        continue;
      }
    }

    // 3. Decorated standalone number line: "- 4 -", "(4)", "[4]", "| 4 |"
    const decoratedMatch = line.match(/^[-—–~|[\]()\s]*(\d{1,3})[-—–~|[\]()\s.]*$/);
    if (decoratedMatch) {
      const n = Number(decoratedMatch[1]);
      const hasDecor = /[-—–~|[\]()]/.test(line);
      consider(n, hasDecor ? 86 : 82, line);
      continue;
    }

    // 4. Short header/footer line starting or ending with a standalone page number
    const words = line.split(/\s+/);
    if (words.length <= 7 && !isLikelyYearOrNoise(1, line)) {
      const edgeMatch =
        line.match(/(?:^|\s)(\d{1,3})$/) || line.match(/^(\d{1,3})(?:\s|$)/);
      if (edgeMatch) {
        const n = Number(edgeMatch[1]);
        if (!isLikelyYearOrNoise(n, line)) {
          consider(n, 60, line);
        }
      }
    }
  }

  return best;
}

export async function detectPageNumbersForItems(items, { onProgress, signal } = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    return new Map();
  }

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  const results = new Map();

  try {
    for (let i = 0; i < items.length; i += 1) {
      if (signal?.aborted) break;

      const item = items[i];
      onProgress?.({ current: i + 1, total: items.length, name: item.name });

      const source = item.file || item.previewUrl;
      const objectUrl = source instanceof Blob ? URL.createObjectURL(source) : null;
      const srcUrl = objectUrl || source;

      try {
        const img = await loadImageElement(srcUrl);

        // Try bottom footer strip first (fastest and most common)
        const bottomCanvas = renderZoneStripCanvas(img, item.rotationDeg, 'bottom');
        const bottomRes = await worker.recognize(bottomCanvas);
        let match = extractPageNumberFromText(bottomRes?.data?.text || '');

        // Check top header strip if footer lacked a strong standalone/explicit match
        if (!match || match.score < 80) {
          const topCanvas = renderZoneStripCanvas(img, item.rotationDeg, 'top');
          const topRes = await worker.recognize(topCanvas);
          const topMatch = extractPageNumberFromText(topRes?.data?.text || '');
          if (topMatch && (!match || topMatch.score > match.score)) {
            match = topMatch;
          }
        }

        results.set(item.id, match ? match.pageNumber : null);
      } catch {
        results.set(item.id, null);
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      }
    }
  } finally {
    await worker.terminate().catch(() => {});
  }

  return results;
}

function renderSampleAtRotation(img, rotationDeg) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const rot = ((Number(rotationDeg) || 0) % 360 + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const targetW = 540;
  const scale = Math.min(1, targetW / Math.max(1, swap ? srcH : srcW));

  const outW = Math.max(80, Math.round((swap ? srcH : srcW) * scale));
  const outH = Math.max(80, Math.round((swap ? srcW : srcH) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.filter = 'grayscale(100%) contrast(1.3)';
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(
    img,
    -(srcW * scale) / 2,
    -(srcH * scale) / 2,
    srcW * scale,
    srcH * scale
  );
  ctx.filter = 'none';
  return canvas;
}

function scoreRecognizedText(res) {
  const conf = Number(res?.data?.confidence) || 0;
  const text = (res?.data?.text || '').replace(/[^a-zA-Z0-9]/g, '');
  if (text.length < 4) return conf * 0.25;
  return conf + Math.min(30, text.length * 0.4);
}

/**
 * Checks if images are sideways or upside-down using cached Tesseract OCR
 * and returns Map<itemId, suggestedRotationDeg>.
 */
export async function detectUprightRotationsForItems(
  items,
  { onProgress, signal } = {}
) {
  if (!Array.isArray(items) || items.length === 0) return new Map();

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  const suggestions = new Map();

  try {
    for (let i = 0; i < items.length; i += 1) {
      if (signal?.aborted) break;
      const item = items[i];
      onProgress?.({ current: i + 1, total: items.length, name: item.name });

      const baseRot = ((Number(item.rotationDeg) || 0) % 360 + 360) % 360;
      const source = item.file || item.previewUrl;
      const objectUrl = source instanceof Blob ? URL.createObjectURL(source) : null;
      const srcUrl = objectUrl || source;

      try {
        const img = await loadImageElement(srcUrl);
        const res0 = await worker.recognize(renderSampleAtRotation(img, baseRot));
        const alpha0 = (res0?.data?.text || '').replace(/[^a-zA-Z]/g, '').length;
        const conf0 = Number(res0?.data?.confidence) || 0;

        if (conf0 >= 70 && alpha0 >= 16) {
          suggestions.set(item.id, baseRot);
          continue;
        }

        let bestRot = baseRot;
        let bestScore = scoreRecognizedText(res0);

        for (const delta of [90, 180, 270]) {
          if (signal?.aborted) break;
          const candidateRot = (baseRot + delta) % 360;
          const res = await worker.recognize(renderSampleAtRotation(img, candidateRot));
          const s = scoreRecognizedText(res);
          if (s > bestScore + 6) {
            bestScore = s;
            bestRot = candidateRot;
          }
        }

        suggestions.set(item.id, bestRot);
      } catch {
        suggestions.set(item.id, baseRot);
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      }
    }
  } finally {
    await worker.terminate().catch(() => {});
  }

  return suggestions;
}
