/**
 * Estimates the bounding rectangle of an ID/NIC card inside a flatbed scan or photo.
 * Returns normalized coordinates `{ x, y, w, h, detected }` in [0..1].
 */
export async function detectCardCropRect(imageSrc) {
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load image for auto-crop'));
    el.src = imageSrc;
  });

  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const maxSide = 260;
  const scale = Math.min(1, maxSide / Math.max(natW, natH));
  const w = Math.max(24, Math.round(natW * scale));
  const h = Math.max(24, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const { data } = ctx.getImageData(0, 0, w, h);

  // Sample 4 corner blocks to detect scanner lid white vs desk background
  const cornerSize = Math.max(3, Math.round(Math.min(w, h) * 0.06));
  const cornerRegions = [
    [0, 0],
    [w - cornerSize, 0],
    [0, h - cornerSize],
    [w - cornerSize, h - cornerSize],
  ];

  let bestCorner = { r: 255, g: 255, b: 255, lum: -1 };
  for (const [cx, cy] of cornerRegions) {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let count = 0;
    for (let y = cy; y < cy + cornerSize; y += 1) {
      for (let x = cx; x < cx + cornerSize; x += 1) {
        const idx = (y * w + x) * 4;
        sr += data[idx];
        sg += data[idx + 1];
        sb += data[idx + 2];
        count += 1;
      }
    }
    const mr = sr / count;
    const mg = sg / count;
    const mb = sb / count;
    const lum = 0.299 * mr + 0.587 * mg + 0.114 * mb;
    if (lum > bestCorner.lum) {
      bestCorner = { r: mr, g: mg, b: mb, lum };
    }
  }

  const isWhiteBed = bestCorner.lum >= 220;
  const mask = new Uint8Array(w * h);

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      if (isWhiteBed) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const maxCh = Math.max(r, g, b);
        const minCh = Math.min(r, g, b);
        const sat = maxCh - minCh;
        if (lum < 232 || sat > 22) {
          mask[y * w + x] = 1;
        }
      } else {
        const dist =
          Math.abs(r - bestCorner.r) +
          Math.abs(g - bestCorner.g) +
          Math.abs(b - bestCorner.b);
        if (dist > 65) {
          mask[y * w + x] = 1;
        }
      }
    }
  }

  // Dilate mask by 2px radius so text & photo inside a white-background ID card merge cleanly
  const dilated = new Uint8Array(w * h);
  const rad = Math.max(2, Math.round(Math.min(w, h) * 0.015));
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!mask[y * w + x]) continue;
      const y0 = Math.max(0, y - rad);
      const y1 = Math.min(h - 1, y + rad);
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(w - 1, x + rad);
      for (let yy = y0; yy <= y1; yy += 1) {
        for (let xx = x0; xx <= x1; xx += 1) {
          dilated[yy * w + xx] = 1;
        }
      }
    }
  }

  // Find connected components via BFS and pick the largest component
  const visited = new Uint8Array(w * h);
  let bestComp = null;
  const queue = new Int32Array(w * h);

  for (let i = 0; i < w * h; i += 1) {
    if (!dilated[i] || visited[i]) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;

    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let area = 0;

    while (head < tail) {
      const p = queue[head++];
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
        if (n !== -1 && dilated[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }

    if (!bestComp || area > bestComp.area) {
      bestComp = { minX, minY, maxX, maxY, area };
    }
  }

  if (!bestComp) {
    return { x: 0, y: 0, w: 1, h: 1, detected: false };
  }

  const boxW = (bestComp.maxX - bestComp.minX + 1) / w;
  const boxH = (bestComp.maxY - bestComp.minY + 1) / h;

  if (boxW * boxH < 0.03 || (boxW > 0.96 && boxH > 0.96)) {
    return { x: 0, y: 0, w: 1, h: 1, detected: false };
  }

  const pad = 0.008;
  const nx = Math.max(0, bestComp.minX / w - pad);
  const ny = Math.max(0, bestComp.minY / h - pad);
  const nw = Math.min(1 - nx, boxW + pad * 2);
  const nh = Math.min(1 - ny, boxH + pad * 2);

  return { x: nx, y: ny, w: nw, h: nh, detected: true };
}
