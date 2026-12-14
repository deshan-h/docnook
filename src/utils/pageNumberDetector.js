/**
 * Multi-pass Tesseract OCR page-number and orientation detector.
 * Designed for photographed and scanned pages with varied margins,
 * light ink, shadows, Sinhala/non-Latin body text, and small corner numbers.
 */

function loadImageElement(srcUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image for page detection'));
    img.src = srcUrl;
  });
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/**
 * Gently evens out uneven lighting/shadows without clipping light grey ink to pure white.
 */
function normalizeStripSoft(ctx, w, h) {
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const total = w * h;
  const gray = new Uint8Array(total);

  let darkCount = 0;
  for (let i = 0; i < total; i += 1) {
    const p = i * 4;
    const l = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
    gray[i] = l;
    if (l < 95) darkCount += 1;
  }

  if (darkCount / total > 0.68) {
    for (let i = 0; i < total; i += 1) gray[i] = 255 - gray[i];
  }

  const stride = w + 1;
  const integral = new Float64Array(stride * (h + 1));
  for (let y = 1; y <= h; y += 1) {
    let rowSum = 0;
    const gRow = (y - 1) * w;
    const iRow = y * stride;
    const prevRow = (y - 1) * stride;
    for (let x = 1; x <= w; x += 1) {
      rowSum += gray[gRow + x - 1];
      integral[iRow + x] = integral[prevRow + x] + rowSum;
    }
  }

  const r = Math.max(12, Math.min(36, Math.round(Math.min(w, h) * 0.2)));
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      const sum =
        integral[(y1 + 1) * stride + (x1 + 1)] -
        integral[y0 * stride + (x1 + 1)] -
        integral[(y1 + 1) * stride + x0] +
        integral[y0 * stride + x0];
      const localBg = Math.max(60, sum / ((x1 - x0 + 1) * (y1 - y0 + 1)) + 16);
      const idx = y * w + x;
      // Preserve faint/thin digits cleanly without hard threshold erasure
      let val = (gray[idx] / localBg) * 252;
      val = (val - 140) * 1.28 + 140;
      const g = clampByte(val);
      const p = idx * 4;
      data[p] = g;
      data[p + 1] = g;
      data[p + 2] = g;
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function renderOrientedPageCanvas(img, rotationDeg, targetWidth = 1800) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const rot = ((Number(rotationDeg) || 0) % 360 + 360) % 360;
  const swap = rot === 90 || rot === 270;

  const orientedW = swap ? srcH : srcW;
  const orientedH = swap ? srcW : srcH;
  const scale = Math.min(2.4, Math.max(1, targetWidth / Math.max(1, orientedW)));
  const fullW = Math.max(120, Math.round(orientedW * scale));
  const fullH = Math.max(120, Math.round(orientedH * scale));

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = fullW;
  fullCanvas.height = fullH;
  const fullCtx = fullCanvas.getContext('2d');
  fullCtx.fillStyle = '#ffffff';
  fullCtx.fillRect(0, 0, fullW, fullH);
  fullCtx.imageSmoothingEnabled = true;
  fullCtx.imageSmoothingQuality = 'high';
  fullCtx.translate(fullW / 2, fullH / 2);
  fullCtx.rotate((rot * Math.PI) / 180);
  fullCtx.drawImage(
    img,
    -(srcW * scale) / 2,
    -(srcH * scale) / 2,
    srcW * scale,
    srcH * scale
  );

  return fullCanvas;
}

function renderZoneCropCanvas(
  fullCanvas,
  { x0, y0, x1, y1, upscale = 1, pad = 32, normalizeShadows = false }
) {
  const fullW = fullCanvas.width;
  const fullH = fullCanvas.height;
  const sx = Math.max(0, Math.round(x0 * fullW));
  const sy = Math.max(0, Math.round(y0 * fullH));
  const sw = Math.max(32, Math.min(fullW - sx, Math.round((x1 - x0) * fullW)));
  const sh = Math.max(28, Math.min(fullH - sy, Math.round((y1 - y0) * fullH)));

  const workW = Math.round(sw * upscale);
  const workH = Math.round(sh * upscale);

  const workCanvas = document.createElement('canvas');
  workCanvas.width = workW;
  workCanvas.height = workH;
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  wCtx.fillStyle = '#ffffff';
  wCtx.fillRect(0, 0, workW, workH);
  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'high';
  if (!normalizeShadows) {
    wCtx.filter = 'grayscale(100%) contrast(1.32) brightness(1.04)';
  }
  wCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, workW, workH);
  wCtx.filter = 'none';

  if (normalizeShadows) {
    normalizeStripSoft(wCtx, workW, workH);
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = workW + pad * 2;
  outCanvas.height = workH + pad * 2;
  const outCtx = outCanvas.getContext('2d');
  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
  outCtx.drawImage(workCanvas, pad, pad);
  return outCanvas;
}

function normalizeOcrDigits(token) {
  return String(token || '')
    .trim()
    .replace(/[Oo]/g, '0')
    .replace(/[Il|]/g, '1');
}

function isLikelyNoiseContext(contextLine) {
  if (
    /\b(?:words?|marks?|pts?|points?|rs\.?|lkr|%|mm|cm|px|dpi|am|pm|tel|ph|fax|isbn|issn|vol\.?|fig\.?|table)\b/i.test(
      contextLine
    )
  ) {
    if (!/\b(?:page|pg|p\.?\s*no\.?)\s*\d+/i.test(contextLine)) {
      return true;
    }
  }
  return false;
}

export function extractPageNumberFromText(rawText, { isCornerZone = false } = {}) {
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
    // Skip full dates like 12/05/2026 or 2026-12-13, times like 10:30, or 4-digit years alone
    if (/\b\d{1,4}[/-]\d{1,2}[/-]\d{2,4}\b/.test(line) || /\b\d{1,2}:\d{2}\b/.test(line)) {
      continue;
    }

    // 1. Explicit label: "Page 4", "Pg. 12", "P.No 3", "P-4"
    const explicitMatch = line.match(
      /(?:^|\b)(?:page|pg|p\.?\s*no\.?|p)\s*[:.#-]?\s*([0-9OoIl|]{1,3})\b/i
    );
    if (explicitMatch) {
      const n = Number(normalizeOcrDigits(explicitMatch[1]));
      consider(n, 100, explicitMatch[0]);
      continue;
    }

    // 2. Fraction: "3 / 12", "3 of 12"
    const fractionMatch = line.match(
      /(?:^|\s)([0-9OoIl|]{1,3})\s*(?:\/|of)\s*([0-9OoIl|]{1,3})(?:\s|$)/i
    );
    if (fractionMatch) {
      const current = Number(normalizeOcrDigits(fractionMatch[1]));
      const total = Number(normalizeOcrDigits(fractionMatch[2]));
      if (current >= 1 && total >= current && total <= 999) {
        consider(current, 96, fractionMatch[0].trim());
        continue;
      }
    }

    // 3. Standalone or decorated number line: "4", "- 4 -", "(4)", "[4]", "~4~", "4."
    // Also allows minimal OCR punctuation specks before/after isolated page numbers.
    const decoratedMatch = line.match(
      /^[^A-Za-z0-9]{0,4}(\d{1,3})[^A-Za-z0-9]{0,4}$/
    );
    if (decoratedMatch) {
      const n = Number(decoratedMatch[1]);
      const hasDecor = /[-—–~|[\]()]/.test(line);
      const baseScore = hasDecor ? 92 : isCornerZone ? 90 : 88;
      consider(n, baseScore, line);
      continue;
    }

    // Skip lines clearly starting like a numbered question/sentence ("15. Discuss the role...")
    if (/^\d{1,3}[.)]\s+[A-Za-z]{2,}/.test(line)) {
      continue;
    }

    // 4. Pipe / dash separated footer or header: "Biology | 14", "Notes - 14 -", "14 | Unit 2"
    const pipeMatch =
      line.match(/[|—–-]\s*(\d{1,3})\s*[—–-]?$/) ||
      line.match(/^\s*[—–-]?\s*(\d{1,3})\s*[|—–]/);
    if (pipeMatch && !isLikelyNoiseContext(line)) {
      consider(Number(pipeMatch[1]), 90, line);
      continue;
    }

    // 5. Line ending with an isolated/parenthesized number (handles Sinhala footer text that turns into stray Latin tokens in 'eng')
    if (!isLikelyNoiseContext(line)) {
      const trailingNum = line.match(/(?:^|\s)[(\[]?(\d{1,3})[)\].]?$/);
      if (trailingNum) {
        const n = Number(trailingNum[1]);
        const words = line.split(/\s+/);
        // Slightly stronger confidence in corner zones or short footer lines
        const score = isCornerZone ? 84 : words.length <= 6 ? 76 : 68;
        consider(n, score, line);
        continue;
      }
    }

    // 6. In focused corner crops only, match any clean 1-3 digit standalone token if no noise label
    if (isCornerZone && !isLikelyNoiseContext(line)) {
      const cornerNum = line.match(/\b(\d{1,3})\b/);
      if (cornerNum) {
        consider(Number(cornerNum[1]), 74, line);
      }
    }
  }

  return best;
}

const PASSES = [
  // Pass 1 & 2: Wide outer 20% margin bands using SPARSE_TEXT (PSM 11) + soft grayscale
  {
    id: 'bottom-band',
    x0: 0,
    y0: 0.80,
    x1: 1,
    y1: 1,
    upscale: 1.25,
    psm: '11',
    normalizeShadows: false,
    isCorner: false,
    whitelist: '',
  },
  {
    id: 'top-band',
    x0: 0,
    y0: 0,
    x1: 1,
    y1: 0.20,
    upscale: 1.25,
    psm: '11',
    normalizeShadows: false,
    isCorner: false,
    whitelist: '',
  },
  // Pass 3: Shadow-normalized 2x upscaled focused corners/center
  {
    id: 'bottom-center',
    x0: 0.28,
    y0: 0.81,
    x1: 0.72,
    y1: 1,
    upscale: 2.0,
    psm: '6',
    normalizeShadows: true,
    isCorner: true,
    whitelist: '',
  },
  {
    id: 'bottom-right',
    x0: 0.60,
    y0: 0.81,
    x1: 1,
    y1: 1,
    upscale: 2.0,
    psm: '6',
    normalizeShadows: true,
    isCorner: true,
    whitelist: '',
  },
  {
    id: 'bottom-left',
    x0: 0,
    y0: 0.81,
    x1: 0.40,
    y1: 1,
    upscale: 2.0,
    psm: '6',
    normalizeShadows: true,
    isCorner: true,
    whitelist: '',
  },
  {
    id: 'top-right',
    x0: 0.60,
    y0: 0,
    x1: 1,
    y1: 0.19,
    upscale: 2.0,
    psm: '6',
    normalizeShadows: true,
    isCorner: true,
    whitelist: '',
  },
  {
    id: 'top-center',
    x0: 0.28,
    y0: 0,
    x1: 0.72,
    y1: 0.19,
    upscale: 2.0,
    psm: '6',
    normalizeShadows: true,
    isCorner: true,
    whitelist: '',
  },
  {
    id: 'top-left',
    x0: 0,
    y0: 0,
    x1: 0.40,
    y1: 0.19,
    upscale: 2.0,
    psm: '6',
    normalizeShadows: true,
    isCorner: true,
    whitelist: '',
  },
  // Pass 4: Digit-only whitelist fallback for stubborn single digits ("1", "4", "7")
  {
    id: 'bottom-center-digits',
    x0: 0.32,
    y0: 0.83,
    x1: 0.68,
    y1: 1,
    upscale: 2.2,
    psm: '7',
    normalizeShadows: true,
    isCorner: true,
    whitelist: '0123456789/-()[]',
  },
  {
    id: 'bottom-right-digits',
    x0: 0.65,
    y0: 0.83,
    x1: 1,
    y1: 1,
    upscale: 2.2,
    psm: '7',
    normalizeShadows: true,
    isCorner: true,
    whitelist: '0123456789/-()[]',
  },
  {
    id: 'top-right-digits',
    x0: 0.65,
    y0: 0,
    x1: 1,
    y1: 0.17,
    upscale: 2.2,
    psm: '7',
    normalizeShadows: true,
    isCorner: true,
    whitelist: '0123456789/-()[]',
  },
];

function reconcileBatchOutliers(bestByItem) {
  const highConfNumbers = [];
  for (const entry of bestByItem.values()) {
    if (entry && entry.score >= 86) {
      highConfNumbers.push(entry.pageNumber);
    }
  }
  highConfNumbers.sort((a, b) => a - b);

  const finalMap = new Map();
  const itemCount = bestByItem.size;
  const median =
    highConfNumbers.length > 0
      ? highConfNumbers[Math.floor(highConfNumbers.length / 2)]
      : null;

  for (const [id, entry] of bestByItem.entries()) {
    if (!entry) {
      finalMap.set(id, null);
      continue;
    }

    if (
      median !== null &&
      entry.score < 90 &&
      entry.pageNumber > Math.max(median + itemCount * 5, 100)
    ) {
      finalMap.set(id, null);
      continue;
    }

    finalMap.set(id, entry.pageNumber);
  }

  return finalMap;
}

export async function detectPageNumbersForItems(items, { onProgress, signal } = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    return new Map();
  }

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  const rawBestMap = new Map();

  try {
    await worker.setParameters({
      tessedit_pageseg_mode: '11',
      user_defined_dpi: '300',
      tessedit_char_whitelist: '',
    });

    let lastPsm = '11';
    let lastWhitelist = '';

    for (let i = 0; i < items.length; i += 1) {
      if (signal?.aborted) break;

      const item = items[i];
      onProgress?.({ current: i + 1, total: items.length, name: item.name });

      const source = item.file || item.previewUrl;
      const objectUrl = source instanceof Blob ? URL.createObjectURL(source) : null;
      const srcUrl = objectUrl || source;

      try {
        const img = await loadImageElement(srcUrl);
        const fullCanvas = renderOrientedPageCanvas(img, item.rotationDeg);

        let bestMatch = null;

        for (const zone of PASSES) {
          if (signal?.aborted) break;
          // Only run digit-whitelist passes if normal passes found nothing at all
          if (zone.whitelist && bestMatch) {
            break;
          }

          if (zone.psm !== lastPsm || zone.whitelist !== lastWhitelist) {
            await worker.setParameters({
              tessedit_pageseg_mode: zone.psm,
              tessedit_char_whitelist: zone.whitelist,
            });
            lastPsm = zone.psm;
            lastWhitelist = zone.whitelist;
          }

          const cropCanvas = renderZoneCropCanvas(fullCanvas, zone);
          const res = await worker.recognize(cropCanvas);
          const match = extractPageNumberFromText(res?.data?.text || '', {
            isCornerZone: zone.isCorner,
          });

          if (match && (!bestMatch || match.score > bestMatch.score)) {
            bestMatch = match;
          }

          // Stop early once an explicit/standalone number is confirmed
          if (bestMatch && bestMatch.score >= 88) {
            break;
          }
        }

        rawBestMap.set(item.id, bestMatch);
      } catch {
        rawBestMap.set(item.id, null);
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      }
    }
  } finally {
    await worker.terminate().catch(() => {});
  }

  return reconcileBatchOutliers(rawBestMap);
}

function renderSampleAtRotation(img, rotationDeg) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const rot = ((Number(rotationDeg) || 0) % 360 + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const targetW = 640;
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
  const raw = res?.data?.text || '';
  const words = raw.match(/[a-zA-Z]{3,}/g) || [];
  if (words.length < 3) return conf * 0.2;
  return conf + Math.min(35, words.length * 1.4);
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
        const words0 = (res0?.data?.text || '').match(/[a-zA-Z]{3,}/g) || [];
        const conf0 = Number(res0?.data?.confidence) || 0;

        if (conf0 >= 65 && words0.length >= 4) {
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
          const candidateWords = (res?.data?.text || '').match(/[a-zA-Z]{3,}/g) || [];
          if (candidateWords.length >= 4 && s >= 55 && s > bestScore + 12) {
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
