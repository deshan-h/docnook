import {
  Camera,
  Download,
  Eraser,
  Eye,
  FileImage,
  FileUp,
  Loader2,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import FeedbackBanner from '../components/FeedbackBanner';
import PdfViewerModal from '../components/PdfViewerModal';
import RibbonButton from '../components/RibbonButton';
import ToolEmptyState from '../components/ToolEmptyState';
import {
  buildDocNookFilename,
  downloadBlob,
  downloadPdfBytes,
  printPdfBytesInBrowser,
} from '../utils/browserFileActions';
import { buildRepeatedSheetPdf, SHEET_PAPERS } from '../utils/sheetGridPdf';

const PHOTO_PRESETS = {
  'sl-passport': { label: 'SL Passport / Visa (35 × 45 mm)', wMm: 35, hMm: 45 },
  'us-visa': { label: 'US / Global 2×2 in (51 × 51 mm)', wMm: 51, hMm: 51 },
  'dl-nic': { label: 'Driving License / ID (30 × 40 mm)', wMm: 30, hMm: 40 },
  stamp: { label: 'Mini Stamp Photo (25 × 30 mm)', wMm: 25, hMm: 30 },
};

const COUNT_OPTIONS = [
  { id: '4', label: '4 Copies', count: 4 },
  { id: '6', label: '6 Copies', count: 6 },
  { id: '8', label: '8 Copies', count: 8 },
  { id: '12', label: '12 Copies', count: 12 },
  { id: 'fill', label: 'Auto Fill Page', count: null },
];

export default function PassportPhotoTool() {
  const [photoSrc, setPhotoSrc] = useState('');
  const [photoMeta, setPhotoMeta] = useState({ width: 0, height: 0, name: '' });
  const [presetId, setPresetId] = useState('sl-passport');
  const [paperId, setPaperId] = useState('photo-4x6-landscape');
  const [countId, setCountId] = useState('8');

  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0); // -1..1
  const [panY, setPanY] = useState(0); // -1..1
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [showGuide, setShowGuide] = useState(true);

  const [gapMm, setGapMm] = useState(3);
  const [marginMm, setMarginMm] = useState(4);
  const [showBorder, setShowBorder] = useState(false);
  const [showCutMarks, setShowCutMarks] = useState(true);

  const [busyAction, setBusyAction] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerGenerating, setViewerGenerating] = useState(false);
  const [previewBytes, setPreviewBytes] = useState(null);

  const draggingRef = useRef(null);
  const imgRef = useRef(null);
  const fileInputRef = useRef(null);
  const urlRef = useRef('');

  const preset = PHOTO_PRESETS[presetId] || PHOTO_PRESETS['sl-passport'];
  const paper = SHEET_PAPERS[paperId] || SHEET_PAPERS['photo-4x6-landscape'];
  const countOption = COUNT_OPTIONS.find((c) => c.id === countId) || COUNT_OPTIONS[2];

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  const gridStats = useMemo(() => {
    const usableW = Math.max(10, paper.wMm - 2 * marginMm);
    const usableH = Math.max(10, paper.hMm - 2 * marginMm);
    const cols = Math.max(1, Math.floor((usableW + gapMm) / (preset.wMm + gapMm)));
    const rows = Math.max(1, Math.floor((usableH + gapMm) / (preset.hMm + gapMm)));
    const maxPerPage = cols * rows;
    const totalCount = countOption.count ?? maxPerPage;
    return { cols, rows, maxPerPage, totalCount };
  }, [paper, marginMm, gapMm, preset, countOption]);

  const handleLoadFile = (file) => {
    if (!file || !file.type.startsWith('image/')) {
      setFeedback({ type: 'error', message: 'Please upload a JPG, PNG, or WebP portrait photo.' });
      return;
    }

    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const url = URL.createObjectURL(file);
    urlRef.current = url;

    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setPhotoMeta({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        name: file.name.replace(/\.[^.]+$/, ''),
      });
      setPhotoSrc(url);
      setZoom(1);
      setPanX(0);
      setPanY(0);
      setFeedback(null);
    };
    img.onerror = () => {
      setFeedback({ type: 'error', message: 'Unable to decode uploaded image.' });
    };
    img.src = url;
  };

  const renderCroppedCanvas = () => {
    const img = imgRef.current;
    if (!img) throw new Error('Upload a portrait photo first.');

    // 300 DPI exact millimeter pixel dimensions
    const pxPerMm = 300 / 25.4;
    const outW = Math.max(120, Math.round(preset.wMm * pxPerMm));
    const outH = Math.max(120, Math.round(preset.hMm * pxPerMm));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);

    const bPct = 100 + brightness;
    const cPct = 100 + contrast;
    if (brightness !== 0 || contrast !== 0) {
      ctx.filter = `brightness(${bPct}%) contrast(${cPct}%)`;
    }

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const baseScale = Math.max(outW / srcW, outH / srcH);
    const scale = baseScale * zoom;
    const drawW = srcW * scale;
    const drawH = srcH * scale;

    const maxShiftX = Math.max(0, (drawW - outW) / 2);
    const maxShiftY = Math.max(0, (drawH - outH) / 2);
    const dx = (outW - drawW) / 2 + panX * maxShiftX;
    const dy = (outH - drawH) / 2 + panY * maxShiftY;

    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.filter = 'none';
    return canvas;
  };

  const buildSheetPdfBytes = async () => {
    const canvas = renderCroppedCanvas();
    const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

    return buildRepeatedSheetPdf({
      imagePngBytes: pngBytes,
      paperWMm: paper.wMm,
      paperHMm: paper.hMm,
      maxCount: gridStats.totalCount,
      cellWMm: preset.wMm,
      cellHMm: preset.hMm,
      marginMm,
      gapMm,
      showBorder,
      showCutMarks,
    });
  };

  const handleDownloadSheet = async () => {
    setBusyAction('pdf');
    setFeedback(null);
    try {
      const bytes = await buildSheetPdfBytes();
      const filename = buildDocNookFilename(
        photoMeta.name || 'Photo',
        `${presetId}-Sheet`,
        'pdf',
        'Photo'
      );
      downloadPdfBytes(bytes, filename);
      setFeedback({
        type: 'success',
        message: `Downloaded ${filename} (${gridStats.totalCount} photos).`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'PDF generation failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadSingleJpg = async () => {
    setBusyAction('jpg');
    setFeedback(null);
    try {
      const canvas = renderCroppedCanvas();
      const jpgBlob = await new Promise((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.94)
      );
      const outName = buildDocNookFilename(photoMeta.name || 'Photo', presetId, 'jpg', 'Photo');
      downloadBlob(jpgBlob, outName);
      setFeedback({
        type: 'success',
        message: `Saved digital 300 DPI JPG (${canvas.width}×${canvas.height} px).`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'JPG export failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreview = async () => {
    setViewerOpen(true);
    setViewerGenerating(true);
    try {
      const bytes = await buildSheetPdfBytes();
      setPreviewBytes(bytes);
    } catch (error) {
      setViewerOpen(false);
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Preview failed.',
      });
    } finally {
      setViewerGenerating(false);
    }
  };

  const handlePrint = async () => {
    setBusyAction('print');
    try {
      const bytes = await buildSheetPdfBytes();
      printPdfBytesInBrowser(bytes);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Print failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleClear = () => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = '';
    }
    imgRef.current = null;
    setPhotoSrc('');
    setPhotoMeta({ width: 0, height: 0, name: '' });
    setPreviewBytes(null);
    setFeedback(null);
  };

  const handleCropPointerDown = (e) => {
    if (!photoSrc) return;
    draggingRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origPanX: panX,
      origPanY: panY,
    };
  };

  const handleCropPointerMove = (e) => {
    if (!draggingRef.current) return;
    const dx = (e.clientX - draggingRef.current.startX) / 90;
    const dy = (e.clientY - draggingRef.current.startY) / 90;
    setPanX(Math.max(-1, Math.min(1, draggingRef.current.origPanX + dx)));
    setPanY(Math.max(-1, Math.min(1, draggingRef.current.origPanY + dy)));
  };

  const handleCropPointerUp = () => {
    draggingRef.current = null;
  };

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Unified Action Ribbon Toolbar */}
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) handleLoadFile(f);
              }}
            />

            <RibbonButton
              icon={FileUp}
              label={photoSrc ? 'Change Photo' : 'Upload Photo'}
              accent="text-indigo-600 dark:text-indigo-400"
              onClick={() => fileInputRef.current?.click()}
            />

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            <RibbonButton
              icon={Camera}
              label="Passport"
              active={presetId === 'sl-passport'}
              onClick={() => setPresetId('sl-passport')}
              title="35 × 45 mm SL Passport & Visa"
            />
            <RibbonButton
              icon={Camera}
              label="2×2 in"
              active={presetId === 'us-visa'}
              onClick={() => setPresetId('us-visa')}
              title="51 × 51 mm US/Global Visa"
            />
            <RibbonButton
              icon={Camera}
              label="ID / DL"
              active={presetId === 'dl-nic'}
              onClick={() => setPresetId('dl-nic')}
              title="30 × 40 mm Driving License"
            />

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            <RibbonButton
              icon={RotateCcw}
              label="Reset Crop"
              disabled={!photoSrc}
              onClick={() => {
                setZoom(1);
                setPanX(0);
                setPanY(0);
                setBrightness(0);
                setContrast(0);
              }}
            />
            <RibbonButton
              icon={Eraser}
              label="Clear"
              accent="text-rose-600 dark:text-rose-400"
              disabled={!photoSrc}
              onClick={handleClear}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {gridStats.totalCount} Photos ({gridStats.cols}&times;{gridStats.rows})
            </span>

            <button
              type="button"
              disabled={!photoSrc || busyAction !== null}
              onClick={handleDownloadSingleJpg}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              title="Download single cropped 300 DPI JPG for online portals"
            >
              <FileImage className="h-3.5 w-3.5 text-emerald-600" />
              Single JPG
            </button>

            <button
              type="button"
              disabled={!photoSrc || busyAction !== null}
              onClick={handlePreview}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Eye className="h-3.5 w-3.5" />
              Preview
            </button>

            <button
              type="button"
              disabled={!photoSrc || busyAction !== null}
              onClick={handlePrint}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>

            <button
              type="button"
              disabled={!photoSrc || busyAction !== null}
              onClick={handleDownloadSheet}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {busyAction === 'pdf' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Download Sheet
            </button>
          </div>
        </div>

        {/* Inline Parameters Row */}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Photo Size
            </span>
            <select
              value={presetId}
              onChange={(e) => setPresetId(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {Object.entries(PHOTO_PRESETS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Paper
            </span>
            <select
              value={paperId}
              onChange={(e) => setPaperId(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {Object.entries(SHEET_PAPERS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Copies
            </span>
            <select
              value={countId}
              onChange={(e) => setCountId(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {COUNT_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Margin
            </span>
            <input
              type="number"
              min={2}
              max={25}
              value={marginMm}
              onChange={(e) => setMarginMm(Number(e.target.value))}
              className="w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
            />
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Gap
            </span>
            <input
              type="number"
              min={1}
              max={15}
              value={gapMm}
              onChange={(e) => setGapMm(Number(e.target.value))}
              className="w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showCutMarks}
              onChange={(e) => setShowCutMarks(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Cut Marks</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showBorder}
              onChange={(e) => setShowBorder(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Border</span>
          </label>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Full-Width Interactive Framing & Sheet Preview */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const f = e.dataTransfer?.files?.[0];
          if (f) handleLoadFile(f);
        }}
        className={`flex min-h-0 flex-1 flex-col overflow-y-auto rounded-lg border bg-white p-4 transition dark:bg-slate-900 ${
          dragActive
            ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {!photoSrc ? (
          <ToolEmptyState
            icon={Camera}
            tone="rose"
            title="Passport & Studio ID Photo Sheet Maker"
            description={'Upload any portrait photo, frame it to exact Passport (35×45mm), Driving License, or 2×2" proportions, and export a 4×6 / A4 print sheet or single 300 DPI JPG.'}
            actionLabel="Choose Portrait Photo"
            onAction={() => fileInputRef.current?.click()}
          />
        ) : (
          <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-6 md:grid-cols-12">
            {/* Interactive Portrait Frame */}
            <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950/60 md:col-span-6">
              <div className="mb-2 flex w-full items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                <span>
                  Drag Photo to Frame ({preset.wMm} &times; {preset.hMm} mm)
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                  <input
                    type="checkbox"
                    checked={showGuide}
                    onChange={(e) => setShowGuide(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Face Guide
                </label>
              </div>

              <div
                onPointerDown={handleCropPointerDown}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerLeave={handleCropPointerUp}
                style={{ aspectRatio: `${preset.wMm} / ${preset.hMm}` }}
                className="relative w-60 max-w-full cursor-move select-none overflow-hidden rounded-md border-2 border-indigo-500 bg-white shadow-md"
              >
                <img
                  src={photoSrc}
                  alt="Framing preview"
                  draggable={false}
                  style={{
                    transform: `translate(${panX * 22}%, ${panY * 22}%) scale(${zoom})`,
                    filter: `brightness(${100 + brightness}%) contrast(${100 + contrast}%)`,
                  }}
                  className="h-full w-full object-cover transition-transform duration-75"
                />

                {showGuide && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="h-[62%] w-[56%] -translate-y-2 rounded-full border border-dashed border-emerald-400/90 shadow-xs" />
                  </div>
                )}
              </div>

              <div className="mt-4 w-full max-w-xs space-y-2.5 text-xs">
                <label className="flex items-center justify-between gap-3">
                  <span className="w-20 font-semibold text-slate-600 dark:text-slate-400">
                    Zoom
                  </span>
                  <input
                    type="range"
                    min={100}
                    max={250}
                    value={Math.round(zoom * 100)}
                    onChange={(e) => setZoom(Number(e.target.value) / 100)}
                    className="flex-1 accent-indigo-600"
                  />
                  <span className="w-11 text-right font-mono tabular-nums">
                    {Math.round(zoom * 100)}%
                  </span>
                </label>

                <label className="flex items-center justify-between gap-3">
                  <span className="w-20 font-semibold text-slate-600 dark:text-slate-400">
                    Bright
                  </span>
                  <input
                    type="range"
                    min={-30}
                    max={40}
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    className="flex-1 accent-indigo-600"
                  />
                  <span className="w-11 text-right font-mono tabular-nums">
                    {brightness > 0 ? `+${brightness}` : brightness}
                  </span>
                </label>

                <label className="flex items-center justify-between gap-3">
                  <span className="w-20 font-semibold text-slate-600 dark:text-slate-400">
                    Contrast
                  </span>
                  <input
                    type="range"
                    min={-25}
                    max={40}
                    value={contrast}
                    onChange={(e) => setContrast(Number(e.target.value))}
                    className="flex-1 accent-indigo-600"
                  />
                  <span className="w-11 text-right font-mono tabular-nums">
                    {contrast > 0 ? `+${contrast}` : contrast}
                  </span>
                </label>
              </div>
            </div>

            {/* Print Sheet Layout Visual Summary */}
            <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950/60 md:col-span-6">
              <div className="mb-3 flex w-full items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                <span>Print Sheet Preview</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-500">
                  {paper.wMm} &times; {paper.hMm} mm
                </span>
              </div>

              <div
                style={{ aspectRatio: `${paper.wMm} / ${paper.hMm}` }}
                className="flex max-h-80 w-full max-w-80 items-start justify-center overflow-hidden rounded border border-slate-300 bg-white p-2.5 shadow-inner dark:border-slate-700"
              >
                <div
                  style={{
                    gridTemplateColumns: `repeat(${gridStats.cols}, minmax(0, 1fr))`,
                    gap: `${Math.max(2, gapMm)}px`,
                  }}
                  className="grid w-full"
                >
                  {Array.from({ length: Math.min(gridStats.totalCount, gridStats.maxPerPage) }).map(
                    (_, idx) => (
                      <div
                        key={idx}
                        style={{ aspectRatio: `${preset.wMm} / ${preset.hMm}` }}
                        className={`overflow-hidden bg-slate-100 ${
                          showBorder ? 'border border-slate-400' : ''
                        }`}
                      >
                        <img
                          src={photoSrc}
                          alt=""
                          style={{
                            transform: `translate(${panX * 22}%, ${panY * 22}%) scale(${zoom})`,
                            filter: `brightness(${100 + brightness}%) contrast(${100 + contrast}%)`,
                          }}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )
                  )}
                </div>
              </div>

              <p className="mt-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
                Prints {gridStats.totalCount} crisp 300 DPI copies ({preset.wMm}&times;{preset.hMm} mm each). Use <strong>Single JPG</strong> for online visa / passport / exam portals.
              </p>
            </div>
          </div>
        )}
      </section>

      <PdfViewerModal
        isOpen={viewerOpen}
        pdfBytes={previewBytes}
        isGenerating={viewerGenerating}
        onClose={() => setViewerOpen(false)}
        onDownload={() =>
          previewBytes &&
          downloadPdfBytes(
            previewBytes,
            buildDocNookFilename(photoMeta.name || 'Photo', `${presetId}-Sheet`, 'pdf', 'Photo')
          )
        }
        onPrint={() => previewBytes && printPdfBytesInBrowser(previewBytes)}
      />
    </div>
  );
}
