import { PDFDocument, degrees, rgb } from 'pdf-lib';

const MM_TO_PT = 72 / 25.4;
const A4_PORTRAIT_W_MM = 210;
const A4_PORTRAIT_H_MM = 297;

export const CARD_PRESETS = {
  cr80: { label: 'Standard NIC 100% (85.6 × 54 mm)', w: 85.6, h: 54 },
  large115: { label: 'Clear Copy 115% (98.5 × 62 mm)', w: 98.5, h: 62 },
  large130: { label: 'Extra Large 130% (111 × 70 mm)', w: 111, h: 70 },
  custom: { label: 'Custom Size (mm)', w: 85.6, h: 54 },
};

export async function cropImageUrlToBlob(imageUrl, rect) {
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode scanned image'));
    el.src = imageUrl;
  });

  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const sx = Math.max(0, Math.round(rect.x * natW));
  const sy = Math.max(0, Math.round(rect.y * natH));
  const sw = Math.max(20, Math.min(natW - sx, Math.round(rect.w * natW)));
  const sh = Math.max(20, Math.min(natH - sy, Math.round(rect.h * natH)));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Auto-crop encoding failed'))),
      'image/png'
    );
  });
}

async function renderSlotToPngBytes(
  slot,
  bwPhotocopy = false,
  autoRotateVertical = false
) {
  const source = slot.file || slot.previewUrl;
  const objectUrl = source instanceof Blob ? URL.createObjectURL(source) : null;
  const srcUrl = objectUrl || source;

  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load card image'));
      el.src = srcUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    let rot = ((Number(slot.rotationDeg) || 0) % 360 + 360) % 360;
    if (autoRotateVertical) {
      const effectiveW = rot === 90 || rot === 270 ? srcH : srcW;
      const effectiveH = rot === 90 || rot === 270 ? srcW : srcH;
      if (effectiveW > effectiveH) {
        rot = (rot + 270) % 360;
      }
    }
    const swap = rot === 90 || rot === 270;
    const width = swap ? srcH : srcW;
    const height = swap ? srcW : srcH;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (bwPhotocopy) {
      ctx.filter = 'grayscale(100%) contrast(1.38) brightness(1.06)';
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.translate(width / 2, height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);
    ctx.filter = 'none';

    const pngBlob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PNG export failed'))),
        'image/png'
      );
    });

    return {
      bytes: new Uint8Array(await pngBlob.arrayBuffer()),
      width,
      height,
    };
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

function drawCropTicks(page, xPt, yPt, wPt, hPt) {
  const len = 2.5 * MM_TO_PT;
  const gap = 0.6 * MM_TO_PT;
  const color = rgb(0.5, 0.54, 0.6);
  const thickness = 0.45;
  const segments = [
    [xPt - gap - len, yPt, xPt - gap, yPt],
    [xPt, yPt - gap - len, xPt, yPt - gap],
    [xPt + wPt + gap, yPt, xPt + wPt + gap + len, yPt],
    [xPt + wPt, yPt - gap - len, xPt + wPt, yPt - gap],
    [xPt - gap - len, yPt + hPt, xPt - gap, yPt + hPt],
    [xPt, yPt + hPt + gap, xPt, yPt + hPt + gap + len],
    [xPt + wPt + gap, yPt + hPt, xPt + wPt + gap + len, yPt + hPt],
    [xPt + wPt, yPt + hPt + gap, xPt + wPt, yPt + hPt + gap + len],
  ];
  for (const [x1, y1, x2, y2] of segments) {
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color });
  }
}

function drawSlotOnPage(
  page,
  embedded,
  xMm,
  yMm,
  wMm,
  hMm,
  { showBorder, showCutMarks, rotate180 = false }
) {
  const xPt = xMm * MM_TO_PT;
  const yPt = yMm * MM_TO_PT;
  const wPt = wMm * MM_TO_PT;
  const hPt = hMm * MM_TO_PT;

  if (embedded) {
    const imgRatio = embedded.width / embedded.height;
    const boxRatio = wPt / hPt;
    let drawW;
    let drawH;
    if (imgRatio > boxRatio) {
      drawW = wPt;
      drawH = wPt / imgRatio;
    } else {
      drawH = hPt;
      drawW = hPt * imgRatio;
    }

    const drawX = xPt + (wPt - drawW) / 2;
    const drawY = yPt + (hPt - drawH) / 2;

    if (rotate180) {
      page.drawImage(embedded.pngImage, {
        x: drawX + drawW,
        y: drawY + drawH,
        width: drawW,
        height: drawH,
        rotate: degrees(180),
      });
    } else {
      page.drawImage(embedded.pngImage, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
      });
    }
  }

  if (showBorder) {
    page.drawRectangle({
      x: xPt,
      y: yPt,
      width: wPt,
      height: hPt,
      borderColor: rgb(0.68, 0.72, 0.78),
      borderWidth: 0.6,
    });
  }

  if (showCutMarks) {
    drawCropTicks(page, xPt, yPt, wPt, hPt);
  }
}

export async function buildIdSheetPdf({
  cards,
  sheetMode,
  a4Orientation,
  repeatCount,
  cardW,
  cardH,
  gapMm,
  topMarginMm,
  showBorder,
  showCutMarks,
  bwPhotocopy,
  duplexFlip,
  backOffsetXMm,
  backOffsetYMm,
}) {
  const pdfDoc = await PDFDocument.create();
  const embedCache = new Map();

  const isVerticalSideBySide = sheetMode === 'vertical-side-by-side';
  const slotW = isVerticalSideBySide ? cardH : cardW;
  const slotH = isVerticalSideBySide ? cardW : cardH;

  const pageWMm = a4Orientation === 'landscape' ? A4_PORTRAIT_H_MM : A4_PORTRAIT_W_MM;
  const pageHMm = a4Orientation === 'landscape' ? A4_PORTRAIT_W_MM : A4_PORTRAIT_H_MM;

  const getEmbedded = async (slot) => {
    if (!slot) return null;
    const key = `${slot.previewUrl}-${slot.rotationDeg}-${bwPhotocopy}-${isVerticalSideBySide}`;
    if (embedCache.has(key)) return embedCache.get(key);
    const normalized = await renderSlotToPngBytes(slot, bwPhotocopy, isVerticalSideBySide);
    const pngImage = await pdfDoc.embedPng(normalized.bytes);
    const entry = { pngImage, width: normalized.width, height: normalized.height };
    embedCache.set(key, entry);
    return entry;
  };

  if (sheetMode === 'vertical-side-by-side' || sheetMode === 'side-by-side') {
    const expanded = [];
    for (const card of cards) {
      if (!card.front && !card.back) continue;
      for (let r = 0; r < repeatCount; r += 1) {
        expanded.push(card);
      }
    }
    if (expanded.length === 0) {
      throw new Error('Scan or upload at least one Front or Back card image.');
    }

    const rowHeight = slotH + gapMm;
    const rowsPerPage = Math.max(
      1,
      Math.floor((pageHMm - 2 * topMarginMm + gapMm) / rowHeight)
    );

    const totalGridW = 2 * slotW + gapMm;
    const leftX = (pageWMm - totalGridW) / 2;
    const rightX = leftX + slotW + gapMm;

    for (let i = 0; i < expanded.length; i += rowsPerPage) {
      const pageRows = expanded.slice(i, i + rowsPerPage);
      const page = pdfDoc.addPage([pageWMm * MM_TO_PT, pageHMm * MM_TO_PT]);

      for (let r = 0; r < pageRows.length; r += 1) {
        const card = pageRows[r];
        const yMm = pageHMm - topMarginMm - (r + 1) * slotH - r * gapMm;

        const frontEmb = await getEmbedded(card.front);
        const backEmb = await getEmbedded(card.back);

        if (frontEmb) {
          drawSlotOnPage(page, frontEmb, leftX, yMm, slotW, slotH, {
            showBorder,
            showCutMarks,
          });
        }
        if (backEmb) {
          drawSlotOnPage(page, backEmb, rightX, yMm, slotW, slotH, {
            showBorder,
            showCutMarks,
          });
        }
      }
    }

    return pdfDoc.save();
  }

  const validCards = cards.filter((c) => c.front || c.back);
  if (validCards.length === 0) {
    throw new Error('Scan or upload at least one Front or Back card image.');
  }

  const expanded = [];
  for (const card of validCards) {
    for (let r = 0; r < repeatCount; r += 1) expanded.push(card);
  }

  const totalW = 2 * cardW + gapMm;
  const startX = (pageWMm - totalW) / 2;
  const perPage = 4;

  for (let i = 0; i < expanded.length; i += perPage) {
    const chunk = expanded.slice(i, i + perPage);

    const frontPage = pdfDoc.addPage([pageWMm * MM_TO_PT, pageHMm * MM_TO_PT]);
    for (let s = 0; s < chunk.length; s += 1) {
      const row = Math.floor(s / 2);
      const col = s % 2;
      const xMm = startX + col * (cardW + gapMm);
      const yMm = pageHMm - topMarginMm - (row + 1) * cardH - row * gapMm;
      const emb = await getEmbedded(chunk[s].front);
      if (emb) {
        drawSlotOnPage(frontPage, emb, xMm, yMm, cardW, cardH, {
          showBorder,
          showCutMarks,
        });
      }
    }

    const backPage = pdfDoc.addPage([pageWMm * MM_TO_PT, pageHMm * MM_TO_PT]);
    for (let s = 0; s < chunk.length; s += 1) {
      const row = Math.floor(s / 2);
      const col = 1 - (s % 2);
      const xMm = startX + col * (cardW + gapMm) + (Number(backOffsetXMm) || 0);
      const yMm =
        pageHMm -
        topMarginMm -
        (row + 1) * cardH -
        row * gapMm +
        (Number(backOffsetYMm) || 0);
      const emb = await getEmbedded(chunk[s].back);
      if (emb) {
        drawSlotOnPage(backPage, emb, xMm, yMm, cardW, cardH, {
          showBorder,
          showCutMarks,
          rotate180: duplexFlip === 'short',
        });
      }
    }
  }

  return pdfDoc.save();
}
