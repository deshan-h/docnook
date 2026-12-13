import {
  ArrowLeftRight,
  Columns2,
  Contrast,
  Crop,
  Download,
  Eraser,
  Eye,
  FilePlus2,
  ImagePlus,
  Layers,
  Loader2,
  Printer,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CardCropModal from '../components/CardCropModal';
import FeedbackBanner from '../components/FeedbackBanner';
import PdfViewerModal from '../components/PdfViewerModal';
import RibbonButton from '../components/RibbonButton';
import { detectCardCropRect } from '../utils/autoCropCard';
import {
  downloadPdfBytes,
  printPdfBytesInBrowser,
} from '../utils/browserFileActions';
import {
  buildIdSheetPdf,
  CARD_PRESETS,
  cropImageUrlToBlob,
} from '../utils/idCardPdfBuilder';

let nextCardId = 1;
function createCardPair(front = null, back = null) {
  return {
    id: `nic-card-${nextCardId++}`,
    front,
    back,
  };
}

function createSlotImage(fileOrBlob, name = 'card.png') {
  return {
    file: fileOrBlob,
    name: fileOrBlob.name || name,
    previewUrl: URL.createObjectURL(fileOrBlob),
    rotationDeg: 0,
  };
}

export default function IdCardSheetTool() {
  const [cards, setCards] = useState(() => [createCardPair()]);
  const [sheetMode, setSheetMode] = useState('vertical-side-by-side');
  const [a4Orientation, setA4Orientation] = useState('portrait'); // 'portrait' | 'landscape'
  const [repeatCount, setRepeatCount] = useState(1);
  const [presetKey, setPresetKey] = useState('large115');
  const [customW, setCustomW] = useState(85.6);
  const [customH, setCustomH] = useState(54);
  const [gapMm, setGapMm] = useState(14);
  const [topMarginMm, setTopMarginMm] = useState(22);
  const [showBorder, setShowBorder] = useState(false);
  const [showCutMarks, setShowCutMarks] = useState(false);
  const [bwPhotocopy, setBwPhotocopy] = useState(false);

  const [duplexFlip, setDuplexFlip] = useState('long');
  const [backOffsetXMm, setBackOffsetXMm] = useState(0);
  const [backOffsetYMm, setBackOffsetYMm] = useState(0);

  const [instantAutoCrop, setInstantAutoCrop] = useState(false);

  const [busyAction, setBusyAction] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const [cropTarget, setCropTarget] = useState(null); // { cardId, side, imageSrc, title }
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerGenerating, setViewerGenerating] = useState(false);
  const [pdfBytes, setPdfBytes] = useState(null);

  const quickInputRef = useRef(null);
  const urlsRef = useRef(new Set());

  const registerUrl = useCallback((url) => {
    if (url) urlsRef.current.add(url);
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

  const activeDims = useMemo(() => {
    if (presetKey === 'custom') {
      return {
        w: Math.max(20, Math.min(135, Number(customW) || 85.6)),
        h: Math.max(20, Math.min(135, Number(customH) || 54)),
      };
    }
    return CARD_PRESETS[presetKey] || CARD_PRESETS.cr80;
  }, [presetKey, customW, customH]);

  const hasAnyImage = useMemo(
    () => cards.some((c) => Boolean(c.front || c.back)),
    [cards]
  );

  const firstCard = cards[0];
  const wizardStep = !firstCard?.front ? 1 : !firstCard?.back ? 2 : 3;

  const replaceSlot = useCallback(
    (cardId, side, fileOrBlob, nameOverride) => {
      const item = createSlotImage(fileOrBlob, nameOverride);
      registerUrl(item.previewUrl);

      setCards((prev) =>
        prev.map((c) => {
          if (c.id !== cardId) return c;
          if (c[side]?.previewUrl) revokeUrl(c[side].previewUrl);
          return { ...c, [side]: item };
        })
      );
      return item;
    },
    [registerUrl, revokeUrl]
  );

  const handleUploadAndPromptCrop = async (cardId, side, file) => {
    const slotItem = replaceSlot(cardId, side, file);
    if (instantAutoCrop) {
      try {
        const rect = await detectCardCropRect(slotItem.previewUrl);
        if (rect.detected) {
          const cropped = await cropImageUrlToBlob(slotItem.previewUrl, rect);
          replaceSlot(cardId, side, cropped, `${side}-autocrop.png`);
        }
      } catch {
        // keep full image if auto-crop fails
      }
    } else {
      const cardIndex = cards.findIndex((c) => c.id === cardId) + 1;
      setCropTarget({
        cardId,
        side,
        imageSrc: slotItem.previewUrl,
        title: `Card #${cardIndex} ${side === 'front' ? 'Front' : 'Back'}`,
      });
    }
  };

  const handleQuickPairUpload = (files) => {
    const imgs = Array.from(files || [])
      .filter((f) => f.type.startsWith('image/'))
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      );
    if (imgs.length === 0) return;

    const pairs = [];
    for (let i = 0; i < imgs.length; i += 2) {
      const fItem = createSlotImage(imgs[i]);
      registerUrl(fItem.previewUrl);
      let bItem = null;
      if (imgs[i + 1]) {
        bItem = createSlotImage(imgs[i + 1]);
        registerUrl(bItem.previewUrl);
      }
      pairs.push(createCardPair(fItem, bItem));
    }

    setCards((prev) => {
      const nonEmpty = prev.filter((c) => c.front || c.back);
      return [...nonEmpty, ...pairs];
    });
  };

  const rotateSlot = (cardId, side) => {
    setCards((prev) =>
      prev.map((c) =>
        c.id === cardId && c[side]
          ? {
              ...c,
              [side]: {
                ...c[side],
                rotationDeg: (c[side].rotationDeg + 90) % 360,
              },
            }
          : c
      )
    );
  };

  const clearSlot = (cardId, side) => {
    setCards((prev) =>
      prev.map((c) => {
        if (c.id !== cardId) return c;
        if (c[side]?.previewUrl) revokeUrl(c[side].previewUrl);
        return { ...c, [side]: null };
      })
    );
  };

  const swapCard = (cardId) => {
    setCards((prev) =>
      prev.map((c) =>
        c.id === cardId ? { ...c, front: c.back, back: c.front } : c
      )
    );
  };

  const removeCard = (cardId) => {
    setCards((prev) => {
      const target = prev.find((c) => c.id === cardId);
      if (target?.front?.previewUrl) revokeUrl(target.front.previewUrl);
      if (target?.back?.previewUrl) revokeUrl(target.back.previewUrl);
      const rest = prev.filter((c) => c.id !== cardId);
      return rest.length > 0 ? rest : [createCardPair()];
    });
  };

  const handleClearAll = () => {
    setCards((prev) => {
      for (const c of prev) {
        if (c.front?.previewUrl) revokeUrl(c.front.previewUrl);
        if (c.back?.previewUrl) revokeUrl(c.back.previewUrl);
      }
      return [createCardPair()];
    });
    setFeedback(null);
  };

  const buildPdf = useCallback(async () => {
    return buildIdSheetPdf({
      cards,
      sheetMode,
      a4Orientation,
      repeatCount,
      cardW: activeDims.w,
      cardH: activeDims.h,
      gapMm,
      topMarginMm,
      showBorder,
      showCutMarks,
      bwPhotocopy,
      duplexFlip,
      backOffsetXMm,
      backOffsetYMm,
    });
  }, [
    cards,
    sheetMode,
    a4Orientation,
    repeatCount,
    activeDims,
    gapMm,
    topMarginMm,
    showBorder,
    showCutMarks,
    bwPhotocopy,
    duplexFlip,
    backOffsetXMm,
    backOffsetYMm,
  ]);

  const handleQuickBrowserPrint = async () => {
    if (!hasAnyImage) return;
    setBusyAction('print');
    setFeedback(null);
    try {
      const bytes = await buildPdf();
      printPdfBytesInBrowser(bytes);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'PDF generation failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSavePdf = async () => {
    if (!hasAnyImage) return;
    setBusyAction('download');
    setFeedback(null);
    try {
      const bytes = await buildPdf();
      downloadPdfBytes(bytes, 'ShopToolsHub-NIC-Sheet.pdf');
      setFeedback({
        type: 'success',
        message: 'Downloaded ShopToolsHub-NIC-Sheet.pdf.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Download failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreviewModal = async () => {
    if (!hasAnyImage) return;
    setViewerOpen(true);
    setViewerGenerating(true);
    try {
      const bytes = await buildPdf();
      setPdfBytes(bytes);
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

  const previewRows = useMemo(() => {
    const valid = cards.filter((c) => c.front || c.back);
    if (valid.length === 0) return [cards[0]];
    const expanded = [];
    for (const c of valid) {
      for (let i = 0; i < repeatCount; i += 1) expanded.push(c);
    }
    return expanded.slice(0, 4);
  }, [cards, repeatCount]);

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Unified Action Ribbon Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1">
          <input
            ref={quickInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              handleQuickPairUpload(e.target.files);
              e.target.value = '';
            }}
          />
          <RibbonButton
            icon={Upload}
            label="Upload"
            accent="text-indigo-600 dark:text-indigo-400"
            onClick={() => quickInputRef.current?.click()}
            title="Upload Front & Back card images"
          />
          <RibbonButton
            icon={FilePlus2}
            label="Add Card"
            onClick={() => setCards((prev) => [...prev, createCardPair()])}
            title="Add another ID / NIC card pair"
          />

          <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={RotateCw}
            label="Vertical 90°"
            active={sheetMode === 'vertical-side-by-side'}
            onClick={() => setSheetMode('vertical-side-by-side')}
            title="Two vertical cards side-by-side at top of A4"
          />
          <RibbonButton
            icon={Columns2}
            label="Side-by-Side"
            active={sheetMode === 'side-by-side'}
            onClick={() => setSheetMode('side-by-side')}
            title="Horizontal Front left & Back right"
          />
          <RibbonButton
            icon={Layers}
            label="2-Sided"
            active={sheetMode === 'duplex-sheet'}
            onClick={() => setSheetMode('duplex-sheet')}
            title="Page 1 Fronts, Page 2 mirrored Backs"
          />

          <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={Contrast}
            label="B&W Copy"
            active={bwPhotocopy}
            onClick={() => setBwPhotocopy((v) => !v)}
            title="High-contrast black & white photocopy filter"
          />
          <RibbonButton
            icon={Wand2}
            label="Auto-Crop"
            active={instantAutoCrop}
            onClick={() => setInstantAutoCrop((v) => !v)}
            title="Automatically detect & crop card edges on upload"
          />
          <RibbonButton
            icon={ArrowLeftRight}
            label="Swap F/B"
            disabled={!hasAnyImage || !firstCard}
            onClick={() => firstCard && swapCard(firstCard.id)}
            title="Swap Front and Back on Card #1"
          />
          <RibbonButton
            icon={Eraser}
            label="Clear"
            accent="text-rose-600 dark:text-rose-400"
            disabled={!hasAnyImage}
            onClick={handleClearAll}
            title="Clear all card images"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {cards.length} Card{cards.length === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            disabled={!hasAnyImage || busyAction !== null}
            onClick={handlePreviewModal}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </button>
          <button
            type="button"
            disabled={!hasAnyImage || busyAction !== null}
            onClick={handleQuickBrowserPrint}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button
            type="button"
            disabled={!hasAnyImage || busyAction !== null}
            onClick={handleSavePdf}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {busyAction === 'download' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Download PDF
          </button>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left Settings + Live Mini A4 Preview */}
        <aside className="space-y-3 overflow-y-auto pr-1 lg:col-span-4">
          <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                NIC / ID Sheet Settings
              </h2>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                A4 Placement Mode
              </label>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setSheetMode('vertical-side-by-side')}
                  className={`cursor-pointer rounded-md border p-2.5 text-left transition ${
                    sheetMode === 'vertical-side-by-side'
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-600 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-100'
                      : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">
                    Vertical Side-by-Side (90&deg; Top of A4)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Two tall cards side-by-side at the top of A4 Portrait (Front left, Back right).
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSheetMode('side-by-side')}
                  className={`cursor-pointer rounded-md border p-2.5 text-left transition ${
                    sheetMode === 'side-by-side'
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-600 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-100'
                      : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">
                    Horizontal Side-by-Side (0&deg;)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Front left &amp; Back right without 90&deg; vertical rotation.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSheetMode('duplex-sheet')}
                  className={`cursor-pointer rounded-md border p-2.5 text-left transition ${
                    sheetMode === 'duplex-sheet'
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-600 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-100'
                      : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">
                    Duplex Back-to-Back (2-Sided Cutouts)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Page 1 Fronts, Page 2 mirrored Backs for double-sided cutouts.
                  </div>
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                A4 Paper Orientation
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setA4Orientation('portrait')}
                  className={`cursor-pointer rounded-md border py-2 text-xs font-bold ${
                    a4Orientation === 'portrait'
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  A4 Portrait
                </button>
                <button
                  type="button"
                  onClick={() => setA4Orientation('landscape')}
                  className={`cursor-pointer rounded-md border py-2 text-xs font-bold ${
                    a4Orientation === 'landscape'
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  A4 Landscape
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Card Size Preset
              </label>
              <select
                value={presetKey}
                onChange={(e) => setPresetKey(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {Object.entries(CARD_PRESETS).map(([key, info]) => (
                  <option key={key} value={key}>
                    {info.label}
                  </option>
                ))}
              </select>

              {presetKey === 'custom' && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">
                      Width (mm)
                    </label>
                    <input
                      type="number"
                      step={0.5}
                      value={customW}
                      onChange={(e) => setCustomW(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">
                      Height (mm)
                    </label>
                    <input
                      type="number"
                      step={0.5}
                      value={customH}
                      onChange={(e) => setCustomH(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Repeat Each
                </label>
                <select
                  value={repeatCount}
                  onChange={(e) => setRepeatCount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value={1}>1&times;</option>
                  <option value={2}>2&times;</option>
                  <option value={3}>3&times;</option>
                  <option value={4}>4&times;</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Margin (mm)
                </label>
                <input
                  type="number"
                  min={4}
                  max={40}
                  value={topMarginMm}
                  onChange={(e) => setTopMarginMm(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Gap (mm)
                </label>
                <input
                  type="number"
                  min={2}
                  max={25}
                  value={gapMm}
                  onChange={(e) => setGapMm(Number(e.target.value))}
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={showBorder}
                  onChange={(e) => setShowBorder(e.target.checked)}
                />
                <span>Show card border outline</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={showCutMarks}
                  onChange={(e) => setShowCutMarks(e.target.checked)}
                />
                <span>Show corner cut marks</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={bwPhotocopy}
                  onChange={(e) => setBwPhotocopy(e.target.checked)}
                />
                <span>B&amp;W high-contrast photocopy filter</span>
              </label>
            </div>

            {sheetMode === 'duplex-sheet' && (
              <div className="space-y-2.5 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <div className="font-bold uppercase text-slate-500">Duplex Alignment</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDuplexFlip('long')}
                    className={`cursor-pointer rounded-md border py-1.5 font-semibold ${
                      duplexFlip === 'long'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Long Edge (0&deg;)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuplexFlip('short')}
                    className={`cursor-pointer rounded-md border py-1.5 font-semibold ${
                      duplexFlip === 'short'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Short Edge (180&deg;)
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">
                      Back X (mm)
                    </label>
                    <input
                      type="number"
                      step={0.5}
                      value={backOffsetXMm}
                      onChange={(e) => setBackOffsetXMm(Number(e.target.value))}
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500">
                      Back Y (mm)
                    </label>
                    <input
                      type="number"
                      step={0.5}
                      value={backOffsetYMm}
                      onChange={(e) => setBackOffsetYMm(Number(e.target.value))}
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Live Proportional A4 Sheet Preview */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2.5 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              <span>Live A4 Sheet Preview</span>
              <span>
                {a4Orientation === 'landscape' ? '297 × 210 mm' : '210 × 297 mm'}
              </span>
            </div>
            <div
              className={`mx-auto overflow-hidden rounded-sm border border-slate-300 bg-white p-2.5 shadow-inner dark:border-slate-700 ${
                a4Orientation === 'landscape'
                  ? 'aspect-[297/210] w-full max-w-68'
                  : 'aspect-[210/297] w-52'
              }`}
            >
              <div className="flex flex-col gap-2.5 pt-2">
                {previewRows.map((card, rIdx) => {
                  const isVert = sheetMode === 'vertical-side-by-side';
                  const slotAspect = isVert ? 'aspect-[54/85.6]' : 'aspect-[85.6/54]';
                  return (
                    <div key={`${card.id}-${rIdx}`} className="grid grid-cols-2 gap-2.5 px-2">
                      <div
                        className={`flex ${slotAspect} items-center justify-center overflow-hidden ${
                          card.front ? '' : 'bg-slate-50'
                        } ${showBorder ? 'border border-slate-400' : ''}`}
                      >
                        {card.front ? (
                          <MiniCardThumb
                            src={card.front.previewUrl}
                            rotationDeg={card.front.rotationDeg}
                            autoRotateVertical={isVert}
                            bw={bwPhotocopy}
                          />
                        ) : (
                          <span className="text-[8px] font-bold text-slate-400">FRONT</span>
                        )}
                      </div>
                      <div
                        className={`flex ${slotAspect} items-center justify-center overflow-hidden ${
                          card.back ? '' : 'bg-slate-50'
                        } ${showBorder ? 'border border-slate-400' : ''}`}
                      >
                        {sheetMode === 'vertical-side-by-side' || sheetMode === 'side-by-side' ? (
                          card.back ? (
                            <MiniCardThumb
                              src={card.back.previewUrl}
                              rotationDeg={card.back.rotationDeg}
                              autoRotateVertical={isVert}
                              bw={bwPhotocopy}
                            />
                          ) : (
                            <span className="text-[8px] font-bold text-slate-400">BACK</span>
                          )
                        ) : card.front ? (
                          <span className="text-[8px] font-bold text-indigo-400">2x2 FRONT</span>
                        ) : (
                          <span className="text-[8px] font-bold text-slate-400">EMPTY</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>

        {/* Right Card Pair Editor */}
        <section className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                ID / NIC Cards ({cards.length}) &middot;{' '}
                <span className="font-semibold normal-case text-indigo-600 dark:text-indigo-400">
                  {wizardStep === 1
                    ? 'Upload Front image to begin'
                    : wizardStep === 2
                      ? 'Upload Back image (or download Front alone)'
                      : 'Front & Back placed on A4'}
                </span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setCards((prev) => [...prev, createCardPair()])}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              Add Another Card
            </button>
          </div>

          <div className="space-y-3">
            {cards.map((card, index) => (
              <div
                key={card.id}
                className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                  <span className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-bold text-white dark:bg-indigo-600">
                    ID / NIC Card #{index + 1}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => swapCard(card.id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      Swap F/B
                    </button>
                    <button
                      type="button"
                      onClick={() => removeCard(card.id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <CardSlotEditor
                    label="Front Side"
                    slot={card.front}
                    bwPreview={bwPhotocopy}
                    onUpload={(file) => handleUploadAndPromptCrop(card.id, 'front', file)}
                    onRotate={() => rotateSlot(card.id, 'front')}
                    onCrop={() =>
                      card.front &&
                      setCropTarget({
                        cardId: card.id,
                        side: 'front',
                        imageSrc: card.front.previewUrl,
                        title: `Card #${index + 1} Front`,
                      })
                    }
                    onClear={() => clearSlot(card.id, 'front')}
                  />
                  <CardSlotEditor
                    label="Back Side"
                    slot={card.back}
                    bwPreview={bwPhotocopy}
                    onUpload={(file) => handleUploadAndPromptCrop(card.id, 'back', file)}
                    onRotate={() => rotateSlot(card.id, 'back')}
                    onCrop={() =>
                      card.back &&
                      setCropTarget({
                        cardId: card.id,
                        side: 'back',
                        imageSrc: card.back.previewUrl,
                        title: `Card #${index + 1} Back`,
                      })
                    }
                    onClear={() => clearSlot(card.id, 'back')}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Interactive Crop & Straighten Modal (auto-detects card box on open!) */}
      <CardCropModal
        key={
          cropTarget
            ? `${cropTarget.cardId}-${cropTarget.side}-${cropTarget.imageSrc}`
            : 'crop-closed'
        }
        isOpen={Boolean(cropTarget)}
        title={cropTarget?.title || ''}
        imageSrc={cropTarget?.imageSrc || ''}
        autoDetectOnOpen
        onClose={() => setCropTarget(null)}
        onApply={(croppedBlob) => {
          if (cropTarget) {
            const appliedSide = cropTarget.side;
            replaceSlot(
              cropTarget.cardId,
              appliedSide,
              croppedBlob,
              `${appliedSide}-cropped.png`
            );
            setFeedback({
              type: 'success',
              message:
                appliedSide === 'front'
                  ? 'Front placed on A4! Upload Back side or click "Download PDF" when ready.'
                  : 'Back placed beside Front on A4! Click "Download PDF" or "Print" when ready.',
            });
          }
          setCropTarget(null);
        }}
      />

      {/* In-Browser PDF Viewer & Print Studio */}
      <PdfViewerModal
        isOpen={viewerOpen}
        activeSide="front"
        onSwitchSide={() => {}}
        pdfBytesBySide={{ front: pdfBytes, back: pdfBytes }}
        isGenerating={viewerGenerating}
        onClose={() => setViewerOpen(false)}
        onDownload={() => pdfBytes && downloadPdfBytes(pdfBytes, 'ShopToolsHub-NIC-Sheet.pdf')}
        onDirectPrint={async () => null}
        onBrowserPrint={() => pdfBytes && printPdfBytesInBrowser(pdfBytes)}
        bridgeOnline={false}
        printers={[]}
        selectedPrinter=""
        onSelectPrinter={() => {}}
        onRefreshPrinters={() => {}}
        busyPrint={false}
      />
    </div>
  );
}

function CardSlotEditor({
  label,
  slot,
  bwPreview,
  onUpload,
  onRotate,
  onCrop,
  onClear,
}) {
  const inputRef = useRef(null);

  return (
    <div className="flex flex-col rounded-md border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
          {label}
        </span>

        <div className="flex flex-wrap items-center gap-1">
          {slot && (
            <>
              <button
                type="button"
                onClick={onCrop}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300"
                title="Crop, straighten & enhance"
              >
                <Crop className="h-3 w-3" />
                Crop
              </button>
              <button
                type="button"
                onClick={onRotate}
                className="cursor-pointer rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                title="Rotate 90°"
              >
                <RotateCw className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={onClear}
                className="cursor-pointer rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                Clear
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="cursor-pointer rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {slot ? 'Replace' : 'Upload'}
          </button>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onUpload(f);
        }}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="group relative flex h-40 w-full cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-white transition hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-900"
      >
        {slot ? (
          <img
            src={slot.previewUrl}
            alt={label}
            style={{
              transform: `rotate(${slot.rotationDeg}deg)`,
              filter: bwPreview ? 'grayscale(100%) contrast(1.35)' : 'none',
            }}
            className="max-h-full max-w-full object-contain p-1.5 transition-transform duration-150"
          />
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-slate-400">
            <ImagePlus className="h-6 w-6 text-slate-300 group-hover:text-indigo-500" />
            <span className="text-xs font-medium text-slate-500">
              Click to upload {label}
            </span>
          </div>
        )}
      </button>
    </div>
  );
}

function MiniCardThumb({ src, rotationDeg = 0, autoRotateVertical = false, bw = false }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled || !canvasRef.current) return;
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      let rot = ((Number(rotationDeg) || 0) % 360 + 360) % 360;
      if (autoRotateVertical) {
        const effW = rot === 90 || rot === 270 ? srcH : srcW;
        const effH = rot === 90 || rot === 270 ? srcW : srcH;
        if (effW > effH) rot = (rot + 270) % 360;
      }
      const swap = rot === 90 || rot === 270;
      const outW = swap ? srcH : srcW;
      const outH = swap ? srcW : srcH;
      const scale = Math.min(1, 200 / Math.max(outW, outH));
      const cw = Math.max(10, Math.round(outW * scale));
      const ch = Math.max(10, Math.round(outH * scale));

      const canvas = canvasRef.current;
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cw, ch);
      if (bw) ctx.filter = 'grayscale(100%) contrast(1.35)';
      ctx.translate(cw / 2, ch / 2);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.drawImage(img, (-srcW * scale) / 2, (-srcH * scale) / 2, srcW * scale, srcH * scale);
      ctx.filter = 'none';
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, rotationDeg, autoRotateVertical, bw]);

  return <canvas ref={canvasRef} className="max-h-full max-w-full object-contain" />;
}
