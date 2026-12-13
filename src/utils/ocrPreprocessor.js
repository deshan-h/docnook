import { loadImage } from './documentImageProcessor';

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function buildIntegral(gray, w, h) {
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
  return integral;
}

function boxMean(integral, w, h, cx, cy, r) {
  const x0 = Math.max(0, cx - r);
  const y0 = Math.max(0, cy - r);
  const x1 = Math.min(w - 1, cx + r);
  const y1 = Math.min(h - 1, cy + r);
  const stride = w + 1;
  const sum =
    integral[(y1 + 1) * stride + (x1 + 1)] -
    integral[y0 * stride + (x1 + 1)] -
    integral[(y1 + 1) * stride + x0] +
    integral[y0 * stride + x0];
  return sum / ((x1 - x0 + 1) * (y1 - y0 + 1));
}

function applyUnsharpGray(gray, w, h, amount = 0.35) {
  if (amount <= 0) return gray;
  const out = new Uint8Array(gray.length);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = y * w + x;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        out[idx] = gray[idx];
        continue;
      }
      const blur =
        (gray[idx - w - 1] +
          gray[idx - w] +
          gray[idx - w + 1] +
          gray[idx - 1] +
          gray[idx] +
          gray[idx + 1] +
          gray[idx + w - 1] +
          gray[idx + w] +
          gray[idx + w + 1]) /
        9;
      out[idx] = clampByte(gray[idx] + amount * (gray[idx] - blur));
    }
  }
  return out;
}

/**
 * Prepares an image specifically for Tesseract LSTM OCR:
 * - applies rotation and optional normalized crop region
 * - smartly upscales low-res screenshots/small text toward ~2000px
 * - auto-inverts dark UI screenshots (white text on dark background)
 * - normalizes uneven lighting softly without breaking thin Sinhala/English strokes
 * - adds a clean white border so edge characters aren't clipped by OCR
 */
export async function preprocessImageForOcr(
  fileOrUrl,
  {
    rotationDeg = 0,
    cropRect = null,
    mode = 'auto-clean', // 'auto-clean' | 'high-contrast' | 'original'
    upscale = true,
    autoInvertDark = true,
    paddingPx = 32,
  } = {}
) {
  const isBlob = fileOrUrl instanceof Blob;
  const objUrl = isBlob ? URL.createObjectURL(fileOrUrl) : null;
  const srcUrl = objUrl || fileOrUrl;

  try {
    const img = await loadImage(srcUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;

    const rot = ((Number(rotationDeg) || 0) % 360 + 360) % 360;
    const swap = rot === 90 || rot === 270;
    const orientedW = swap ? srcH : srcW;
    const orientedH = swap ? srcW : srcH;

    // 1. Render upright oriented canvas first (capped cleanly)
    const orientedCanvas = document.createElement('canvas');
    orientedCanvas.width = orientedW;
    orientedCanvas.height = orientedH;
    const oCtx = orientedCanvas.getContext('2d');
    oCtx.fillStyle = '#ffffff';
    oCtx.fillRect(0, 0, orientedW, orientedH);
    oCtx.translate(orientedW / 2, orientedH / 2);
    oCtx.rotate((rot * Math.PI) / 180);
    oCtx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);

    // 2. Determine crop rectangle in oriented pixels
    const sx = cropRect ? Math.max(0, Math.round(cropRect.x * orientedW)) : 0;
    const sy = cropRect ? Math.max(0, Math.round(cropRect.y * orientedH)) : 0;
    const sw = cropRect
      ? Math.max(20, Math.min(orientedW - sx, Math.round(cropRect.w * orientedW)))
      : orientedW;
    const sh = cropRect
      ? Math.max(20, Math.min(orientedH - sy, Math.round(cropRect.h * orientedH)))
      : orientedH;

    // 3. Smart upscale for crisp LSTM glyph height (~2000px longest edge target)
    let scale = 1;
    const maxCropSide = Math.max(sw, sh);
    if (upscale && maxCropSide < 2000) {
      scale = Math.min(2.6, 2000 / Math.max(1, maxCropSide));
    } else if (maxCropSide > 2800) {
      scale = 2800 / maxCropSide;
    }

    const workW = Math.max(24, Math.round(sw * scale));
    const workH = Math.max(24, Math.round(sh * scale));

    const workCanvas = document.createElement('canvas');
    workCanvas.width = workW;
    workCanvas.height = workH;
    const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    wCtx.fillStyle = '#ffffff';
    wCtx.fillRect(0, 0, workW, workH);
    wCtx.imageSmoothingEnabled = true;
    wCtx.imageSmoothingQuality = 'high';
    wCtx.drawImage(orientedCanvas, sx, sy, sw, sh, 0, 0, workW, workH);

    let invertedDark = false;

    if (mode !== 'original') {
      const imgData = wCtx.getImageData(0, 0, workW, workH);
      const data = imgData.data;
      const total = workW * workH;
      let gray = new Uint8Array(total);
      const hist = new Uint32Array(256);

      for (let i = 0; i < total; i += 1) {
        const p = i * 4;
        const l = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
        gray[i] = l;
        hist[l] += 1;
      }

      // Compute histogram percentiles to detect dark-mode UI or low contrast
      let darkCount = 0;
      for (let b = 0; b < 95; b += 1) darkCount += hist[b];
      let acc = 0;
      let p5 = 0;
      let p95 = 255;
      for (let b = 0; b < 256; b += 1) {
        acc += hist[b];
        if (acc >= total * 0.05 && p5 === 0) p5 = b;
        if (acc >= total * 0.95) {
          p95 = b;
          break;
        }
      }

      if (autoInvertDark && darkCount / total > 0.58 && p95 > 135) {
        invertedDark = true;
        for (let i = 0; i < total; i += 1) {
          gray[i] = 255 - gray[i];
        }
      }

      // Smooth shadow / illumination removal using local mean
      const radius = Math.max(16, Math.min(54, Math.round(Math.min(workW, workH) * 0.032)));
      const integral = buildIntegral(gray, workW, workH);
      const normalized = new Uint8Array(total);

      const whiteLift = mode === 'high-contrast' ? 215 : 228;
      const contrastBoost = mode === 'high-contrast' ? 1.55 : 1.25;

      for (let y = 0; y < workH; y += 1) {
        for (let x = 0; x < workW; x += 1) {
          const idx = y * workW + x;
          const localBg = Math.max(55, boxMean(integral, workW, workH, x, y, radius) + 14);
          // Normalize pixel relative to surrounding paper illumination
          let val = (gray[idx] / localBg) * 246;
          // Gentle levels curve around midtones preserving thin anti-aliased strokes
          val = (val - 135) * contrastBoost + 135;
          if (val >= whiteLift) val = 255;
          normalized[idx] = clampByte(val);
        }
      }

      // Stretch lowest ink level gently if photo was washed out
      const finalGray = applyUnsharpGray(
        normalized,
        workW,
        workH,
        mode === 'high-contrast' ? 0.5 : 0.35
      );

      for (let i = 0; i < total; i += 1) {
        const p = i * 4;
        const g = finalGray[i];
        data[p] = g;
        data[p + 1] = g;
        data[p + 2] = g;
        data[p + 3] = 255;
      }
      wCtx.putImageData(imgData, 0, 0);
    }

    // 4. Wrap with quiet white margin for border glyph accuracy
    const pad = Math.max(0, paddingPx);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = workW + pad * 2;
    outCanvas.height = workH + pad * 2;
    const outCtx = outCanvas.getContext('2d');
    outCtx.fillStyle = '#ffffff';
    outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
    outCtx.drawImage(workCanvas, pad, pad);

    const blob = await new Promise((resolve, reject) => {
      outCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('OCR prep failed'))), 'image/png');
    });

    return {
      blob,
      previewDataUrl: outCanvas.toDataURL('image/jpeg', 0.88),
      width: outCanvas.width,
      height: outCanvas.height,
      invertedDark,
      scaleFactor: Number(scale.toFixed(2)),
    };
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
}
