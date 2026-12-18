import {
  Check,
  Crop,
  Download,
  Eraser,
  Eye,
  FileArchive,
  FileUp,
  Loader2,
  RotateCcw,
  RotateCw,
  Scissors,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FeedbackBanner from '../components/FeedbackBanner';
import RibbonButton from '../components/RibbonButton';
import ToolEmptyState from '../components/ToolEmptyState';
import { buildDocNookFilename, downloadBlob } from '../utils/browserFileActions';
import {
  canvasToBlob,
  loadImage,
  renderOrientedCanvas,
} from '../utils/documentImageProcessor';
import { detectSmartCropRect, renderCroppedImageBlob } from '../utils/smartAutoCrop';
import { buildZipBlob } from '../utils/zipBuilder';

const CROP_MODES = [
  { id: 'auto', label: 'Smart Auto (Paper + Empty Space)' },
  { id: 'background', label: 'Remove Desk / Background' },
  { id: 'whitespace', label: 'Trim Empty / White Margins' },
];

const PADDING_OPTIONS = [
  { value: 0, label: '0% (Tight)' },
  { value: 1.5, label: '1.5% (Balanced)' },
  { value: 3, label: '3% (Comfort)' },
  { value: 5, label: '5% (Wide)' },
];

const OUTPUT_FORMATS = [
  { id: 'auto', label: 'Keep Original (JPG/PNG)' },
  { id: 'jpg', label: 'JPG (93% Quality)' },
  { id: 'png', label: 'PNG (Lossless)' },
];

const FULL_RECT = { x: 0, y: 0, w: 1, h: 1 };

let nextCropId = 1;

function calcTrimmedPercent(rect) {
  if (!rect) return 0;
  const kept = Math.max(0, Math.min(1, rect.w * rect.h));
  return Math.max(0, Math.round((1 - kept) * 100));
}

function formatStatusLabel(item) {
  const trimPct = calcTrimmedPercent(item.cropRect);
  if (item.status === 'manual') {
    return trimPct > 0 ? `Manual (-${trimPct}%)` : 'Manual';
  }
  if (item.status === 'auto') {
    const tag = item.strategy === 'background' ? 'BG Cut' : 'Trimmed';
    return trimPct > 0 ? `${tag} (-${trimPct}%)` : tag;
  }
  if (item.status === 'unchanged') {
    return 'No Trim Needed';
  }
  return 'Ready for Auto-Crop';
}

export default function BulkCropTool() {
  const [items, setItems] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [cropMode, setCropMode] = useState('auto');
  const [paddingPct, setPaddingPct] = useState(1.5);
  const [outputFormat, setOutputFormat] = useState('auto');
  const [showOverlayView, setShowOverlayView] = useState(false);

  const [busyAction, setBusyAction] = useState(null); // 'auto' | 'download' | null
  const [progressInfo, setProgressInfo] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [adjustItemId, setAdjustItemId] = useState(null);

  const fileInputRef = useRef(null);
  const urlsRef = useRef(new Set());

  const registerUrl = useCallback((url) => {
    if (url) urlsRef.current.add(url);
    return url;
  }, []);

  const revokeUrl = useCallback((url) => {
    if (url && urlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      urlsRef.current.delete(url);
    }
  }, []);

  useEffect(() => {
    const tracked = urlsRef.current;
    return () => {
      for (const u of tracked) URL.revokeObjectURL(u);
      tracked.clear();
    };
  }, []);

  const activeItem = useMemo(
    () => items.find((it) => it.id === activeId) || items[0] || null,
    [items, activeId]
  );

  const addFiles = useCallback(
    (fileList) => {
      const valid = Array.from(fileList || []).filter((f) =>
        f.type.startsWith('image/')
      );
      if (valid.length === 0) {
        setFeedback({
          type: 'error',
          message: 'Please select JPG, PNG, or WebP image files.',
        });
        return;
      }

      const added = valid.map((file) => ({
        id: `crop-${nextCropId++}`,
        file,
        name: file.name || `Image-${nextCropId}.jpg`,
        originalMimeType: file.type || 'image/jpeg',
        origPreviewUrl: registerUrl(URL.createObjectURL(file)),
        rotationDeg: 0,
        cropRect: { ...FULL_RECT },
        status: 'pending',
        strategy: 'none',
        croppedPreviewUrl: '',
        croppedBlob: null,
        croppedWidth: 0,
        croppedHeight: 0,
        origWidth: 0,
        origHeight: 0,
        croppedExt: file.type === 'image/png' ? 'png' : 'jpg',
      }));

      setItems((prev) => [...prev, ...added]);
      setActiveId((curr) => curr || added[0].id);
      setFeedback(null);
    },
    [registerUrl]
  );

  useEffect(() => {
    const onPaste = (event) => {
      const clipItems = event.clipboardData?.items;
      if (!clipItems) return;
      const pasted = [];
      for (const entry of clipItems) {
        if (entry.type.startsWith('image/')) {
          const f = entry.getAsFile();
          if (f) pasted.push(f);
        }
      }
      if (pasted.length > 0) addFiles(pasted);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles]);

  const renderAndBuildUpdatedItem = async (item, rect, nextStatus, nextStrategy) => {
    const rendered = await renderCroppedImageBlob(item.file, rect, {
      rotationDeg: item.rotationDeg,
      originalMimeType: item.originalMimeType,
      outputFormat,
    });
    revokeUrl(item.croppedPreviewUrl);
    const nextPreviewUrl = registerUrl(URL.createObjectURL(rendered.blob));
    return {
      ...item,
      cropRect: { ...rect },
      status: nextStatus,
      strategy: nextStrategy,
      croppedPreviewUrl: nextPreviewUrl,
      croppedBlob: rendered.blob,
      croppedWidth: rendered.width,
      croppedHeight: rendered.height,
      origWidth: rendered.origWidth,
      origHeight: rendered.origHeight,
      croppedExt: rendered.ext,
    };
  };

  const handleAutoCropAll = async () => {
    if (items.length === 0 || busyAction) return;
    setBusyAction('auto');
    setFeedback(null);
    setShowOverlayView(false);

    try {
      const nextItems = [];
      let trimmedCount = 0;

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        setProgressInfo(`Auto-cropping ${i + 1}/${items.length}...`);

        const detected = await detectSmartCropRect(item.file, {
          rotationDeg: item.rotationDeg,
          mode: cropMode,
          paddingPct,
        });

        const rect = detected.detected
          ? { x: detected.x, y: detected.y, w: detected.w, h: detected.h }
          : { ...FULL_RECT };
        const status = detected.detected ? 'auto' : 'unchanged';
        if (detected.detected) trimmedCount += 1;

        const updated = await renderAndBuildUpdatedItem(
          item,
          rect,
          status,
          detected.strategy
        );
        nextItems.push(updated);
      }

      setItems(nextItems);
      setFeedback({
        type: 'success',
        message: `Auto-cropped ${trimmedCount} of ${nextItems.length} image${
          nextItems.length === 1 ? '' : 's'
        }${
          trimmedCount < nextItems.length
            ? ` (${nextItems.length - trimmedCount} already clean). Click Adjust on any card to fine-tune.`
            : '. Inspect results or click Download All.'
        }`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Auto-crop processing failed.',
      });
    } finally {
      setBusyAction(null);
      setProgressInfo('');
    }
  };

  const handleApplyManualCrop = async (itemId, rect, isAuto = false) => {
    const target = items.find((it) => it.id === itemId);
    if (!target) return;
    setAdjustItemId(null);

    const isFull =
      rect.x <= 0.005 && rect.y <= 0.005 && rect.w >= 0.99 && rect.h >= 0.99;
    const status = isFull ? 'unchanged' : isAuto ? 'auto' : 'manual';
    const updated = await renderAndBuildUpdatedItem(
      target,
      rect,
      status,
      isAuto ? 'background' : 'manual'
    );
    setItems((prev) => prev.map((it) => (it.id === itemId ? updated : it)));
  };

  const handleRotateActive = async () => {
    if (!activeItem || busyAction) return;
    const nextRot = (activeItem.rotationDeg + 90) % 360;
    const rotatedBase = { ...activeItem, rotationDeg: nextRot };
    const updated = await renderAndBuildUpdatedItem(
      rotatedBase,
      { ...FULL_RECT },
      'pending',
      'none'
    );
    setItems((prev) => prev.map((it) => (it.id === activeItem.id ? updated : it)));
  };

  const handleResetAll = () => {
    if (items.length === 0 || busyAction) return;
    setItems((prev) =>
      prev.map((it) => {
        revokeUrl(it.croppedPreviewUrl);
        return {
          ...it,
          rotationDeg: 0,
          cropRect: { ...FULL_RECT },
          status: 'pending',
          strategy: 'none',
          croppedPreviewUrl: '',
          croppedBlob: null,
        };
      })
    );
    setShowOverlayView(false);
    setFeedback({ type: 'success', message: 'Reset all images to full original frames.' });
  };

  const handleRemoveItem = (id) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target) {
        revokeUrl(target.origPreviewUrl);
        revokeUrl(target.croppedPreviewUrl);
      }
      const next = prev.filter((it) => it.id !== id);
      if (activeId === id) {
        setActiveId(next[0]?.id || null);
      }
      return next;
    });
  };

  const handleClearAll = () => {
    for (const it of items) {
      revokeUrl(it.origPreviewUrl);
      revokeUrl(it.croppedPreviewUrl);
    }
    setItems([]);
    setActiveId(null);
    setFeedback(null);
  };

  const handleDownloadSingle = async (item) => {
    let blob = item.croppedBlob;
    let ext = item.croppedExt;
    if (!blob) {
      const rendered = await renderCroppedImageBlob(item.file, item.cropRect, {
        rotationDeg: item.rotationDeg,
        originalMimeType: item.originalMimeType,
        outputFormat,
      });
      blob = rendered.blob;
      ext = rendered.ext;
    }
    downloadBlob(blob, buildDocNookFilename(item.name, 'Cropped', ext, 'Image'));
  };

  const handleDownloadAll = async () => {
    if (items.length === 0 || busyAction) return;
    if (items.length === 1) {
      await handleDownloadSingle(items[0]);
      return;
    }

    setBusyAction('download');
    setFeedback(null);
    try {
      const usedNames = new Map();
      const entries = [];
      for (let i = 0; i < items.length; i += 1) {
        const it = items[i];
        setProgressInfo(`Packaging ${i + 1}/${items.length}...`);
        let blob = it.croppedBlob;
        let ext = it.croppedExt;
        if (!blob) {
          const rendered = await renderCroppedImageBlob(it.file, it.cropRect, {
            rotationDeg: it.rotationDeg,
            originalMimeType: it.originalMimeType,
            outputFormat,
          });
          blob = rendered.blob;
          ext = rendered.ext;
        }
        let filename = buildDocNookFilename(it.name, 'Cropped', ext, `Image-${i + 1}`);
        const count = usedNames.get(filename) || 0;
        usedNames.set(filename, count + 1);
        if (count > 0) {
          filename = filename.replace(/-DocNook\./, `-${count + 1}-DocNook.`);
        }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        entries.push({ name: filename, bytes });
      }

      const zipBlob = buildZipBlob(entries);
      downloadBlob(
        zipBlob,
        buildDocNookFilename('Cropped-Images', `${entries.length}pcs`, 'zip', 'Cropped')
      );
      setFeedback({
        type: 'success',
        message: `Downloaded ZIP with ${entries.length} cropped images.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Unable to create ZIP download.',
      });
    } finally {
      setBusyAction(null);
      setProgressInfo('');
    }
  };

  const croppedCount = items.filter(
    (it) => it.status === 'auto' || it.status === 'manual'
  ).length;

  const adjustItem = adjustItemId
    ? items.find((it) => it.id === adjustItemId) || null
    : null;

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
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) addFiles(e.target.files);
                e.target.value = '';
              }}
            />

            <RibbonButton
              icon={FileUp}
              label="Add Images"
              accent="text-indigo-600 dark:text-indigo-400"
              onClick={() => fileInputRef.current?.click()}
              title="Upload multiple photos, scanned papers, or paste with Ctrl+V"
            />

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            <RibbonButton
              icon={busyAction === 'auto' ? Loader2 : Wand2}
              label={busyAction === 'auto' ? 'Cropping' : 'Auto-Crop All'}
              accent="text-emerald-600 dark:text-emerald-400"
              disabled={items.length === 0 || busyAction !== null}
              spinning={busyAction === 'auto'}
              onClick={handleAutoCropAll}
              title="Automatically detect & remove empty margins or unwanted photo backgrounds on all images"
            />

            <RibbonButton
              icon={Eye}
              label="Show Cut"
              active={showOverlayView}
              disabled={items.length === 0}
              onClick={() => setShowOverlayView((v) => !v)}
              title="Toggle between final cropped result and original photo with highlighted crop frame"
            />

            <RibbonButton
              icon={Crop}
              label="Adjust"
              disabled={!activeItem || busyAction !== null}
              onClick={() => activeItem && setAdjustItemId(activeItem.id)}
              accent="text-sky-600 dark:text-sky-400"
              title="Manually draw or fine-tune crop box for the selected image"
            />

            <RibbonButton
              icon={RotateCw}
              label="Rotate"
              disabled={!activeItem || busyAction !== null}
              onClick={handleRotateActive}
              accent="text-teal-600 dark:text-teal-400"
              title="Rotate selected image 90 degrees clockwise"
            />

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            <RibbonButton
              icon={RotateCcw}
              label="Reset All"
              disabled={items.length === 0 || busyAction !== null}
              onClick={handleResetAll}
              accent="text-slate-600 dark:text-slate-300"
            />

            <RibbonButton
              icon={Eraser}
              label="Clear"
              disabled={items.length === 0 || busyAction !== null}
              onClick={handleClearAll}
              accent="text-rose-600 dark:text-rose-400"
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
                {items.length > 0
                  ? `${croppedCount}/${items.length} Cropped`
                  : '0 Images'}
              </span>
            )}

            <button
              type="button"
              disabled={items.length === 0 || busyAction !== null}
              onClick={handleDownloadAll}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {busyAction === 'download' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : items.length > 1 ? (
                <FileArchive className="h-4 w-4" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {items.length > 1 ? 'Download ZIP' : 'Download'}
            </button>
          </div>
        </div>

        {/* Inline Auto-Crop Settings Bar */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Mode
              </span>
              <select
                value={cropMode}
                onChange={(e) => setCropMode(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {CROP_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Edge Padding
              </span>
              <select
                value={paddingPct}
                onChange={(e) => setPaddingPct(Number(e.target.value))}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {PADDING_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Output
              </span>
              <select
                value={outputFormat}
                onChange={(e) => setOutputFormat(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {OUTPUT_FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Click <strong>Auto-Crop All</strong> to remove desk/empty margins cleanly &middot; Double-click any card to fine-tune
          </span>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Main Workspace */}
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
        className={`flex min-h-0 flex-1 flex-col overflow-y-auto rounded-lg border bg-white p-4 transition dark:bg-slate-900 ${
          dragActive
            ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {items.length === 0 ? (
          <ToolEmptyState
            icon={Scissors}
            tone="indigo"
            title="Bulk Image Auto-Crop (Remove Empty Space & Desk Background)"
            description="Upload multiple paper photos, receipts, notes, or scans (or Ctrl + V to paste). Auto-Crop removes unwanted desk clutter and blank margins automatically — 100% inside your browser."
            actionLabel="Choose Images"
            onAction={() => fileInputRef.current?.click()}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
            {items.map((item) => {
              const isSelected = activeItem?.id === item.id;
              const showingCropped = !showOverlayView && Boolean(item.croppedPreviewUrl);
              const trimPct = calcTrimmedPercent(item.cropRect);

              return (
                <div
                  key={item.id}
                  onClick={() => setActiveId(item.id)}
                  onDoubleClick={() => setAdjustItemId(item.id)}
                  className={`group flex cursor-pointer flex-col overflow-hidden rounded-lg border transition ${
                    isSelected
                      ? 'border-indigo-500 ring-2 ring-indigo-500/25 dark:border-indigo-400'
                      : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                  }`}
                >
                  {/* Card Thumbnail Stage */}
                  <div className="relative flex h-52 items-center justify-center overflow-hidden bg-slate-100 p-2 dark:bg-slate-950">
                    {showingCropped ? (
                      <img
                        src={item.croppedPreviewUrl}
                        alt={item.name}
                        className="max-h-full max-w-full rounded-xs object-contain shadow-xs"
                      />
                    ) : (
                      <div className="relative inline-flex max-h-full max-w-full items-center justify-center">
                        <img
                          src={item.origPreviewUrl}
                          alt={item.name}
                          style={{
                            transform: `rotate(${item.rotationDeg}deg)`,
                          }}
                          className="max-h-48 max-w-full object-contain"
                        />
                        {item.rotationDeg === 0 && (item.status === 'auto' || item.status === 'manual') && (
                          <div
                            style={{
                              left: `${item.cropRect.x * 100}%`,
                              top: `${item.cropRect.y * 100}%`,
                              width: `${item.cropRect.w * 100}%`,
                              height: `${item.cropRect.h * 100}%`,
                            }}
                            className="pointer-events-none absolute border-2 border-emerald-500 bg-emerald-500/10 shadow-[0_0_0_9999px_rgba(15,23,42,0.52)]"
                          />
                        )}
                      </div>
                    )}

                    {/* Status Badge */}
                    <span
                      className={`absolute left-2 top-2 rounded px-1.5 py-0.5 text-[10px] font-bold shadow-xs ${
                        item.status === 'auto'
                          ? 'bg-emerald-600 text-white'
                          : item.status === 'manual'
                            ? 'bg-amber-500 text-white'
                            : item.status === 'unchanged'
                              ? 'bg-slate-600 text-white'
                              : 'bg-indigo-600/90 text-white'
                      }`}
                    >
                      {formatStatusLabel(item)}
                    </span>
                  </div>

                  {/* Card Footer */}
                  <div className="flex flex-col gap-2 border-t border-slate-100 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        title={item.name}
                        className="truncate text-xs font-bold text-slate-800 dark:text-slate-100"
                      >
                        {item.name}
                      </span>
                      {item.croppedWidth > 0 && (
                        <span className="shrink-0 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {item.croppedWidth}&times;{item.croppedHeight}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAdjustItemId(item.id);
                        }}
                        className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Crop className="h-3 w-3 text-sky-600 dark:text-sky-400" />
                        Adjust{trimPct > 0 ? '' : ' Crop'}
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownloadSingle(item);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                        title="Download this cropped image"
                      >
                        <Download className="h-3 w-3" />
                        Save
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveItem(item.id);
                        }}
                        className="cursor-pointer rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        title="Remove image"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {adjustItem && (
        <ManualCropModal
          key={`${adjustItem.id}-${adjustItem.rotationDeg}`}
          item={adjustItem}
          cropMode={cropMode}
          paddingPct={paddingPct}
          onClose={() => setAdjustItemId(null)}
          onApply={(rect, isAuto) => handleApplyManualCrop(adjustItem.id, rect, isAuto)}
        />
      )}
    </div>
  );
}

function ManualCropModal({ item, cropMode, paddingPct, onClose, onApply }) {
  const [box, setBox] = useState(() => ({ ...item.cropRect }));
  const [isAuto, setIsAuto] = useState(item.status === 'auto');
  const [rotatedUrl, setRotatedUrl] = useState('');
  const [detecting, setDetecting] = useState(false);

  const stageRef = useRef(null);
  const dragStartRef = useRef(null);

  // Prepare an upright preview data URL if user rotated the image before opening manual crop
  useEffect(() => {
    if (item.rotationDeg === 0) return undefined;
    let active = true;
    let objUrl = null;

    (async () => {
      try {
        const img = await loadImage(item.origPreviewUrl);
        const canvas = renderOrientedCanvas(img, item.rotationDeg, 0, 1400);
        const blob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
        if (!active) return;
        objUrl = URL.createObjectURL(blob);
        setRotatedUrl(objUrl);
      } catch {
        // fallback to original URL
      }
    })();

    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [item.origPreviewUrl, item.rotationDeg]);

  const orientedPreviewUrl =
    item.rotationDeg === 0 ? item.origPreviewUrl : rotatedUrl || item.origPreviewUrl;

  const toNorm = (e) => {
    const rect = stageRef.current.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handlePointerDown = (e) => {
    const pt = toNorm(e);
    dragStartRef.current = pt;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!dragStartRef.current) return;
    const pt = toNorm(e);
    const x = Math.min(dragStartRef.current.x, pt.x);
    const y = Math.min(dragStartRef.current.y, pt.y);
    const w = Math.abs(pt.x - dragStartRef.current.x);
    const h = Math.abs(pt.y - dragStartRef.current.y);
    if (w > 0.02 && h > 0.02) {
      setIsAuto(false);
      setBox({ x, y, w, h });
    }
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
  };

  const handleRunAutoDetect = async () => {
    setDetecting(true);
    try {
      const detected = await detectSmartCropRect(item.file, {
        rotationDeg: item.rotationDeg,
        mode: cropMode,
        paddingPct,
      });
      setIsAuto(true);
      setBox(
        detected.detected
          ? { x: detected.x, y: detected.y, w: detected.w, h: detected.h }
          : { ...FULL_RECT }
      );
    } finally {
      setDetecting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
              Adjust Crop Box — {item.name}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Drag anywhere on the image to select the exact area you want to keep.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-72 flex-1 items-center justify-center overflow-auto bg-slate-950/90 p-4">
          <div
            ref={stageRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="relative inline-block cursor-crosshair select-none touch-none"
          >
            <img
              src={orientedPreviewUrl}
              alt={item.name}
              draggable={false}
              className="max-h-[60vh] max-w-full object-contain"
            />
            <div
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${box.w * 100}%`,
                height: `${box.h * 100}%`,
              }}
              className="pointer-events-none absolute border-2 border-emerald-400 bg-emerald-400/10 shadow-[0_0_0_9999px_rgba(2,6,23,0.62)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={detecting}
              onClick={handleRunAutoDetect}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              {detecting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5" />
              )}
              Re-Run Auto-Crop
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAuto(false);
                setBox({ ...FULL_RECT });
              }}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Reset Full (100%)
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onApply(box, isAuto)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
            >
              <Check className="h-3.5 w-3.5" />
              Apply Crop
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
