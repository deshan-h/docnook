import process from 'node:process';

const GEMINI_MODELS = ['gemini-2.5-flash-lite', 'gemini-2.5-flash'];
const OPENROUTER_VISION_MODELS = ['openrouter/free'];
const GROQ_VISION_MODELS = ['qwen/qwen3.8-27b'];

// Simple per-instance in-memory sliding window rate limit to protect free-tier quotas.
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 15;
const ipHits = new Map();

function checkRateLimit(ip) {
  const now = Date.now();
  if (ipHits.size > 500) {
    for (const [k, v] of ipHits) {
      if (now - v.start > RATE_WINDOW_MS) ipHits.delete(k);
    }
  }
  const entry = ipHits.get(ip);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    ipHits.set(ip, { start: now, count: 1 });
    return true;
  }
  if (entry.count >= RATE_MAX_REQUESTS) return false;
  entry.count += 1;
  return true;
}

function getClientIp(req) {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return null;
}

function normalizeImageInput(item, idx) {
  if (!item || typeof item !== 'object') return null;
  if (typeof item.dataUrl === 'string') {
    const match = item.dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (match) {
      return {
        index: typeof item.index === 'number' ? item.index : idx,
        mimeType: match[1],
        base64: match[2],
        dataUrl: item.dataUrl,
      };
    }
  }
  if (typeof item.base64 === 'string' && item.base64.length > 0) {
    const mimeType = typeof item.mimeType === 'string' && item.mimeType.startsWith('image/')
      ? item.mimeType
      : 'image/jpeg';
    return {
      index: typeof item.index === 'number' ? item.index : idx,
      mimeType,
      base64: item.base64,
      dataUrl: `data:${mimeType};base64,${item.base64}`,
    };
  }
  return null;
}

function extractJsonObject(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function buildOcrPrompt(languageHint) {
  return [
    'Transcribe ALL readable printed or handwritten text from this document image with maximum accuracy.',
    languageHint ? `Expected language(s): ${languageHint}. Preserve Sinhala/Tamil/English Unicode characters accurately.` : '',
    'Preserve paragraph breaks, bullet lists, headings, and table rows cleanly.',
    'If text is rotated/upside-down, read it correctly in reading order.',
    'Do not add commentary or markdown code fences around the transcription.',
    '',
    'Return STRICT JSON:',
    '{',
    '  "text": "<exact extracted text>",',
    '  "detectedLanguage": "<short language tag like sin, eng, sin+eng, tam>",',
    '  "confidence": <integer 0-100>',
    '}',
  ].filter(Boolean).join('\n');
}

async function callGemini(apiKey, promptText, images) {
  const parts = [{ text: promptText }];
  images.forEach((img, idx) => {
    parts.push({ text: `Image ID ${img.index ?? idx}:` });
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.base64,
      },
    });
  });

  const isExpressKey = apiKey.startsWith('AQ.');
  const endpointBuilders = isExpressKey
    ? [
        (m) => `https://aiplatform.googleapis.com/v1/publishers/google/models/${m}:generateContent`,
        (m) => `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`,
      ]
    : [(m) => `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`];

  let lastStatus = 500;
  let lastError = 'Gemini request failed';

  for (const buildEndpoint of endpointBuilders) {
    for (const model of GEMINI_MODELS) {
      const response = await fetch(buildEndpoint(model), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const text =
          data?.candidates?.[0]?.content?.parts
            ?.map((part) => part?.text || '')
            .join('') || '';
        const parsed = extractJsonObject(text);
        if (parsed) {
          return { ok: true, provider: `gemini:${model}`, data: parsed };
        }
        lastError = 'Invalid JSON returned by Gemini';
        continue;
      }

      lastStatus = response.status;
      const errPayload = await response.text().catch(() => '');
      lastError = `Gemini ${model} HTTP ${response.status}: ${errPayload.slice(0, 260)}`;
      if (response.status === 401 || response.status === 403) {
        break;
      }
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
}

async function callOpenAiCompatibleVision({
  endpoint,
  apiKey,
  models,
  providerPrefix,
  promptText,
  images,
  useJsonFormat = true,
  extraHeaders = {},
}) {
  const content = [{ type: 'text', text: promptText }];
  images.forEach((img, idx) => {
    content.push({ type: 'text', text: `Image ID ${img.index ?? idx}:` });
    content.push({
      type: 'image_url',
      image_url: { url: img.dataUrl },
    });
  });

  let lastStatus = 500;
  const errors = [];

  for (const model of models) {
    const bodyPayload = {
      model,
      temperature: 0.1,
      messages: [{ role: 'user', content }],
    };
    if (useJsonFormat) {
      bodyPayload.response_format = { type: 'json_object' };
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...extraHeaders,
      },
      body: JSON.stringify(bodyPayload),
    });

    if (response.ok) {
      const data = await response.json();
      const text = data?.choices?.[0]?.message?.content || '';
      const parsed = extractJsonObject(text);
      if (parsed) {
        return { ok: true, provider: `${providerPrefix}:${model}`, data: parsed };
      }
      lastStatus = 502;
      errors.push(`Invalid JSON returned by ${providerPrefix} (${model})`);
      continue;
    }

    lastStatus = response.status;
    const errPayload = await response.text().catch(() => '');
    errors.push(`${providerPrefix} ${model} HTTP ${response.status}: ${errPayload.slice(0, 320)}`);
    if (response.status === 401 || response.status === 403) {
      break;
    }
  }

  return {
    ok: false,
    status: lastStatus,
    error: errors.join(' | ') || `${providerPrefix} request failed`,
  };
}

function callGroq(apiKey, promptText, images) {
  return callOpenAiCompatibleVision({
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    apiKey,
    models: GROQ_VISION_MODELS,
    providerPrefix: 'groq',
    promptText,
    images,
    useJsonFormat: true,
  });
}

function callOpenRouter(apiKey, promptText, images) {
  return callOpenAiCompatibleVision({
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    apiKey,
    models: OPENROUTER_VISION_MODELS,
    providerPrefix: 'openrouter',
    promptText,
    images,
    useJsonFormat: false,
    extraHeaders: {
      'HTTP-Referer': 'https://docnook.vercel.app',
      'X-Title': 'DocNook',
    },
  });
}

async function handleOcrWithProviders(image, languageHint, keys) {
  const prompt = buildOcrPrompt(languageHint);
  const errors = [];
  let lastStatus = 503;

  const tryOpenAiOcr = async (fn, defaultConf) => {
    const res = await fn();
    if (res.ok && typeof res.data?.text === 'string') {
      return {
        ok: true,
        provider: res.provider,
        text: res.data.text,
        detectedLanguage: res.data.detectedLanguage || '',
        confidence: typeof res.data.confidence === 'number' ? res.data.confidence : defaultConf,
      };
    }
    errors.push(res.error || 'AI OCR failed');
    lastStatus = res.status || lastStatus;
    return null;
  };

  if (keys.geminiKey) {
    const out = await tryOpenAiOcr(() => callGemini(keys.geminiKey, prompt, [image]), 92);
    if (out) return out;
  }

  if (keys.openRouterKey) {
    const out = await tryOpenAiOcr(() => callOpenRouter(keys.openRouterKey, prompt, [image]), 90);
    if (out) return out;
  }

  if (keys.groqKey) {
    const out = await tryOpenAiOcr(() => callGroq(keys.groqKey, prompt, [image]), 88);
    if (out) return out;
  }

  return {
    ok: false,
    status: lastStatus,
    error: errors.filter(Boolean).join(' | ') || 'No AI vision provider key configured or quota exceeded.',
  };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' });
    return;
  }

  if (!checkRateLimit(getClientIp(req))) {
    res.status(429).json({
      error: 'Too many AI requests. Please wait a minute and try again.',
      code: 'RATE_LIMITED',
    });
    return;
  }

  const body = parseBody(req);
  if (!body) {
    res.status(400).json({ error: 'Invalid JSON request body', code: 'BAD_REQUEST' });
    return;
  }

  if (body.mode !== 'ocr') {
    res.status(400).json({ error: 'Invalid mode (expected "ocr")', code: 'BAD_REQUEST' });
    return;
  }

  const rawImages = Array.isArray(body.images)
    ? body.images
    : body.image
      ? [body.image]
      : [];

  if (rawImages.length !== 1) {
    res.status(400).json({
      error: 'Provide exactly 1 image per OCR request.',
      code: 'BAD_REQUEST',
    });
    return;
  }

  const images = rawImages.map(normalizeImageInput).filter(Boolean);
  if (images.length === 0) {
    res.status(400).json({ error: 'No valid image payloads found', code: 'BAD_REQUEST' });
    return;
  }

  const keys = {
    geminiKey: (process.env.GEMINI_API_KEY || '').trim(),
    openRouterKey: (process.env.OPENROUTER_API_KEY || '').trim(),
    groqKey: (process.env.GROQ_API_KEY || '').trim(),
  };

  if (!keys.geminiKey && !keys.openRouterKey && !keys.groqKey) {
    res.status(503).json({
      error: 'AI Vision API keys are not configured on the server.',
      code: 'AI_UNAVAILABLE',
    });
    return;
  }

  try {
    const ocrResult = await handleOcrWithProviders(
      images[0],
      typeof body.language === 'string' ? body.language : '',
      keys
    );
    if (!ocrResult.ok) {
      res.status(ocrResult.status || 503).json({
        error: ocrResult.error,
        code: ocrResult.status === 429 ? 'RATE_LIMITED' : 'AI_UNAVAILABLE',
      });
      return;
    }

    res.status(200).json({
      mode: 'ocr',
      provider: ocrResult.provider,
      text: ocrResult.text,
      detectedLanguage: ocrResult.detectedLanguage,
      confidence: ocrResult.confidence,
    });
  } catch (err) {
    res.status(503).json({
      error: err?.message || 'AI vision processing error',
      code: 'AI_UNAVAILABLE',
    });
  }
}
