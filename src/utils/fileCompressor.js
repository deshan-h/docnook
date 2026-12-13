import { PDFDocument } from 'pdf-lib';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

export function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas encoding failed'));
      },
      mimeType,
      quality
    );
  });
}

async function loadImageElement(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not decode image "${file.name}"`));
      el.src = url;
    });
    return {
      img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function drawScaledImage(img, targetW, targetH, mimeType) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetW));
  canvas.height = Math.max(1, Math.round(targetH));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Compresses a JPG/PNG/WebP image to stay cleanly under `targetBytes`.
 */
export async function compressImageToTarget(
  file,
  targetBytes,
  {
    outputFormat = 'auto', // 'auto' | 'jpeg' | 'webp' | 'original'
    skipIfUnder = true,
  } = {}
) {
  if (skipIfUnder && file.size <= targetBytes) {
    const buf = await file.arrayBuffer();
    return {
      bytes: new Uint8Array(buf),
      blob: file,
      outputName: file.name,
      mimeType: file.type || 'image/jpeg',
      skipped: true,
    };
  }

  let targetMime = 'image/jpeg';
  if (outputFormat === 'webp') {
    targetMime = 'image/webp';
  } else if (outputFormat === 'original') {
    if (file.type === 'image/png') targetMime = 'image/png';
    else if (file.type === 'image/webp') targetMime = 'image/webp';
    else targetMime = 'image/jpeg';
  }

  const loaded = await loadImageElement(file);
  try {
    const { img, width: origW, height: origH } = loaded;
    const baseName = file.name.replace(/\.[^.]+$/, '');
    const ext =
      targetMime === 'image/png' ? 'png' : targetMime === 'image/webp' ? 'webp' : 'jpg';
    const outputName = `${baseName}-compressed.${ext}`;

    // Cap overly huge camera photos initially at 3200px max side
    const initialCap = Math.min(1, 3200 / Math.max(origW, origH));
    const scaleSteps = [initialCap, initialCap * 0.8, initialCap * 0.62, initialCap * 0.45, initialCap * 0.32, initialCap * 0.22];

    let bestBlob = null;

    for (const scale of scaleSteps) {
      const canvas = drawScaledImage(img, origW * scale, origH * scale, targetMime);

      if (targetMime === 'image/png') {
        const blob = await canvasToBlob(canvas, 'image/png');
        bestBlob = blob;
        if (blob.size <= targetBytes) break;
        continue;
      }

      // Binary search quality between 0.42 and 0.94
      let low = 0.42;
      let high = 0.94;
      let stepBest = null;

      // Quick check at high quality first
      const highBlob = await canvasToBlob(canvas, targetMime, high);
      if (highBlob.size <= targetBytes) {
        bestBlob = highBlob;
        break;
      }

      // Quick check at minimum quality before binary searching
      const lowBlob = await canvasToBlob(canvas, targetMime, low);
      if (lowBlob.size > targetBytes) {
        bestBlob = lowBlob;
        continue; // need smaller dimensions
      }

      stepBest = lowBlob;
      for (let iter = 0; iter < 5; iter += 1) {
        const mid = (low + high) / 2;
        const candidate = await canvasToBlob(canvas, targetMime, mid);
        if (candidate.size <= targetBytes) {
          stepBest = candidate;
          low = mid;
        } else {
          high = mid;
        }
      }

      bestBlob = stepBest;
      if (bestBlob && bestBlob.size <= targetBytes) {
        break;
      }
    }

    const bytes = new Uint8Array(await bestBlob.arrayBuffer());
    return {
      bytes,
      blob: bestBlob,
      outputName,
      mimeType: targetMime,
      skipped: false,
    };
  } finally {
    loaded.cleanup();
  }
}

async function encodePdfPass(pdfDoc, { dpiScale, quality, onPageProgress }) {
  const outPdf = await PDFDocument.create();
  const totalPages = pdfDoc.numPages;

  for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
    if (onPageProgress) {
      onPageProgress(pageNum, totalPages);
    }

    const page = await pdfDoc.getPage(pageNum);
    const origViewport = page.getViewport({ scale: 1 });
    const renderViewport = page.getViewport({ scale: dpiScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(renderViewport.width));
    canvas.height = Math.max(1, Math.floor(renderViewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;

    const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
    const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
    const embeddedJpg = await outPdf.embedJpg(jpgBytes);

    const outPage = outPdf.addPage([origViewport.width, origViewport.height]);
    outPage.drawImage(embeddedJpg, {
      x: 0,
      y: 0,
      width: origViewport.width,
      height: origViewport.height,
    });
  }

  return outPdf.save({ useObjectStreams: true });
}

/**
 * Compresses a PDF to stay under `targetBytes` by adaptively adjusting render DPI and JPEG quality.
 */
export async function compressPdfToTarget(
  file,
  targetBytes,
  { skipIfUnder = true, onProgress } = {}
) {
  if (skipIfUnder && file.size <= targetBytes) {
    const buf = await file.arrayBuffer();
    return {
      bytes: new Uint8Array(buf),
      blob: file,
      outputName: file.name,
      mimeType: 'application/pdf',
      skipped: true,
    };
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const pdfDoc = await getDocument({ data: rawBytes.slice() }).promise;

  try {
    const numPages = Math.max(1, pdfDoc.numPages);
    const budgetPerPage = (targetBytes * 0.9) / numPages;

    // Choose sensible starting DPI & quality tiers based on per-page byte budget
    const attempts =
      budgetPerPage > 450 * 1024
        ? [
            { dpiScale: 150 / 72, quality: 0.78 },
            { dpiScale: 120 / 72, quality: 0.68 },
            { dpiScale: 96 / 72, quality: 0.55 },
            { dpiScale: 72 / 72, quality: 0.45 },
          ]
        : budgetPerPage > 160 * 1024
          ? [
              { dpiScale: 125 / 72, quality: 0.68 },
              { dpiScale: 100 / 72, quality: 0.56 },
              { dpiScale: 80 / 72, quality: 0.46 },
              { dpiScale: 64 / 72, quality: 0.38 },
            ]
          : [
              { dpiScale: 96 / 72, quality: 0.55 },
              { dpiScale: 78 / 72, quality: 0.44 },
              { dpiScale: 60 / 72, quality: 0.36 },
            ];

    let bestBytes = null;

    for (let a = 0; a < attempts.length; a += 1) {
      const attempt = attempts[a];
      const candidateBytes = await encodePdfPass(pdfDoc, {
        dpiScale: attempt.dpiScale,
        quality: attempt.quality,
        onPageProgress: (cur, tot) => {
          if (onProgress) onProgress(`Pass ${a + 1}: page ${cur}/${tot}`);
        },
      });

      if (!bestBytes || candidateBytes.length < bestBytes.length) {
        bestBytes = candidateBytes;
      }

      if (candidateBytes.length <= targetBytes) {
        bestBytes = candidateBytes;
        break;
      }
    }

    const baseName = file.name.replace(/\.pdf$/i, '');
    const blob = new Blob([bestBytes], { type: 'application/pdf' });

    return {
      bytes: bestBytes,
      blob,
      outputName: `${baseName}-compressed.pdf`,
      mimeType: 'application/pdf',
      pageCount: numPages,
      skipped: false,
    };
  } finally {
    await pdfDoc.destroy().catch(() => {});
  }
}
