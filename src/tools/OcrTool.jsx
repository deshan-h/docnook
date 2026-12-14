import {
  Check,
  Copy,
  Crop,
  Download,
  Eraser,
  Eye,
  FileText,
  FileUp,
  Languages,
  Loader2,
  RotateCw,
  ScanText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import FeedbackBanner from '../components/FeedbackBanner';
import RibbonButton from '../components/RibbonButton';
import ToolEmptyState from '../components/ToolEmptyState';
import { buildDocNookFilename, downloadBlob } from '../utils/browserFileActions';
import { preprocessImageForOcr } from '../utils/ocrPreprocessor';
import { renderPdfToPageImages } from '../utils/pdfPageHelper';

const OCR_LANGUAGES = [
  { id: 'eng', label: 'English' },
  { id: 'sin', label: 'සිංහල (Sinhala)' },
  { id: 'eng+sin', label: 'Sinhala + English' },
];

const PSM_MODES = [
  { id: '3', label: 'Auto Page' },
  { id: '6', label: 'Paragraph / Block' },
  { id: '4', label: 'Columns / Table' },
  { id: '11', label: 'Sparse / Card' },
];

const PREP_MODES = [
  { id: 'auto-clean', label: 'Auto Clean Gray (Best)' },
  { id: 'high-contrast', label: 'High Contrast Scan' },
  { id: 'original', label: 'Original Photo' },
];

const BEST_TESSDATA_URL = 'https://tessdata.projectnaptha.com/4.0.0_best';

let nextOcrImgId = 1;

function cleanOcrOutput(rawText) {
  return (rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export default function OcrTool() {
  const [images, setImages] = useState([]); // { id, file, name, previewUrl, rotationDeg, cropRect, processedUrl, confidence, text }
  const [activeId, setActiveId] = useState(null);
  const [language, setLanguage] = useState('eng+sin');
  const [prepMode, setPrepMode] = useState('auto-clean');
  const [psmMode, setPsmMode] = useState('6');
  const [useBestModel, setUseBestModel] = useState(true);
  const [showPreprocessed, setShowPreprocessed] = useState(false);

  const [running, setRunning] = useState(false);
  const [progressInfo, setProgressInfo] = useState('');
  const [combinedText, setCombinedText] = useState('');
  const [avgConfidence, setAvgConfidence] = useState(null);
  const [copied, setCopied] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const fileInputRef = useRef(null);
  const urlsRef = useRef(new Set());

  const activeImage = images.find((im) => im.id === activeId) || images[0] || null;

  useEffect(() => {
    const tracked = urlsRef.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
      tracked.clear();
    };
  }, []);

  const addFiles = useCallback(async (fileList) => {
    const allFiles = Array.from(fileList || []);
    const imgFiles = allFiles.filter((f) => f.type.startsWith('image/'));
    const pdfFiles = allFiles.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );

    if (imgFiles.length === 0 && pdfFiles.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Please upload JPG, PNG, WebP images or PDF pages.',
      });
      return;
    }

    const newEntries = [];
    for (const file of imgFiles) {
      const url = URL.createObjectURL(file);
      urlsRef.current.add(url);
      newEntries.push({
        id: `ocr-${nextOcrImgId++}`,
        file,
        name: file.name || `image-${nextOcrImgId}.png`,
        previewUrl: url,
        rotationDeg: 0,
        cropRect: null,
        processedUrl: '',
        confidence: null,
        text: '',
      });
    }

    if (pdfFiles.length > 0) {
      setProgressInfo('Rendering PDF pages...');
      try {
        for (const pdf of pdfFiles) {
          const buf = await pdf.arrayBuffer();
          const rendered = await renderPdfToPageImages(new Uint8Array(buf), {
            targetWidth: 1800,
            quality: 0.92,
            maxPages: 30,
          });
          for (const page of rendered.pages) {
            const res = await fetch(page.dataUrl);
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            urlsRef.current.add(url);
            newEntries.push({
              id: `ocr-${nextOcrImgId++}`,
              file: blob,
              name: `${pdf.name.replace(/\.pdf$/i, '')}-p${page.pageNumber}.jpg`,
              previewUrl: url,
              rotationDeg: 0,
              cropRect: null,
              processedUrl: '',
              confidence: null,
              text: '',
            });
          }
        }
      } catch (error) {
        setFeedback({
          type: 'error',
          message: error instanceof Error ? error.message : 'Unable to read PDF for OCR.',
        });
      } finally {
        setProgressInfo('');
      }
    }

    if (newEntries.length > 0) {
      setImages((prev) => [...prev, ...newEntries]);
      setActiveId((prev) => prev || newEntries[0].id);
      setFeedback(null);
    }
  }, []);

  // Support Ctrl+V image paste directly into the OCR tool
  useEffect(() => {
    const onPaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        addFiles(pastedFiles);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles]);

  const initOcrWorker = async () => {
    const { createWorker } = await import('tesseract.js');
    const logger = (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        setProgressInfo(`Recognizing ${Math.round(m.progress * 100)}%`);
      } else if (m.status) {
        setProgressInfo(m.status);
      }
    };

    if (useBestModel) {
      try {
        return await createWorker(language, 1, {
          langPath: BEST_TESSDATA_URL,
          logger,
        });
      } catch {
        // Gracefully fall back to standard fast CDN model if best mirror fails
      }
    }
    return createWorker(language, 1, { logger });
  };

  const buildCombinedText = (nextList) =>
    nextList.length === 1
      ? nextList[0].text
      : nextList
          .filter((im) => im.text)
          .map((im, idx) => `--- Page ${idx + 1} (${im.name}) ---\n${im.text}`)
          .join('\n\n');

  const runTesseractForItems = async (subset, updatedResults, totals) => {
    setProgressInfo(
      useBestModel ? 'Loading High-Accuracy OCR model...' : 'Loading OCR engine...'
    );
    let worker = null;
    try {
      worker = await initOcrWorker();
      await worker.setParameters({
        tessedit_pageseg_mode: psmMode,
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      });

      for (let i = 0; i < subset.length; i += 1) {
        const item = subset[i];
        setProgressInfo(`Enhancing & scanning ${i + 1}/${subset.length}...`);

        const prepared = await preprocessImageForOcr(item.file, {
          rotationDeg: item.rotationDeg,
          cropRect: item.cropRect,
          mode: prepMode,
          upscale: true,
          autoInvertDark: true,
          paddingPx: 32,
        });

        const sourceUrl = URL.createObjectURL(prepared.blob);
        let extracted = '';
        let conf = 0;
        try {
          const result = await worker.recognize(sourceUrl);
          extracted = cleanOcrOutput(result?.data?.text || '');
          conf = Math.round(Number(result?.data?.confidence) || 0);
        } finally {
          URL.revokeObjectURL(sourceUrl);
        }

        if (conf > 0) {
          totals.confSum += conf;
          totals.confCount += 1;
        }

        updatedResults.set(item.id, {
          text: extracted,
          confidence: conf,
          processedUrl: prepared.previewDataUrl,
        });
      }
    } finally {
      if (worker) await worker.terminate().catch(() => {});
    }
  };

  const runOcrOnSubset = async (targetItems) => {
    if (!targetItems || targetItems.length === 0 || running) return;
    setRunning(true);
    setFeedback(null);

    try {
      const updatedResults = new Map();
      const totals = { confSum: 0, confCount: 0 };

      await runTesseractForItems(targetItems, updatedResults, totals);

      setImages((prev) => {
        const nextList = prev.map((im) => {
          const upd = updatedResults.get(im.id);
          return upd ? { ...im, ...upd } : im;
        });
        setCombinedText(buildCombinedText(nextList));
        return nextList;
      });

      const finalAvg =
        totals.confCount > 0 ? Math.round(totals.confSum / totals.confCount) : null;
      setAvgConfidence(finalAvg);

      setFeedback({
        type: 'success',
        message: `Extracted text from ${targetItems.length} image${
          targetItems.length === 1 ? '' : 's'
        }${finalAvg ? ` (${finalAvg}% confidence)` : ''}. Tip: Drag a crop box on the image if you only want a specific paragraph.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'OCR extraction failed.',
      });
    } finally {
      setRunning(false);
      setProgressInfo('');
    }
  };

  const handleUpdateImage = (id, patch) => {
    setImages((prev) => prev.map((im) => (im.id === id ? { ...im, ...patch } : im)));
  };

  const handleRemoveImage = (id) => {
    setImages((prev) => {
      const target = prev.find((img) => img.id === id);
      if (target?.previewUrl && urlsRef.current.has(target.previewUrl)) {
        URL.revokeObjectURL(target.previewUrl);
        urlsRef.current.delete(target.previewUrl);
      }
      const rest = prev.filter((img) => img.id !== id);
      if (activeId === id) {
        setActiveId(rest[0]?.id || null);
      }
      return rest;
    });
  };

  const handleClear = () => {
    for (const u of urlsRef.current) URL.revokeObjectURL(u);
    urlsRef.current.clear();
    setImages([]);
    setActiveId(null);
    setCombinedText('');
    setAvgConfidence(null);
    setProgressInfo('');
    setFeedback(null);
  };

  const handleCopyText = async () => {
    if (!combinedText.trim()) return;
    try {
      await navigator.clipboard.writeText(combinedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadTxt = () => {
    if (!combinedText.trim()) return;
    downloadBlob(
      new Blob([combinedText], { type: 'text/plain;charset=utf-8' }),
      buildDocNookFilename(images[0]?.name || 'Text', 'OCR', 'txt', 'Text')
    );
  };

  const wordCount = combinedText.trim() ? combinedText.trim().split(/\s+/).length : 0;

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Unified Action Ribbon Toolbar */}
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf,.pdf"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) addFiles(e.target.files);
                e.target.value = '';
              }}
            />

            <RibbonButton
              icon={FileUp}
              label="Add Img/PDF"
              accent="text-indigo-600 dark:text-indigo-400"
              onClick={() => fileInputRef.current?.click()}
              title="Upload photos, PDFs, or press Ctrl+V to paste screenshots"
            />

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            {OCR_LANGUAGES.map((lang) => (
              <RibbonButton
                key={lang.id}
                icon={Languages}
                label={lang.id === 'eng+sin' ? 'Sin + Eng' : lang.id === 'sin' ? 'Sinhala' : 'English'}
                active={language === lang.id}
                onClick={() => setLanguage(lang.id)}
                title={lang.label}
              />
            ))}

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            <RibbonButton
              icon={Sparkles}
              label="Best OCR"
              active={useBestModel}
              onClick={() => setUseBestModel((v) => !v)}
              title="Use High-Accuracy 4.0.0_best local Tesseract model (recommended for Sinhala)"
            />
            <RibbonButton
              icon={Eye}
              label="Pre-View"
              active={showPreprocessed}
              disabled={!activeImage?.processedUrl}
              onClick={() => setShowPreprocessed((v) => !v)}
              title="Inspect enhanced & upscaled image sent to OCR"
            />
            <RibbonButton
              icon={ScanText}
              label={running ? 'Scanning' : 'Scan All'}
              accent="text-emerald-600 dark:text-emerald-400"
              disabled={images.length === 0 || running}
              spinning={running}
              onClick={() => runOcrOnSubset(images)}
            />
            <RibbonButton
              icon={Eraser}
              label="Clear"
              accent="text-rose-600 dark:text-rose-400"
              disabled={images.length === 0 && !combinedText}
              onClick={handleClear}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {progressInfo ? (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                <Loader2 className="h-3 w-3 animate-spin" />
                {progressInfo}
              </span>
            ) : (
              <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {avgConfidence !== null ? `${avgConfidence}% Conf · ` : ''}
                {wordCount} Words
              </span>
            )}

            <button
              type="button"
              disabled={!combinedText.trim()}
              onClick={handleCopyText}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Text'}
            </button>

            <button
              type="button"
              disabled={!combinedText.trim()}
              onClick={handleDownloadTxt}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              Save .TXT
            </button>
          </div>
        </div>

        {/* Inline OCR Tuning Parameters */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Image Cleanup
              </span>
              <select
                value={prepMode}
                onChange={(e) => setPrepMode(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {PREP_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Layout
              </span>
              <select
                value={psmMode}
                onChange={(e) => setPsmMode(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {PSM_MODES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Drag mouse on the preview to crop a specific area &middot; Single language (Sinhala or English only) is even more accurate!
          </span>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Main Split Workspace */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
        }}
        className={`grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto rounded-lg border bg-white p-4 transition dark:bg-slate-900 lg:grid-cols-12 ${
          dragActive
            ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {images.length === 0 ? (
          <ToolEmptyState
            icon={ScanText}
            tone="emerald"
            title="High-Accuracy OCR (Sinhala & English + PDF Support)"
            description="Upload photos, scanned PDFs, or press Ctrl + V to paste a screenshot. Automatically upscales small text, cleans shadows, and supports region cropping."
            actionLabel="Choose Images or PDF"
            onAction={() => fileInputRef.current?.click()}
            className="lg:col-span-12"
          />
        ) : (
          <>
            {/* Left Interactive Crop & Queue Pane */}
            <div className="flex min-h-0 flex-col gap-2.5 lg:col-span-6">
              {images.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {images.map((im, idx) => (
                    <button
                      key={im.id}
                      type="button"
                      onClick={() => setActiveId(im.id)}
                      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                        activeImage?.id === im.id
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      <span>#{idx + 1}</span>
                      <span className="max-w-28 truncate">{im.name}</span>
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveImage(im.id);
                        }}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {activeImage && (
                <OcrInteractiveImageStage
                  image={activeImage}
                  showPreprocessed={showPreprocessed}
                  running={running}
                  onRotate={() =>
                    handleUpdateImage(activeImage.id, {
                      rotationDeg: (activeImage.rotationDeg + 90) % 360,
                      cropRect: null,
                      processedUrl: '',
                    })
                  }
                  onCropChange={(rect) =>
                    handleUpdateImage(activeImage.id, { cropRect: rect })
                  }
                  onScanOne={() => runOcrOnSubset([activeImage])}
                  onRemove={() => handleRemoveImage(activeImage.id)}
                />
              )}
            </div>

            {/* Right Editable Extracted Text Pane */}
            <div className="flex min-h-0 flex-col gap-2 lg:col-span-6">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-indigo-600" />
                  Extracted Text ({OCR_LANGUAGES.find((l) => l.id === language)?.label})
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  {combinedText.length} chars
                </span>
              </div>

              <textarea
                value={combinedText}
                onChange={(e) => setCombinedText(e.target.value)}
                placeholder='Click "Scan All" (or "Scan This") to extract text. For best Sinhala accuracy, select "Sinhala" only when there is no English, and drag a box over just the paragraph you want!'
                className="min-h-80 flex-1 resize-none rounded-lg border border-slate-300 bg-slate-50/40 p-3.5 text-sm leading-relaxed text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:focus:bg-slate-950"
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function OcrInteractiveImageStage({
  image,
  showPreprocessed,
  running,
  onRotate,
  onCropChange,
  onScanOne,
  onRemove,
}) {
  const [draftBox, setDraftBox] = useState(null);
  const startRef = useRef(null);
  const containerRef = useRef(null);

  const getNormPoint = (e) => {
    const rect = containerRef.current.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handlePointerDown = (e) => {
    if (showPreprocessed || image.rotationDeg !== 0) return;
    startRef.current = getNormPoint(e);
    setDraftBox(null);
  };

  const handlePointerMove = (e) => {
    if (!startRef.current) return;
    const cur = getNormPoint(e);
    const x = Math.min(startRef.current.x, cur.x);
    const y = Math.min(startRef.current.y, cur.y);
    const w = Math.abs(cur.x - startRef.current.x);
    const h = Math.abs(cur.y - startRef.current.y);
    setDraftBox({ x, y, w, h });
  };

  const handlePointerUp = () => {
    if (!startRef.current) return;
    startRef.current = null;
    if (draftBox && draftBox.w > 0.04 && draftBox.h > 0.04) {
      onCropChange(draftBox);
    }
    setDraftBox(null);
  };

  const visibleBox = draftBox || image.cropRect;
  const imgSrc =
    showPreprocessed && image.processedUrl ? image.processedUrl : image.previewUrl;

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate font-bold text-slate-700 dark:text-slate-200">
            {image.name}
          </span>
          {image.cropRect && (
            <button
              type="button"
              onClick={() => onCropChange(null)}
              className="inline-flex cursor-pointer items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-200"
            >
              <Crop className="h-3 w-3" />
              Reset Crop
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={running}
            onClick={onScanOne}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {running ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <ScanText className="h-3 w-3" />
            )}
            Scan This
          </button>
          <button
            type="button"
            onClick={onRotate}
            className="cursor-pointer rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            title="Rotate 90°"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="cursor-pointer rounded-md border border-slate-200 bg-white p-1 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800"
            title="Remove image"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex min-h-72 flex-1 items-center justify-center overflow-auto rounded border border-slate-200 bg-white p-2 dark:border-slate-800">
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className={`relative inline-block select-none ${
            !showPreprocessed && image.rotationDeg === 0
              ? 'cursor-crosshair'
              : 'cursor-default'
          }`}
        >
          <img
            src={imgSrc}
            alt={image.name}
            draggable={false}
            style={{
              transform: showPreprocessed ? 'none' : `rotate(${image.rotationDeg}deg)`,
            }}
            className="max-h-[54vh] max-w-full object-contain"
          />

          {!showPreprocessed && visibleBox && (
            <div
              style={{
                left: `${visibleBox.x * 100}%`,
                top: `${visibleBox.y * 100}%`,
                width: `${visibleBox.w * 100}%`,
                height: `${visibleBox.h * 100}%`,
              }}
              className="pointer-events-none absolute border-2 border-indigo-600 bg-indigo-500/15 shadow-xs"
            />
          )}
        </div>
      </div>
    </div>
  );
}
