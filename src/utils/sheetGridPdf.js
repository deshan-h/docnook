import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const MM_TO_PT = 72 / 25.4;

export const SHEET_PAPERS = {
  'a4-portrait': { label: 'A4 Portrait (210 × 297 mm)', wMm: 210, hMm: 297 },
  'a4-landscape': { label: 'A4 Landscape (297 × 210 mm)', wMm: 297, hMm: 210 },
  'photo-4x6-landscape': { label: '4×6 Photo Landscape (152.4 × 101.6 mm)', wMm: 152.4, hMm: 101.6 },
  'photo-4x6-portrait': { label: '4×6 Photo Portrait (101.6 × 152.4 mm)', wMm: 101.6, hMm: 152.4 },
};

function drawCropTicks(page, xPt, yPt, wPt, hPt) {
  const len = 2.2 * MM_TO_PT;
  const gap = 0.5 * MM_TO_PT;
  const color = rgb(0.45, 0.5, 0.56);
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

export async function fileToPngBytes(fileOrBlob) {
  const url = fileOrBlob instanceof Blob ? URL.createObjectURL(fileOrBlob) : fileOrBlob;
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = url;
    });
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
    });
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      width: w,
      height: h,
    };
  } finally {
    if (fileOrBlob instanceof Blob) URL.revokeObjectURL(url);
  }
}

/**
 * Builds a single- or multi-page sheet PDF with N repeated cells (exact mm size or auto-grid).
 */
export async function buildRepeatedSheetPdf({
  imagePngBytes,
  paperWMm,
  paperHMm,
  cols = 2,
  rows = 3,
  maxCount = null,
  cellWMm = null,
  cellHMm = null,
  fitMode = 'contain',
  marginMm = 8,
  gapMm = 4,
  showBorder = false,
  showCutMarks = true,
  captionText = '',
  squareCells = false,
}) {
  const pdfDoc = await PDFDocument.create();
  const pngImage = await pdfDoc.embedPng(imagePngBytes);
  const captionFont = captionText ? await pdfDoc.embedFont(StandardFonts.HelveticaBold) : null;

  const usableW = Math.max(10, paperWMm - 2 * marginMm);
  const usableH = Math.max(10, paperHMm - 2 * marginMm);

  let slotW;
  let slotH;
  let effectiveCols = Math.max(1, cols);
  let effectiveRows = Math.max(1, rows);

  if (cellWMm && cellHMm) {
    slotW = cellWMm;
    slotH = cellHMm;
    effectiveCols = Math.max(1, Math.floor((usableW + gapMm) / (slotW + gapMm)));
    effectiveRows = Math.max(1, Math.floor((usableH + gapMm) / (slotH + gapMm)));
  } else {
    slotW = (usableW - (effectiveCols - 1) * gapMm) / effectiveCols;
    slotH = (usableH - (effectiveRows - 1) * gapMm) / effectiveRows;
    if (squareCells) {
      const side = Math.min(slotW, slotH - (captionText ? 6 : 0));
      slotW = side;
      slotH = side + (captionText ? 6 : 0);
    }
  }

  const perPage = effectiveCols * effectiveRows;
  const totalItems = maxCount ? Math.max(1, maxCount) : perPage;
  const gridTotalW = effectiveCols * slotW + (effectiveCols - 1) * gapMm;
  const startXMm = (paperWMm - gridTotalW) / 2;
  const gridTotalH = effectiveRows * slotH + (effectiveRows - 1) * gapMm;
  const startTopMm = cellWMm ? marginMm : Math.max(marginMm, (paperHMm - gridTotalH) / 2);

  let remaining = totalItems;
  while (remaining > 0) {
    const page = pdfDoc.addPage([paperWMm * MM_TO_PT, paperHMm * MM_TO_PT]);
    const pageCount = Math.min(perPage, remaining);

    for (let idx = 0; idx < pageCount; idx += 1) {
      const col = idx % effectiveCols;
      const row = Math.floor(idx / effectiveCols);
      const xMm = startXMm + col * (slotW + gapMm);
      const yFromTopMm = startTopMm + row * (slotH + gapMm);
      const yMm = paperHMm - yFromTopMm - slotH;

      const xPt = xMm * MM_TO_PT;
      const yPt = yMm * MM_TO_PT;
      const wPt = slotW * MM_TO_PT;
      const hPt = slotH * MM_TO_PT;

      const captionReservePt = captionText ? 14 : 0;
      const imgAreaHPt = Math.max(8, hPt - captionReservePt);
      const imgAreaYPt = yPt + captionReservePt;

      const imgRatio = pngImage.width / pngImage.height;
      const boxRatio = wPt / imgAreaHPt;

      let drawW;
      let drawH;
      if (fitMode === 'stretch') {
        drawW = wPt;
        drawH = imgAreaHPt;
      } else if (fitMode === 'cover') {
        // Fit proportionally inside box when using PNG embed without PDF clipping; cover is pre-cropped on canvas
        if (imgRatio > boxRatio) {
          drawW = wPt;
          drawH = wPt / imgRatio;
        } else {
          drawH = imgAreaHPt;
          drawW = imgAreaHPt * imgRatio;
        }
      } else if (imgRatio > boxRatio) {
        drawW = wPt;
        drawH = wPt / imgRatio;
      } else {
        drawH = imgAreaHPt;
        drawW = imgAreaHPt * imgRatio;
      }

      const drawX = xPt + (wPt - drawW) / 2;
      const drawY = imgAreaYPt + (imgAreaHPt - drawH) / 2;

      page.drawImage(pngImage, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
      });

      if (captionText && captionFont) {
        const fontSize = Math.max(7, Math.min(10, wPt / 14));
        const textWidth = captionFont.widthOfTextAtSize(captionText, fontSize);
        const textX = xPt + Math.max(2, (wPt - textWidth) / 2);
        const textY = yPt + 3;
        page.drawText(captionText, {
          x: textX,
          y: textY,
          size: fontSize,
          font: captionFont,
          color: rgb(0.08, 0.1, 0.15),
        });
      }

      if (showBorder) {
        page.drawRectangle({
          x: xPt,
          y: yPt,
          width: wPt,
          height: hPt,
          borderColor: rgb(0.68, 0.72, 0.78),
          borderWidth: 0.55,
        });
      }

      if (showCutMarks) {
        drawCropTicks(page, xPt, yPt, wPt, hPt);
      }
    }

    remaining -= pageCount;
  }

  return pdfDoc.save();
}
