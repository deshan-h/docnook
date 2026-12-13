import { detectCardCropRect } from './autoCropCard';

export const SCAN_PRESETS = [
  {
    id: 'original',
    label: 'Original',
    desc: 'Unfiltered natural photo',
  },
  {
    id: 'bw-doc',
    label: 'B&W Crisp Scan',
    desc: 'Pure white paper, jet-black text (removes shadows)',
  },
  {
    id: 'magic-color',
    label: 'Magic Color',
    desc: 'Brightens paper background while keeping ink colors',
  },
  {
    id: 'grayscale',
    label: 'Clean Grayscale',
    desc: 'Balanced gray tones for pencil notes & diagrams',
  },
];

export const DEFAULT_ENHANCE_OPTIONS = {
  preset: 'original',
  brightness: 0,
  contrast: 0,
  sharpen: 0,
  edgeTrimPct: 0,
  straightenDeg: 0,
};

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

export function loadImage(srcUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to load image for processing'));
    img.src = srcUrl;
  });
}

async function withSourceUrl(fileOrUrl, fn) {
  const isBlob = fileOrUrl instanceof Blob;
  const objectUrl = isBlob ? URL.createObjectURL(fileOrUrl) : null;
  const srcUrl = objectUrl || fileOrUrl;
  try {
    return await fn(srcUrl);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Renders the image into an upright oriented canvas (applying rotationDeg + straightenDeg).
 */
export function renderOrientedCanvas(img, rotationDeg = 0, straightenDeg = 0, maxDim = 2400) {
  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;
  const baseScale = Math.min(1, maxDim / Math.max(1, rawW, rawH));
  const srcW = Math.max(1, Math.round(rawW * baseScale));
  const srcH = Math.max(1, Math.round(rawH * baseScale));

  const rightAngle = ((Number(rotationDeg) || 0) % 360 + 360) % 360;
  const swap = rightAngle === 90 || rightAngle === 270;
  const outW = swap ? srcH : srcW;
  const outH = swap ? srcW : srcH;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);

  const totalAngleRad = ((rightAngle + (Number(straightenDeg) || 0)) * Math.PI) / 180;
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(totalAngleRad);
  ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);

  return canvas;
}

/**
 * Solves 8x8 linear system Ax = b via Gaussian elimination with partial pivoting.
 */
function solveLinear8(A, b) {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) {
        pivotRow = r;
      }
    }
    if (Math.abs(M[pivotRow][col]) < 1e-10) {
      return null;
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const pivot = M[col][col];
    for (let c = col; c <= n; c += 1) {
      M[col][c] /= pivot;
    }
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = M[r][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c += 1) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Perspective warps a 4-corner quadrilateral [tl, tr, br, bl] (normalized 0..1 on sourceCanvas)
 * into a flat rectangular document canvas.
 */
export function warpPerspectiveCanvas(sourceCanvas, quadCorners) {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;

  const pts = quadCorners.map((p) => ({ x: p.x * sw, y: p.y * sh }));
  const [tl, tr, br, bl] = pts;

  const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);

  const dw = Math.max(80, Math.round(Math.max(topW, botW)));
  const dh = Math.max(80, Math.round(Math.max(leftH, rightH)));

  // Map destination rectangle -> source quad (inverse homography for gap-free sampling)
  const dstPts = [
    { x: 0, y: 0 },
    { x: dw - 1, y: 0 },
    { x: dw - 1, y: dh - 1 },
    { x: 0, y: dh - 1 },
  ];

  const A = [];
  const b = [];
  for (let i = 0; i < 4; i += 1) {
    const { x: dx, y: dy } = dstPts[i];
    const { x: sx, y: sy } = pts[i];
    A.push([dx, dy, 1, 0, 0, 0, -sx * dx, -sx * dy]);
    b.push(sx);
    A.push([0, 0, 0, dx, dy, 1, -sy * dx, -sy * dy]);
    b.push(sy);
  }

  const h = solveLinear8(A, b);
  if (!h) {
    return sourceCanvas;
  }

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const srcData = srcCtx.getImageData(0, 0, sw, sh).data;

  const destCanvas = document.createElement('canvas');
  destCanvas.width = dw;
  destCanvas.height = dh;
  const destCtx = destCanvas.getContext('2d', { willReadFrequently: true });
  const destImage = destCtx.createImageData(dw, dh);
  const out = destImage.data;

  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const denom = h[6] * x + h[7] * y + 1;
      const sx = (h[0] * x + h[1] * y + h[2]) / denom;
      const sy = (h[3] * x + h[4] * y + h[5]) / denom;

      const outIdx = (y * dw + x) * 4;
      if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) {
        out[outIdx] = 255;
        out[outIdx + 1] = 255;
        out[outIdx + 2] = 255;
        out[outIdx + 3] = 255;
        continue;
      }

      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = ((y0 + 1) * sw + x0) * 4;
      const i11 = i01 + 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      out[outIdx] = (srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11) | 0;
      out[outIdx + 1] = (srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11) | 0;
      out[outIdx + 2] = (srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11) | 0;
      out[outIdx + 3] = 255;
    }
  }

  destCtx.putImageData(destImage, 0, 0);
  return destCanvas;
}

/**
 * Computes integral image over a grayscale array of size w*h for O(1) local box sums.
 */
function buildIntegralGray(gray, w, h) {
  const stride = w + 1;
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let rowSum = 0;
    const rowOff = y * w;
    const intRow = (y + 1) * stride;
    const prevRow = y * stride;
    for (let x = 0; x < w; x += 1) {
      rowSum += gray[rowOff + x];
      integral[intRow + x + 1] = integral[prevRow + x + 1] + rowSum;
    }
  }
  return integral;
}

function getBoxMean(integral, w, h, x, y, radius) {
  const stride = w + 1;
  const x1 = Math.max(0, x - radius);
  const y1 = Math.max(0, y - radius);
  const x2 = Math.min(w - 1, x + radius);
  const y2 = Math.min(h - 1, y + radius);
  const area = (x2 - x1 + 1) * (y2 - y1 + 1);
  const sum =
    integral[(y2 + 1) * stride + (x2 + 1)] -
    integral[y1 * stride + (x2 + 1)] -
    integral[(y2 + 1) * stride + x1] +
    integral[y1 * stride + x1];
  return sum / area;
}

function applyUnsharpMask(rgba, w, h, strength) {
  if (strength <= 0) return;
  const amount = (strength / 100) * 1.15;
  const copy = new Uint8ClampedArray(rgba);

  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = (y * w + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const center = copy[idx + c];
        const avg =
          (copy[((y - 1) * w + x) * 4 + c] +
            copy[((y + 1) * w + x) * 4 + c] +
            copy[(y * w + (x - 1)) * 4 + c] +
            copy[(y * w + (x + 1)) * 4 + c]) *
          0.25;
        rgba[idx + c] = clampByte(center + (center - avg) * amount);
      }
    }
  }
}

/**
 * Applies Scan Presets (B&W Adaptive Threshold, Magic Color Illumination Fix, Grayscale),
 * Brightness/Contrast, Sharpen, and White Edge Margin Cleanup directly to canvas in-place.
 */
export function applyDocumentEnhancementsToCanvas(canvas, options = {}) {
  const {
    preset = 'original',
    brightness = 0,
    contrast = 0,
    sharpen = 0,
    edgeTrimPct = 0,
  } = { ...DEFAULT_ENHANCE_OPTIONS, ...options };

  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const hasFilter =
    preset !== 'original' ||
    brightness !== 0 ||
    contrast !== 0 ||
    sharpen > 0;

  if (hasFilter) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const total = w * h;

    // Optional manual brightness / contrast first (mapped gently)
    const brightOffset = brightness * 1.4;
    const contrastFactor = contrast === 0 ? 1 : (259 * (contrast * 1.8 + 255)) / (255 * (259 - contrast * 1.8));

    if (preset === 'bw-doc' || preset === 'magic-color' || preset === 'grayscale') {
      const gray = new Uint8Array(total);
      for (let i = 0; i < total; i += 1) {
        const p = i * 4;
        const l = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
        gray[i] = clampByte(contrastFactor * (l - 128) + 128 + brightOffset);
      }

      if (preset === 'bw-doc') {
        const radius = Math.max(10, Math.round(Math.min(w, h) * 0.018));
        const integral = buildIntegralGray(gray, w, h);
        const bias = 11 - brightness * 0.12;

        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const idx = y * w + x;
            const localMean = getBoxMean(integral, w, h, x, y, radius);
            const g = gray[idx];
            // Soft transition zone around threshold keeps fonts smooth instead of jagged
            const diff = localMean - g;
            let val;
            if (diff > bias + 6) {
              val = 14;
            } else if (diff < bias - 8) {
              val = 255;
            } else {
              const t = (diff - (bias - 8)) / 14;
              val = clampByte(255 - t * 241);
            }
            const p = idx * 4;
            data[p] = val;
            data[p + 1] = val;
            data[p + 2] = val;
            data[p + 3] = 255;
          }
        }
      } else if (preset === 'magic-color') {
        const radius = Math.max(16, Math.round(Math.min(w, h) * 0.035));
        const integral = buildIntegralGray(gray, w, h);

        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const idx = y * w + x;
            const bg = Math.max(40, getBoxMean(integral, w, h, x, y, radius));
            const p = idx * 4;

            const scale = 250 / bg;
            let r = contrastFactor * (data[p] * scale - 128) + 128 + brightOffset;
            let g = contrastFactor * (data[p + 1] * scale - 128) + 128 + brightOffset;
            let b = contrastFactor * (data[p + 2] * scale - 128) + 128 + brightOffset;

            // Gentle paper whitening for near-white pixels
            if (r > 224 && g > 224 && b > 224) {
              r = 255;
              g = 255;
              b = 255;
            } else {
              // Mild saturation & ink boost
              r = clampByte(r * 0.94);
              g = clampByte(g * 0.94);
              b = clampByte(b * 0.94);
            }
            data[p] = r;
            data[p + 1] = g;
            data[p + 2] = b;
            data[p + 3] = 255;
          }
        }
      } else if (preset === 'grayscale') {
        for (let i = 0; i < total; i += 1) {
          const p = i * 4;
          let g = gray[i];
          // Lift bright paper background cleanly toward white
          if (g > 212) g = Math.min(255, g + 28);
          data[p] = g;
          data[p + 1] = g;
          data[p + 2] = g;
          data[p + 3] = 255;
        }
      }
    } else if (brightness !== 0 || contrast !== 0) {
      for (let i = 0; i < data.length; i += 4) {
        data[i] = clampByte(contrastFactor * (data[i] - 128) + 128 + brightOffset);
        data[i + 1] = clampByte(contrastFactor * (data[i + 1] - 128) + 128 + brightOffset);
        data[i + 2] = clampByte(contrastFactor * (data[i + 2] - 128) + 128 + brightOffset);
      }
    }

    if (sharpen > 0) {
      applyUnsharpMask(data, w, h, sharpen);
    }

    ctx.putImageData(imgData, 0, 0);
  }

  // Clean outer dark scanner/desk border margins by masking outer edge % with crisp white
  const trim = Math.max(0, Math.min(10, Number(edgeTrimPct) || 0));
  if (trim > 0) {
    const px = Math.round((w * trim) / 100);
    const py = Math.round((h * trim) / 100);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, py);
    ctx.fillRect(0, h - py, w, py);
    ctx.fillRect(0, 0, px, h);
    ctx.fillRect(w - px, 0, px, h);
  }

  return canvas;
}

export async function canvasToBlob(canvas, mimeType = 'image/jpeg', quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Failed to encode processed image'))),
      mimeType,
      quality
    );
  });
}

/**
 * Full pipeline: loads image -> orientation/straighten -> optional 4-corner perspective warp
 * -> scan filters & adjustments -> PNG/JPG Blob.
 */
export async function processDocumentImage(
  fileOrUrl,
  {
    rotationDeg = 0,
    straightenDeg = 0,
    quadCorners = null,
    preset = 'original',
    brightness = 0,
    contrast = 0,
    sharpen = 0,
    edgeTrimPct = 0,
    maxDim = 2200,
  } = {}
) {
  return withSourceUrl(fileOrUrl, async (srcUrl) => {
    const img = await loadImage(srcUrl);
    let workingCanvas = renderOrientedCanvas(img, rotationDeg, straightenDeg, maxDim);

    if (Array.isArray(quadCorners) && quadCorners.length === 4) {
      workingCanvas = warpPerspectiveCanvas(workingCanvas, quadCorners);
    }

    applyDocumentEnhancementsToCanvas(workingCanvas, {
      preset,
      brightness,
      contrast,
      sharpen,
      edgeTrimPct,
    });

    const isBw = preset === 'bw-doc';
    return canvasToBlob(workingCanvas, isBw ? 'image/png' : 'image/jpeg', isBw ? undefined : 0.92);
  });
}

/**
 * Splits a double-page spread photo cleanly into two separate page Blobs [leftBlob, rightBlob].
 */
export async function splitImageIntoTwoPages(fileOrUrl, rotationDeg = 0, splitRatio = 0.5) {
  return withSourceUrl(fileOrUrl, async (srcUrl) => {
    const img = await loadImage(srcUrl);
    const oriented = renderOrientedCanvas(img, rotationDeg, 0, 2600);
    const w = oriented.width;
    const h = oriented.height;
    const splitX = Math.max(40, Math.min(w - 40, Math.round(w * splitRatio)));

    const leftCanvas = document.createElement('canvas');
    leftCanvas.width = splitX;
    leftCanvas.height = h;
    leftCanvas.getContext('2d').drawImage(oriented, 0, 0, splitX, h, 0, 0, splitX, h);

    const rightW = w - splitX;
    const rightCanvas = document.createElement('canvas');
    rightCanvas.width = rightW;
    rightCanvas.height = h;
    rightCanvas.getContext('2d').drawImage(oriented, splitX, 0, rightW, h, 0, 0, rightW, h);

    const [leftBlob, rightBlob] = await Promise.all([
      canvasToBlob(leftCanvas, 'image/jpeg', 0.94),
      canvasToBlob(rightCanvas, 'image/jpeg', 0.94),
    ]);

    return [leftBlob, rightBlob];
  });
}

/**
 * Estimates initial 4-corner quadrilateral for a paper photo using border contrast detection.
 */
export async function detectPaperQuad(fileOrUrl, rotationDeg = 0) {
  return withSourceUrl(fileOrUrl, async (srcUrl) => {
    const img = await loadImage(srcUrl);
    const canvas = renderOrientedCanvas(img, rotationDeg, 0, 900);
    const previewUrl = canvas.toDataURL('image/png');
    const rect = await detectCardCropRect(previewUrl);
    if (rect.detected) {
      return [
        { x: rect.x, y: rect.y },
        { x: rect.x + rect.w, y: rect.y },
        { x: rect.x + rect.w, y: rect.y + rect.h },
        { x: rect.x, y: rect.y + rect.h },
      ];
    }
    return [
      { x: 0.04, y: 0.04 },
      { x: 0.96, y: 0.04 },
      { x: 0.96, y: 0.96 },
      { x: 0.04, y: 0.96 },
    ];
  });
}
