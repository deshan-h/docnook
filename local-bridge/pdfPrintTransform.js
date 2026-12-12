import { PDFDocument, degrees, rgb } from 'pdf-lib';

const PT_PER_INCH = 72;
const MM_TO_PT = PT_PER_INCH / 25.4;

export const PAPER_SIZES_PT = {
  A4: { width: 210 * MM_TO_PT, height: 297 * MM_TO_PT, label: '8.27 x 11.69 Inches (A4)' },
  Letter: { width: 8.5 * PT_PER_INCH, height: 11 * PT_PER_INCH, label: '8.50 x 11.00 Inches (Letter)' },
  Legal: { width: 8.5 * PT_PER_INCH, height: 14 * PT_PER_INCH, label: '8.50 x 14.00 Inches (Legal)' },
  A5: { width: 148 * MM_TO_PT, height: 210 * MM_TO_PT, label: '5.83 x 8.27 Inches (A5)' },
};

export function parsePageRange(totalPages, pagesMode, currentPage, pagesRange) {
  const total = Math.max(1, Number(totalPages) || 1);

  if (pagesMode === 'current') {
    const p = Math.max(1, Math.min(total, Math.round(Number(currentPage) || 1)));
    return [p];
  }

  if (pagesMode === 'range' && typeof pagesRange === 'string' && pagesRange.trim()) {
    const picked = [];
    const seen = new Set();
    for (const raw of pagesRange.split(',')) {
      const part = raw.trim();
      if (!part) continue;
      if (part.includes('-')) {
        const [aRaw, bRaw] = part.split('-').map((v) => Number(v.trim()));
        if (Number.isInteger(aRaw) && Number.isInteger(bRaw)) {
          const step = aRaw <= bRaw ? 1 : -1;
          const start = Math.max(1, Math.min(total, aRaw));
          const end = Math.max(1, Math.min(total, bRaw));
          for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
            if (!seen.has(p)) {
              seen.add(p);
              picked.push(p);
            }
          }
        }
      } else {
        const p = Number(part);
        if (Number.isInteger(p) && p >= 1 && p <= total && !seen.has(p)) {
          seen.add(p);
          picked.push(p);
        }
      }
    }
    if (picked.length > 0) return picked;
  }

  return Array.from({ length: total }, (_, idx) => idx + 1);
}

function resolveTargetPageBox(srcW, srcH, paperSize = 'A4', orientation = 'auto', forceLandscape = false) {
  const base = PAPER_SIZES_PT[paperSize] || PAPER_SIZES_PT.A4;
  let isLandscape;
  if (forceLandscape) {
    isLandscape = true;
  } else if (orientation === 'landscape') {
    isLandscape = true;
  } else if (orientation === 'portrait') {
    isLandscape = false;
  } else {
    isLandscape = srcW > srcH;
  }

  return isLandscape
    ? { width: base.height, height: base.width }
    : { width: base.width, height: base.height };
}

function drawCropMarkCorners(page, x, y, w, h) {
  const len = 3 * MM_TO_PT;
  const color = rgb(0.45, 0.45, 0.45);
  const thickness = 0.5;
  const lines = [
    [x, y, x + len, y],
    [x, y, x, y + len],
    [x + w, y, x + w - len, y],
    [x + w, y, x + w, y + len],
    [x, y + h, x + len, y + h],
    [x, y + h, x, y + h - len],
    [x + w, y + h, x + w - len, y + h],
    [x + w, y + h, x + w, y + h - len],
  ];
  for (const [x1, y1, x2, y2] of lines) {
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color });
  }
}

function getMultipleGrid(pagesPerSheet, isLandscape, customCols, customRows) {
  const count = Number(pagesPerSheet) || 4;
  if (pagesPerSheet === 'custom') {
    return {
      cols: Math.max(1, Math.min(6, Number(customCols) || 2)),
      rows: Math.max(1, Math.min(6, Number(customRows) || 2)),
    };
  }
  switch (count) {
    case 2:
      return isLandscape ? { cols: 2, rows: 1 } : { cols: 1, rows: 2 };
    case 6:
      return isLandscape ? { cols: 3, rows: 2 } : { cols: 2, rows: 3 };
    case 9:
      return { cols: 3, rows: 3 };
    case 16:
      return { cols: 4, rows: 4 };
    case 4:
    default:
      return { cols: 2, rows: 2 };
  }
}

function computeCellOrder(cols, rows, pageOrder) {
  const coords = [];
  if (pageOrder === 'vertical') {
    for (let c = 0; c < cols; c += 1) {
      for (let r = 0; r < rows; r += 1) coords.push({ r, c });
    }
  } else if (pageOrder === 'vertical-reverse') {
    for (let c = cols - 1; c >= 0; c -= 1) {
      for (let r = 0; r < rows; r += 1) coords.push({ r, c });
    }
  } else if (pageOrder === 'horizontal-reverse') {
    for (let r = 0; r < rows; r += 1) {
      for (let c = cols - 1; c >= 0; c -= 1) coords.push({ r, c });
    }
  } else {
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) coords.push({ r, c });
    }
  }
  return coords;
}

/**
 * Transforms an input PDF buffer according to Adobe-style print dialog options
 * (page range, odd/even, reverse, size/custom scale/poster/multiple/booklet, orientation).
 * Returns { pdfBuffer, pageCount, paperLabel, effectiveScalePercent }.
 */
export async function buildPrintablePdf(inputPdfBuffer, options = {}) {
  const {
    pagesMode = 'all',
    currentPage = 1,
    pagesRange = '',
    subset = 'all', // 'all' | 'odd' | 'even'
    reversePages = false,
    handlingMode = 'size', // 'size' | 'poster' | 'multiple' | 'booklet'
    scaleMode = 'fit', // 'fit' | 'noscale' | 'shrink' | 'custom'
    customScale = 100,
    paperSize = 'A4',
    orientation = 'auto', // 'auto' | 'portrait' | 'landscape'
    choosePaperByPdfSize = false,
    // Poster
    posterScale = 150,
    posterOverlapMm = 6,
    posterCutMarks = true,
    // Multiple
    multiplePerSheet = 4,
    multipleCols = 2,
    multipleRows = 2,
    multipleOrder = 'horizontal',
    multipleBorder = false,
    // Booklet
    bookletSubset = 'both', // 'both' | 'front' | 'back'
    bookletBinding = 'left', // 'left' | 'right'
    // Manual duplex rotation flag (internal use for 2-step manual duplex)
    rotateAll180 = false,
  } = options;

  const srcDoc = await PDFDocument.load(inputPdfBuffer, { ignoreEncryption: true });
  const srcTotal = srcDoc.getPageCount();

  let selectedPages = parsePageRange(srcTotal, pagesMode, currentPage, pagesRange);
  if (subset === 'odd') {
    selectedPages = selectedPages.filter((p) => p % 2 === 1);
  } else if (subset === 'even') {
    selectedPages = selectedPages.filter((p) => p % 2 === 0);
  }

  if (selectedPages.length === 0) {
    throw new Error('No pages match the selected page range and odd/even filter.');
  }

  if (reversePages) {
    selectedPages = [...selectedPages].reverse();
  }

  const outDoc = await PDFDocument.create();
  let effectiveScalePercent = 100;
  let firstPageBox = PAPER_SIZES_PT[paperSize] || PAPER_SIZES_PT.A4;

  const drawEmbeddedFitted = (outPage, embedded, boxX, boxY, boxW, boxH, mode = 'fit', explicitScale = 1) => {
    const ratioScale = Math.min(boxW / embedded.width, boxH / embedded.height);
    let scale = ratioScale;
    if (mode === 'noscale') {
      scale = 1;
    } else if (mode === 'shrink') {
      scale = Math.min(1, ratioScale);
    } else if (mode === 'custom') {
      scale = explicitScale;
    }

    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;
    const drawX = boxX + (boxW - drawW) / 2;
    const drawY = boxY + (boxH - drawH) / 2;

    if (rotateAll180) {
      outPage.drawPage(embedded, {
        x: drawX + drawW,
        y: drawY + drawH,
        width: drawW,
        height: drawH,
        rotate: degrees(180),
      });
    } else {
      outPage.drawPage(embedded, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
      });
    }
    return Math.round(scale * 100);
  };

  if (handlingMode === 'size') {
    const marginPt = scaleMode === 'fit' || scaleMode === 'shrink' ? 6 * MM_TO_PT : 0;

    for (const pageNum of selectedPages) {
      const srcPage = srcDoc.getPage(pageNum - 1);
      const { width: srcW, height: srcH } = srcPage.getSize();
      const embedded = await outDoc.embedPage(srcPage);

      const targetBox = choosePaperByPdfSize
        ? { width: srcW, height: srcH }
        : resolveTargetPageBox(srcW, srcH, paperSize, orientation);

      if (outDoc.getPageCount() === 0) firstPageBox = targetBox;
      const outPage = outDoc.addPage([targetBox.width, targetBox.height]);

      const pct = drawEmbeddedFitted(
        outPage,
        embedded,
        marginPt,
        marginPt,
        targetBox.width - 2 * marginPt,
        targetBox.height - 2 * marginPt,
        scaleMode,
        Math.max(0.1, Math.min(4, (Number(customScale) || 100) / 100))
      );
      if (outDoc.getPageCount() === 1) effectiveScalePercent = pct;
    }
  } else if (handlingMode === 'multiple') {
    const firstSrc = srcDoc.getPage(selectedPages[0] - 1).getSize();
    const sheetBox = resolveTargetPageBox(firstSrc.width, firstSrc.height, paperSize, orientation);
    firstPageBox = sheetBox;

    const isLandscape = sheetBox.width > sheetBox.height;
    const { cols, rows } = getMultipleGrid(
      multiplePerSheet,
      isLandscape,
      multipleCols,
      multipleRows
    );
    const perSheet = cols * rows;
    const marginPt = 8 * MM_TO_PT;
    const gapPt = 4 * MM_TO_PT;
    const cellW = (sheetBox.width - 2 * marginPt - (cols - 1) * gapPt) / cols;
    const cellH = (sheetBox.height - 2 * marginPt - (rows - 1) * gapPt) / rows;
    const coords = computeCellOrder(cols, rows, multipleOrder);

    for (let i = 0; i < selectedPages.length; i += perSheet) {
      const chunk = selectedPages.slice(i, i + perSheet);
      const outPage = outDoc.addPage([sheetBox.width, sheetBox.height]);

      for (let idx = 0; idx < chunk.length; idx += 1) {
        const srcPage = srcDoc.getPage(chunk[idx] - 1);
        const embedded = await outDoc.embedPage(srcPage);
        const { r, c } = coords[idx];
        const cellX = marginPt + c * (cellW + gapPt);
        const cellY = sheetBox.height - marginPt - (r + 1) * cellH - r * gapPt;

        const pct = drawEmbeddedFitted(outPage, embedded, cellX, cellY, cellW, cellH, 'fit');
        if (i === 0 && idx === 0) effectiveScalePercent = pct;

        if (multipleBorder) {
          outPage.drawRectangle({
            x: cellX,
            y: cellY,
            width: cellW,
            height: cellH,
            borderColor: rgb(0.4, 0.4, 0.45),
            borderWidth: 0.5,
          });
        }
      }
    }
  } else if (handlingMode === 'poster') {
    const tileScale = Math.max(0.5, Math.min(4, (Number(posterScale) || 150) / 100));
    const overlapPt = Math.max(0, (Number(posterOverlapMm) || 0) * MM_TO_PT);
    effectiveScalePercent = Math.round(tileScale * 100);

    for (const pageNum of selectedPages) {
      const srcPage = srcDoc.getPage(pageNum - 1);
      const { width: srcW, height: srcH } = srcPage.getSize();
      const embedded = await outDoc.embedPage(srcPage);
      const targetBox = resolveTargetPageBox(srcW, srcH, paperSize, orientation);
      if (outDoc.getPageCount() === 0) firstPageBox = targetBox;

      const scaledW = srcW * tileScale;
      const scaledH = srcH * tileScale;
      const stepX = Math.max(40, targetBox.width - overlapPt);
      const stepY = Math.max(40, targetBox.height - overlapPt);
      const cols = Math.max(1, Math.ceil(scaledW / stepX));
      const rows = Math.max(1, Math.ceil(scaledH / stepY));

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const outPage = outDoc.addPage([targetBox.width, targetBox.height]);
          const originX = -c * stepX;
          const originY = targetBox.height - scaledH + r * stepY;

          outPage.drawPage(embedded, {
            x: originX,
            y: originY,
            width: scaledW,
            height: scaledH,
          });

          if (posterCutMarks) {
            const marginMark = 4 * MM_TO_PT;
            drawCropMarkCorners(
              outPage,
              marginMark,
              marginMark,
              targetBox.width - 2 * marginMark,
              targetBox.height - 2 * marginMark
            );
          }
        }
      }
    }
  } else if (handlingMode === 'booklet') {
    const firstSrc = srcDoc.getPage(selectedPages[0] - 1).getSize();
    const sheetBox = resolveTargetPageBox(firstSrc.width, firstSrc.height, paperSize, orientation, true);
    firstPageBox = sheetBox;

    const paddedCount = Math.ceil(selectedPages.length / 4) * 4;
    const slots = Array.from({ length: paddedCount }, (_, idx) =>
      idx < selectedPages.length ? selectedPages[idx] : null
    );

    const marginPt = 6 * MM_TO_PT;
    const halfW = (sheetBox.width - 2 * marginPt) / 2;
    const halfH = sheetBox.height - 2 * marginPt;
    const sheetGroups = paddedCount / 4;

    const addBookletSide = async (leftPageNum, rightPageNum) => {
      const outPage = outDoc.addPage([sheetBox.width, sheetBox.height]);
      const pair =
        bookletBinding === 'right'
          ? [rightPageNum, leftPageNum]
          : [leftPageNum, rightPageNum];

      for (let i = 0; i < 2; i += 1) {
        const pNum = pair[i];
        if (!pNum) continue;
        const srcPage = srcDoc.getPage(pNum - 1);
        const embedded = await outDoc.embedPage(srcPage);
        const pct = drawEmbeddedFitted(
          outPage,
          embedded,
          marginPt + i * halfW,
          marginPt,
          halfW,
          halfH,
          'fit'
        );
        if (outDoc.getPageCount() === 1 && i === 0) effectiveScalePercent = pct;
      }
    };

    for (let s = 0; s < sheetGroups; s += 1) {
      const fLeft = slots[paddedCount - 1 - 2 * s];
      const fRight = slots[2 * s];
      const bLeft = slots[2 * s + 1];
      const bRight = slots[paddedCount - 2 - 2 * s];

      if (bookletSubset === 'both' || bookletSubset === 'front') {
        await addBookletSide(fLeft, fRight);
      }
      if (bookletSubset === 'both' || bookletSubset === 'back') {
        await addBookletSide(bLeft, bRight);
      }
    }
  }

  const saved = await outDoc.save();
  const inchesW = (firstPageBox.width / PT_PER_INCH).toFixed(2);
  const inchesH = (firstPageBox.height / PT_PER_INCH).toFixed(2);

  return {
    pdfBuffer: Buffer.from(saved),
    pageCount: outDoc.getPageCount(),
    paperLabel: `${inchesW} x ${inchesH} Inches`,
    effectiveScalePercent,
  };
}

/**
 * Splits a rendered PDF into front-side and back-side PDFs for 2-step manual duplex
 * printers (like Brother DCP-T220), reversing back order and rotating 180 deg for short edge.
 */
export async function splitPdfForManualDuplex(pdfBuffer, flipEdge = 'long') {
  const doc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
  const total = doc.getPageCount();
  const frontDoc = await PDFDocument.create();
  const backDoc = await PDFDocument.create();

  const frontIndices = [];
  const backIndices = [];
  for (let i = 0; i < total; i += 1) {
    if (i % 2 === 0) {
      frontIndices.push(i);
    } else {
      backIndices.push(i);
    }
  }

  for (const idx of frontIndices) {
    const [copied] = await frontDoc.copyPages(doc, [idx]);
    frontDoc.addPage(copied);
  }

  // Face-up output trays deliver last printed front page on top -> reverse back order
  const orderedBacks = [...backIndices].reverse();
  for (const idx of orderedBacks) {
    const srcPage = doc.getPage(idx);
    const { width, height } = srcPage.getSize();
    const outPage = backDoc.addPage([width, height]);
    const embedded = await backDoc.embedPage(srcPage);

    if (flipEdge === 'short') {
      outPage.drawPage(embedded, {
        x: width,
        y: height,
        width,
        height,
        rotate: degrees(180),
      });
    } else {
      outPage.drawPage(embedded, { x: 0, y: 0, width, height });
    }
  }

  return {
    frontBuffer: Buffer.from(await frontDoc.save()),
    frontPageCount: frontDoc.getPageCount(),
    backBuffer: Buffer.from(await backDoc.save()),
    backPageCount: backDoc.getPageCount(),
  };
}
