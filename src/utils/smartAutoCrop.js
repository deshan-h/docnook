import { canvasToBlob, loadImage, renderOrientedCanvas } from './documentImageProcessor';

function medianOfSorted(arr) {
  if (!arr.length) return 0;
  return arr[Math.floor(arr.length / 2)];
}

function sampleBorderStats(data, w, h) {
  const depth = Math.max(2, Math.round(Math.min(w, h) * 0.04));
  const rs = [];
  const gs = [];
  const bs = [];

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (y >= depth && y < h - depth && x >= depth && x < w - depth) continue;
      const idx = (y * w + x) * 4;
      rs.push(data[idx]);
      gs.push(data[idx + 1]);
      bs.push(data[idx + 2]);
    }
  }

  const rSorted = [...rs].sort((a, b) => a - b);
  const gSorted = [...gs].sort((a, b) => a - b);
  const bSorted = [...bs].sort((a, b) => a - b);

  const medR = medianOfSorted(rSorted);
  const medG = medianOfSorted(gSorted);
  const medB = medianOfSorted(bSorted);
  const borderLum = 0.299 * medR + 0.587 * medG + 0.114 * medB;

  let spreadSum = 0;
  for (let i = 0; i < rs.length; i += 1) {
    spreadSum +=
      (Math.abs(rs[i] - medR) +
        Math.abs(gs[i] - medG) +
        Math.abs(bs[i] - medB)) /
      3;
  }
  const borderSpread = rs.length > 0 ? spreadSum / rs.length : 0;

  // Sample center box to detect bright paper/card sitting on a darker or colored desk
  const cx0 = Math.floor(w * 0.3);
  const cx1 = Math.ceil(w * 0.7);
  const cy0 = Math.floor(h * 0.3);
  const cy1 = Math.ceil(h * 0.7);
  let centerLumSum = 0;
  let centerCount = 0;
  for (let y = cy0; y < cy1; y += 1) {
    for (let x = cx0; x < cx1; x += 1) {
      const idx = (y * w + x) * 4;
      centerLumSum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      centerCount += 1;
    }
  }
  const centerLum = centerCount > 0 ? centerLumSum / centerCount : borderLum;
  const isBrightPaperOnDarkBg = borderLum < 180 && centerLum > borderLum + 24;

  return {
    medR,
    medG,
    medB,
    borderLum,
    borderSpread,
    centerLum,
    isBrightPaperOnDarkBg,
  };
}

function computeGradientMap(data, w, h) {
  const grad = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const pL = (i - 1) * 4;
      const pR = (i + 1) * 4;
      const pU = (i - w) * 4;
      const pD = (i + w) * 4;
      const gx = Math.max(
        Math.abs(data[pR] - data[pL]),
        Math.abs(data[pR + 1] - data[pL + 1]),
        Math.abs(data[pR + 2] - data[pL + 2])
      );
      const gy = Math.max(
        Math.abs(data[pD] - data[pU]),
        Math.abs(data[pD + 1] - data[pU + 1]),
        Math.abs(data[pD + 2] - data[pU + 2])
      );
      grad[i] = Math.min(255, Math.max(gx, gy));
    }
  }
  return grad;
}

/**
 * Floods background inward from the 4 outer edges, stopping at crisp object/paper edges
 * or distinct color/luminance changes, then isolates the main center subject.
 */
function detectBackgroundFloodBox(data, w, h, stats) {
  const total = w * h;
  const grad = computeGradientMap(data, w, h);
  const visitedBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const baseTol = Math.max(24, Math.min(62, stats.borderSpread * 2.2 + 22));

  const canEnterAsBg = (pIdx, fromIdx) => {
    const idx = pIdx * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];

    if (stats.isBrightPaperOnDarkBg) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (lum > Math.min(206, stats.borderLum + 42) && sat < 45) {
        return false;
      }
    }

    const distToBorder =
      (Math.abs(r - stats.medR) +
        Math.abs(g - stats.medG) +
        Math.abs(b - stats.medB)) /
      3;

    if (fromIdx === -1) {
      return distToBorder <= baseTol * 1.15;
    }

    if (grad[pIdx] > 38 && distToBorder > baseTol * 0.55) {
      return false;
    }

    const fIdx = fromIdx * 4;
    const stepDist =
      (Math.abs(r - data[fIdx]) +
        Math.abs(g - data[fIdx + 1]) +
        Math.abs(b - data[fIdx + 2])) /
      3;

    return distToBorder <= baseTol && stepDist <= 20;
  };

  // Seed outer perimeter ring
  for (let x = 0; x < w; x += 1) {
    for (const p of [x, (h - 1) * w + x]) {
      if (!visitedBg[p] && canEnterAsBg(p, -1)) {
        visitedBg[p] = 1;
        queue[tail++] = p;
      }
    }
  }
  for (let y = 1; y < h - 1; y += 1) {
    for (const p of [y * w, y * w + (w - 1)]) {
      if (!visitedBg[p] && canEnterAsBg(p, -1)) {
        visitedBg[p] = 1;
        queue[tail++] = p;
      }
    }
  }

  while (head < tail) {
    const p = queue[head++];
    const px = p % w;
    const py = (p - px) / w;
    const neighbors = [
      py > 0 ? p - w : -1,
      py < h - 1 ? p + w : -1,
      px > 0 ? p - 1 : -1,
      px < w - 1 ? p + 1 : -1,
    ];
    for (const n of neighbors) {
      if (n !== -1 && !visitedBg[n] && canEnterAsBg(n, p)) {
        visitedBg[n] = 1;
        queue[tail++] = n;
      }
    }
  }

  // Extract largest center-weighted foreground component from non-background pixels
  const compVisited = new Uint8Array(total);
  const compQueue = new Int32Array(total);
  let best = null;
  let bestScore = 0;

  for (let i = 0; i < total; i += 1) {
    if (visitedBg[i] || compVisited[i]) continue;

    let ch = 0;
    let ct = 0;
    compQueue[ct++] = i;
    compVisited[i] = 1;

    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let area = 0;

    while (ch < ct) {
      const p = compQueue[ch++];
      const px = p % w;
      const py = (p - px) / w;
      area += 1;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;

      const neighbors = [
        py > 0 ? p - w : -1,
        py < h - 1 ? p + w : -1,
        px > 0 ? p - 1 : -1,
        px < w - 1 ? p + 1 : -1,
      ];
      for (const n of neighbors) {
        if (n !== -1 && !visitedBg[n] && !compVisited[n]) {
          compVisited[n] = 1;
          compQueue[ct++] = n;
        }
      }
    }

    if (area < total * 0.04) continue;

    const cx = (minX + maxX) / (2 * w);
    const cy = (minY + maxY) / (2 * h);
    const distFromCenter = Math.hypot(cx - 0.5, cy - 0.5);
    const score = area * Math.max(0.25, 1.15 - distFromCenter);

    if (score > bestScore) {
      bestScore = score;
      best = { minX, minY, maxX, maxY, area };
    }
  }

  if (!best) return null;

  const boxW = (best.maxX - best.minX + 1) / w;
  const boxH = (best.maxY - best.minY + 1) / h;

  if (boxW < 0.16 || boxH < 0.16 || (boxW > 0.96 && boxH > 0.96)) {
    return null;
  }

  return {
    x: best.minX / w,
    y: best.minY / h,
    w: boxW,
    h: boxH,
    strategy: 'background',
  };
}

/**
 * Finds first and last active indices in a 1D projection profile while ignoring thin isolated outer edge lines
 * (such as a dark scanner border right along the rim separated by empty margin).
 */
function findTrimmedSpan(counts, length, minHits) {
  const maxEdgeBand = Math.max(2, Math.floor(length * 0.025));
  const minGap = Math.max(3, Math.floor(length * 0.025));

  let start = 0;
  while (start < length && counts[start] < minHits) start += 1;
  if (start >= length) return null;

  // Skip thin scanner shadow line near the very top/left edge if followed by an empty gap
  if (start <= maxEdgeBand) {
    let runEnd = start;
    while (runEnd < length && counts[runEnd] >= minHits && runEnd - start <= maxEdgeBand) {
      runEnd += 1;
    }
    if (runEnd - start <= maxEdgeBand) {
      let gapEnd = runEnd;
      while (gapEnd < length && counts[gapEnd] < minHits) gapEnd += 1;
      if (gapEnd < length && gapEnd - runEnd >= minGap) {
        start = gapEnd;
      }
    }
  }

  let end = length - 1;
  while (end > start && counts[end] < minHits) end -= 1;

  // Skip thin scanner shadow line near the very bottom/right edge if preceded by an empty gap
  if (length - 1 - end <= maxEdgeBand) {
    let runStart = end;
    while (runStart > start && counts[runStart] >= minHits && end - runStart <= maxEdgeBand) {
      runStart -= 1;
    }
    if (end - runStart <= maxEdgeBand) {
      let gapStart = runStart;
      while (gapStart > start && counts[gapStart] < minHits) gapStart -= 1;
      if (gapStart > start && runStart - gapStart >= minGap) {
        end = gapStart;
      }
    }
  }

  if (end <= start) return null;
  return [start, end];
}

/**
 * Trims empty white or solid outer space around text, diagrams, or centered content.
 */
function detectEmptyMarginTrimBox(data, w, h, stats) {
  const tol = Math.max(22, Math.min(54, stats.borderSpread * 2.0 + 18));
  const rawInk = new Uint8Array(w * h);

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const dist =
        (Math.abs(r - stats.medR) +
          Math.abs(g - stats.medG) +
          Math.abs(b - stats.medB)) /
        3;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);

      if (dist > tol || (stats.borderLum > 185 && (lum < stats.borderLum - 26 || sat > 28))) {
        rawInk[y * w + x] = 1;
      }
    }
  }

  // Suppress 1px isolated dust specks via neighbor check and build row/col projections
  const rowCounts = new Int32Array(h);
  const colCounts = new Int32Array(w);
  let activePixels = 0;

  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      if (!rawInk[i]) continue;
      const hasNeighbor =
        rawInk[i - 1] ||
        rawInk[i + 1] ||
        rawInk[i - w] ||
        rawInk[i + w];
      if (!hasNeighbor) continue;
      rowCounts[y] += 1;
      colCounts[x] += 1;
      activePixels += 1;
    }
  }

  if (activePixels < w * h * 0.004) return null;

  const minRowHits = Math.max(2, Math.floor(w * 0.008));
  const minColHits = Math.max(2, Math.floor(h * 0.008));
  const ySpan = findTrimmedSpan(rowCounts, h, minRowHits);
  const xSpan = findTrimmedSpan(colCounts, w, minColHits);
  if (!xSpan || !ySpan) return null;

  const [minX, maxX] = xSpan;
  const [minY, maxY] = ySpan;
  const boxW = (maxX - minX + 1) / w;
  const boxH = (maxY - minY + 1) / h;

  if (boxW < 0.1 || boxH < 0.1 || (boxW > 0.955 && boxH > 0.955)) {
    return null;
  }

  return {
    x: minX / w,
    y: minY / h,
    w: boxW,
    h: boxH,
    strategy: 'whitespace',
  };
}

function applyPaddingAndClamp(box, paddingPct) {
  if (!box) {
    return { x: 0, y: 0, w: 1, h: 1, detected: false, strategy: 'none' };
  }
  const pad = Math.max(0, Math.min(0.08, (Number(paddingPct) || 0) / 100));
  const nx = Math.max(0, box.x - pad);
  const ny = Math.max(0, box.y - pad);
  const maxW = 1 - nx;
  const maxH = 1 - ny;
  const nw = Math.min(maxW, box.w + pad * 2);
  const nh = Math.min(maxH, box.h + pad * 2);

  if (nw > 0.97 && nh > 0.97) {
    return { x: 0, y: 0, w: 1, h: 1, detected: false, strategy: 'none' };
  }

  return {
    x: nx,
    y: ny,
    w: nw,
    h: nh,
    detected: true,
    strategy: box.strategy,
  };
}

/**
 * Automatically detects the useful crop rectangle `{ x, y, w, h, detected, strategy }` (normalized 0..1)
 * for papers with empty outer space OR photos captured with unwanted background clutter.
 */
export async function detectSmartCropRect(
  fileOrUrl,
  { rotationDeg = 0, mode = 'auto', paddingPct = 1.5 } = {}
) {
  const isBlob = fileOrUrl instanceof Blob;
  const objectUrl = isBlob ? URL.createObjectURL(fileOrUrl) : null;
  const srcUrl = objectUrl || fileOrUrl;

  try {
    const img = await loadImage(srcUrl);
    const canvas = renderOrientedCanvas(img, rotationDeg, 0, 280);
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const { data } = ctx.getImageData(0, 0, w, h);

    const stats = sampleBorderStats(data, w, h);

    let box = null;
    if (mode === 'background') {
      box = detectBackgroundFloodBox(data, w, h, stats);
    } else if (mode === 'whitespace') {
      box = detectEmptyMarginTrimBox(data, w, h, stats);
    } else {
      // Smart Auto: if background is non-white or paper clearly contrasts desk, strip background first;
      // otherwise trim empty uniform/white outer margins around content.
      const seemsUniformWhiteMargin = stats.borderLum >= 195 && stats.borderSpread < 18;
      if (seemsUniformWhiteMargin) {
        box =
          detectEmptyMarginTrimBox(data, w, h, stats) ||
          detectBackgroundFloodBox(data, w, h, stats);
      } else {
        box =
          detectBackgroundFloodBox(data, w, h, stats) ||
          detectEmptyMarginTrimBox(data, w, h, stats);
      }
    }

    return applyPaddingAndClamp(box, paddingPct);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Renders the final cropped image Blob (applying rotationDeg + normalized cropRect).
 */
export async function renderCroppedImageBlob(
  fileOrUrl,
  cropRect,
  { rotationDeg = 0, originalMimeType = 'image/jpeg', outputFormat = 'auto', jpegQuality = 0.93 } = {}
) {
  const isBlob = fileOrUrl instanceof Blob;
  const objectUrl = isBlob ? URL.createObjectURL(fileOrUrl) : null;
  const srcUrl = objectUrl || fileOrUrl;

  try {
    const img = await loadImage(srcUrl);
    const oriented = renderOrientedCanvas(img, rotationDeg, 0, 3600);
    const ow = oriented.width;
    const oh = oriented.height;

    const rect = cropRect || { x: 0, y: 0, w: 1, h: 1 };
    const sx = Math.max(0, Math.min(ow - 1, Math.round(rect.x * ow)));
    const sy = Math.max(0, Math.min(oh - 1, Math.round(rect.y * oh)));
    const sw = Math.max(16, Math.min(ow - sx, Math.round(rect.w * ow)));
    const sh = Math.max(16, Math.min(oh - sy, Math.round(rect.h * oh)));

    const outCanvas = document.createElement('canvas');
    outCanvas.width = sw;
    outCanvas.height = sh;
    const ctx = outCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(oriented, sx, sy, sw, sh, 0, 0, sw, sh);

    const targetMime =
      outputFormat === 'png'
        ? 'image/png'
        : outputFormat === 'jpg'
          ? 'image/jpeg'
          : originalMimeType === 'image/png'
            ? 'image/png'
            : 'image/jpeg';

    const blob = await canvasToBlob(
      outCanvas,
      targetMime,
      targetMime === 'image/png' ? undefined : jpegQuality
    );

    return {
      blob,
      width: sw,
      height: sh,
      origWidth: ow,
      origHeight: oh,
      ext: targetMime === 'image/png' ? 'png' : 'jpg',
    };
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
