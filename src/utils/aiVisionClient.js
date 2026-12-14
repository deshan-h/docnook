import { loadImage, renderOrientedCanvas } from './documentImageProcessor';

const AI_ENDPOINT = '/api/ai-vision';

export const AI_OCR_MAX_IMAGES = 3;
export const AI_GROQ_COOLDOWN_SECONDS = 60;

export function parseRetryAfterSeconds(errorText) {
  if (!errorText || typeof errorText !== 'string') return null;
  const match = errorText.match(/try again in\s+(\d+(?:\.\d+)?)\s*s/i);
  if (!match) return null;
  const sec = Math.ceil(Number(match[1]));
  return Number.isFinite(sec) && sec > 0 ? sec : null;
}

export function formatAiProviderLabel(provider) {
  if (!provider || typeof provider !== 'string') return 'AI Vision';
  if (provider.startsWith('gemini:')) return 'Gemini Vision';
  if (provider.startsWith('openrouter:')) return 'OpenRouter Vision';
  if (provider.startsWith('groq:')) return 'Groq Vision';
  return 'AI Vision';
}

async function encodeImageForAi(
  fileOrBlob,
  { rotationDeg = 0, cropRect = null, maxDim = 820, quality = 0.78 } = {}
) {
  const isBlob = fileOrBlob instanceof Blob;
  const objectUrl = isBlob ? URL.createObjectURL(fileOrBlob) : null;
  const srcUrl = objectUrl || fileOrBlob;

  try {
    const img = await loadImage(srcUrl);
    let canvas = renderOrientedCanvas(img, rotationDeg, 0, maxDim);

    if (
      cropRect &&
      cropRect.w > 0 &&
      cropRect.h > 0 &&
      (cropRect.w < 0.99 || cropRect.h < 0.99 || cropRect.x > 0.01 || cropRect.y > 0.01)
    ) {
      const sx = Math.max(0, Math.round(cropRect.x * canvas.width));
      const sy = Math.max(0, Math.round(cropRect.y * canvas.height));
      const sw = Math.max(1, Math.min(canvas.width - sx, Math.round(cropRect.w * canvas.width)));
      const sh = Math.max(1, Math.min(canvas.height - sy, Math.round(cropRect.h * canvas.height)));
      const cropped = document.createElement('canvas');
      cropped.width = sw;
      cropped.height = sh;
      const ctx = cropped.getContext('2d');
      ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      canvas = cropped;
    }

    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

async function postAiVision(payload, signal) {
  try {
    const res = await fetch(AI_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    const rawText = await res.text();
    let data = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }

    if (!res.ok || !data) {
      const code = data?.code || '';
      const unavailable =
        res.status === 404 ||
        res.status >= 500 ||
        code === 'AI_UNAVAILABLE' ||
        !data;
      return {
        ok: false,
        code,
        maxImagesPerCall: data?.maxImagesPerCall || null,
        unavailable,
        rateLimited: res.status === 429 || code === 'RATE_LIMITED',
        error: data?.error || `AI endpoint returned HTTP ${res.status}`,
      };
    }

    return { ok: true, data };
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      unavailable: true,
      rateLimited: false,
      error: err?.message || 'Unable to reach AI Vision service',
    };
  }
}

/**
 * Extracts high-accuracy printed or handwritten text (including Sinhala Unicode) via AI Vision.
 */
export async function aiExtractTextFromImage(
  fileOrBlob,
  { rotationDeg = 0, cropRect = null, languageHint = '', signal } = {}
) {
  if (!fileOrBlob) {
    return { ok: false, unavailable: false, rateLimited: false, error: 'Missing image file' };
  }

  const dataUrl = await encodeImageForAi(fileOrBlob, {
    rotationDeg,
    cropRect,
    maxDim: 1500,
    quality: 0.86,
  });

  const response = await postAiVision(
    {
      mode: 'ocr',
      image: { dataUrl },
      language: languageHint,
    },
    signal
  );

  if (!response.ok) return response;

  return {
    ok: true,
    provider: response.data.provider || '',
    text: response.data.text || '',
    detectedLanguage: response.data.detectedLanguage || '',
    confidence: response.data.confidence ?? 92,
  };
}
