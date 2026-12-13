import { PDFDocument, degrees, rgb } from 'pdf-lib';

const MM_TO_PT = 72 / 25.4;
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const A4_WIDTH_PT = A4_WIDTH_MM * MM_TO_PT;
const A4_HEIGHT_PT = A4_HEIGHT_MM * MM_TO_PT;

const NIC_CARD_WIDTH_MM = 85.6;
const NIC_CARD_HEIGHT_MM = 54;

const LAYOUT_SPECS = {
  '1-up': { cols: 1, rows: 1, gapMm: 0 },
  '2-up': { cols: 1, rows: 2, gapMm: 6 },
  '4-up': { cols: 2, rows: 2, gapMm: 6 },
};

/**
 * Normalizes any browser-supported image (JPG, PNG, WebP, etc.) via an offscreen
 * HTML5 Canvas into clean PNG bytes for reliable embedding in pdf-lib.
 */
async function normalizeImageToPngBytes(imageEntry, rotationDeg = 0) {
  const source =
    imageEntry && typeof imageEntry === 'object' && 'file' in imageEntry
      ? imageEntry.file || imageEntry.previewUrl
      : imageEntry;

  if (!source) {
    throw new Error('Missing image source');
  }

  let objectUrl = null;
  let srcUrl;

  if (source instanceof Blob) {
    objectUrl = URL.createObjectURL(source);
    srcUrl = objectUrl;
  } else if (typeof source === 'string') {
    srcUrl = source;
  } else {
    throw new Error('Unsupported image source type');
  }

  try {
    const img = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Unable to decode image file'));
      element.src = srcUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;

    if (!srcW || !srcH) {
      throw new Error('Image has invalid dimensions');
    }

    const normRot = ((Number(rotationDeg) || 0) % 360 + 360) % 360;
    const swapDims = normRot === 90 || normRot === 270;
    const width = swapDims ? srcH : srcW;
    const height = swapDims ? srcW : srcH;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable');
    }

    ctx.translate(width / 2, height / 2);
    ctx.rotate((normRot * Math.PI) / 180);
    ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);

    const pngBlob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Failed to encode image as PNG'));
          }
        },
        'image/png'
      );
    });

    const buffer = await pngBlob.arrayBuffer();
    return {
      bytes: new Uint8Array(buffer),
      width,
      height,
    };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function drawSlotCropMarks(page, xPt, yPt, wPt, hPt) {
  const tickLen = 2.5 * MM_TO_PT;
  const tickOffset = 0.6 * MM_TO_PT;
  const color = rgb(0.55, 0.58, 0.64);
  const thickness = 0.45;

  const corners = [
    // Bottom-left
    [
      [xPt - tickOffset - tickLen, yPt, xPt - tickOffset, yPt],
      [xPt, yPt - tickOffset - tickLen, xPt, yPt - tickOffset],
    ],
    // Bottom-right
    [
      [xPt + wPt + tickOffset, yPt, xPt + wPt + tickOffset + tickLen, yPt],
      [xPt + wPt, yPt - tickOffset - tickLen, xPt + wPt, yPt - tickOffset],
    ],
    // Top-left
    [
      [xPt - tickOffset - tickLen, yPt + hPt, xPt - tickOffset, yPt + hPt],
      [xPt, yPt + hPt + tickOffset, xPt, yPt + hPt + tickOffset + tickLen],
    ],
    // Top-right
    [
      [xPt + wPt + tickOffset, yPt + hPt, xPt + wPt + tickOffset + tickLen, yPt + hPt],
      [xPt + wPt, yPt + hPt + tickOffset, xPt + wPt, yPt + hPt + tickOffset + tickLen],
    ],
  ];

  for (const segments of corners) {
    for (const [x1, y1, x2, y2] of segments) {
      page.drawLine({
        start: { x: x1, y: y1 },
        end: { x: x2, y: y2 },
        thickness,
        color,
      });
    }
  }
}

function computeLayoutGeometry({ layoutMode, nicPreset, marginMm }) {
  const spec = LAYOUT_SPECS[layoutMode] || LAYOUT_SPECS['1-up'];
  const { cols, rows, gapMm } = spec;
  const margin = Math.max(0, Number(marginMm) || 0);

  const availW = Math.max(20, A4_WIDTH_MM - 2 * margin);
  const availH = Math.max(20, A4_HEIGHT_MM - 2 * margin);

  if (layoutMode === '4-up' && nicPreset) {
    let gapX = 8;
    let gapY = 10;
    let slotW = NIC_CARD_WIDTH_MM;
    let slotH = NIC_CARD_HEIGHT_MM;

    if (cols * slotW + gapX > availW) {
      gapX = Math.max(2, availW - cols * slotW);
    }
    if (cols * slotW + gapX > availW) {
      const scale = availW / (cols * slotW + gapX);
      slotW *= scale;
      slotH *= scale;
      gapX *= scale;
      gapY *= scale;
    }
    if (rows * slotH + gapY > availH) {
      gapY = Math.max(2, availH - rows * slotH);
    }

    const totalW = cols * slotW + (cols - 1) * gapX;
    const totalH = rows * slotH + (rows - 1) * gapY;
    const gridStartX = (A4_WIDTH_MM - totalW) / 2;
    const gridTopY = A4_HEIGHT_MM - (A4_HEIGHT_MM - totalH) / 2;

    return { cols, rows, gapX, gapY, slotW, slotH, gridStartX, gridTopY };
  }

  const slotW = (availW - (cols - 1) * gapMm) / cols;
  const slotH = (availH - (rows - 1) * gapMm) / rows;
  const gridStartX = margin;
  const gridTopY = A4_HEIGHT_MM - margin;

  return {
    cols,
    rows,
    gapX: gapMm,
    gapY: gapMm,
    slotW,
    slotH,
    gridStartX,
    gridTopY,
  };
}

/**
 * Generates an A4 portrait PDF Uint8Array for either "front" or "back" sheets.
 */
export async function generateDuplexPdf({
  sheets,
  side = 'front',
  layoutMode = '1-up',
  nicPreset = false,
  flipDirection = 'long',
  reverseBackOrder = true,
  marginMm = 10,
  backOffsetXMm = 0,
  backOffsetYMm = 0,
}) {
  if (!Array.isArray(sheets) || sheets.length === 0) {
    throw new Error('Add at least one sheet before generating a PDF.');
  }

  const pdfDoc = await PDFDocument.create();
  const geometry = computeLayoutGeometry({ layoutMode, nicPreset, marginMm });
  const slotsPerPage = geometry.cols * geometry.rows;

  const chunkedPages = [];
  for (let i = 0; i < sheets.length; i += slotsPerPage) {
    chunkedPages.push(sheets.slice(i, i + slotsPerPage));
  }

  const orderedPages =
    side === 'back' && reverseBackOrder ? [...chunkedPages].reverse() : chunkedPages;

  const offsetX = side === 'back' ? Number(backOffsetXMm) || 0 : 0;
  const offsetY = side === 'back' ? Number(backOffsetYMm) || 0 : 0;
  const rotateBack180 = side === 'back' && flipDirection === 'short';

  const embeddedCache = new Map();

  for (const pageSheets of orderedPages) {
    const page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);

    for (let slotIndex = 0; slotIndex < pageSheets.length; slotIndex += 1) {
      const sheet = pageSheets[slotIndex];
      const imageEntry = side === 'front' ? sheet.front : sheet.back;

      if (!imageEntry) {
        continue;
      }

      const row = Math.floor(slotIndex / geometry.cols);
      let col = slotIndex % geometry.cols;

      // Mirror left/right columns on back PDF for multi-column layouts (e.g. 4-up)
      if (side === 'back' && geometry.cols > 1) {
        col = geometry.cols - 1 - col;
      }

      const slotXMm = geometry.gridStartX + col * (geometry.slotW + geometry.gapX) + offsetX;
      const slotYMm =
        geometry.gridTopY - (row + 1) * geometry.slotH - row * geometry.gapY + offsetY;

      const slotXPt = slotXMm * MM_TO_PT;
      const slotYPt = slotYMm * MM_TO_PT;
      const slotWPt = geometry.slotW * MM_TO_PT;
      const slotHPt = geometry.slotH * MM_TO_PT;

      const cacheKey = imageEntry.previewUrl || imageEntry.name || `${sheet.id}-${side}`;
      let embedded = embeddedCache.get(cacheKey);
      if (!embedded) {
        const normalized = await normalizeImageToPngBytes(imageEntry);
        const pngImage = await pdfDoc.embedPng(normalized.bytes);
        embedded = {
          pngImage,
          width: normalized.width,
          height: normalized.height,
        };
        embeddedCache.set(cacheKey, embedded);
      }

      const imgRatio = embedded.width / embedded.height;
      const slotRatio = slotWPt / slotHPt;

      let drawW;
      let drawH;
      if (imgRatio > slotRatio) {
        drawW = slotWPt;
        drawH = slotWPt / imgRatio;
      } else {
        drawH = slotHPt;
        drawW = slotHPt * imgRatio;
      }

      const drawX = slotXPt + (slotWPt - drawW) / 2;
      const drawY = slotYPt + (slotHPt - drawH) / 2;

      if (rotateBack180) {
        // pdf-lib rotates around (x, y), so anchor at top-right of target box for 180 deg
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
          rotate: degrees(0),
        });
      }

      if (layoutMode !== '1-up') {
        drawSlotCropMarks(page, slotXPt, slotYPt, slotWPt, slotHPt);
      }
    }
  }

  return pdfDoc.save();
}

/**
 * Generates an A4 PDF following the exact arranged order of images (NAPS2-style).
 */
export async function generateOrderedPdf({
  items,
  layoutMode = '1-up',
  nicPreset = false,
  marginMm = 10,
  pageOrientation = 'auto', // 'auto' | 'portrait' | 'landscape'
}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Drop or import at least one image before generating a PDF.');
  }

  const pdfDoc = await PDFDocument.create();
  const embeddedList = [];

  for (const item of items) {
    const normalized = await normalizeImageToPngBytes(item, item.rotationDeg || 0);
    const pngImage = await pdfDoc.embedPng(normalized.bytes);
    embeddedList.push({
      pngImage,
      width: normalized.width,
      height: normalized.height,
    });
  }

  if (layoutMode === '1-up') {
    const margin = Math.max(0, Number(marginMm) || 0);

    for (const embedded of embeddedList) {
      const isLandscape =
        pageOrientation === 'landscape' ||
        (pageOrientation === 'auto' && embedded.width > embedded.height);

      const pageWMm = isLandscape ? A4_HEIGHT_MM : A4_WIDTH_MM;
      const pageHMm = isLandscape ? A4_WIDTH_MM : A4_HEIGHT_MM;
      const page = pdfDoc.addPage([pageWMm * MM_TO_PT, pageHMm * MM_TO_PT]);

      const availW = Math.max(20, pageWMm - 2 * margin) * MM_TO_PT;
      const availH = Math.max(20, pageHMm - 2 * margin) * MM_TO_PT;
      const imgRatio = embedded.width / embedded.height;
      const slotRatio = availW / availH;

      let drawW;
      let drawH;
      if (imgRatio > slotRatio) {
        drawW = availW;
        drawH = availW / imgRatio;
      } else {
        drawH = availH;
        drawW = availH * imgRatio;
      }

      const drawX = margin * MM_TO_PT + (availW - drawW) / 2;
      const drawY = margin * MM_TO_PT + (availH - drawH) / 2;

      page.drawImage(embedded.pngImage, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
      });
    }

    return pdfDoc.save();
  }

  const geometry = computeLayoutGeometry({ layoutMode, nicPreset, marginMm });
  const slotsPerPage = geometry.cols * geometry.rows;

  for (let i = 0; i < embeddedList.length; i += slotsPerPage) {
    const pageItems = embeddedList.slice(i, i + slotsPerPage);
    const page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);

    for (let slotIndex = 0; slotIndex < pageItems.length; slotIndex += 1) {
      const embedded = pageItems[slotIndex];
      const row = Math.floor(slotIndex / geometry.cols);
      const col = slotIndex % geometry.cols;

      const slotXPt = (geometry.gridStartX + col * (geometry.slotW + geometry.gapX)) * MM_TO_PT;
      const slotYPt =
        (geometry.gridTopY - (row + 1) * geometry.slotH - row * geometry.gapY) * MM_TO_PT;
      const slotWPt = geometry.slotW * MM_TO_PT;
      const slotHPt = geometry.slotH * MM_TO_PT;

      const imgRatio = embedded.width / embedded.height;
      const slotRatio = slotWPt / slotHPt;

      let drawW;
      let drawH;
      if (imgRatio > slotRatio) {
        drawW = slotWPt;
        drawH = slotWPt / imgRatio;
      } else {
        drawH = slotHPt;
        drawW = slotHPt * imgRatio;
      }

      page.drawImage(embedded.pngImage, {
        x: slotXPt + (slotWPt - drawW) / 2,
        y: slotYPt + (slotHPt - drawH) / 2,
        width: drawW,
        height: drawH,
      });

      drawSlotCropMarks(page, slotXPt, slotYPt, slotWPt, slotHPt);
    }
  }

  return pdfDoc.save();
}

export function uint8ArrayToBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}
