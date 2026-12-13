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

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Unified Action Ribbon Toolbar */}
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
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

        {/* Inline Sheet Parameters Row */}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Paper
            </span>
            <div className="inline-flex overflow-hidden rounded-md border border-slate-300 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setA4Orientation('portrait')}
                className={`cursor-pointer px-2.5 py-1 text-[11px] font-semibold ${
                  a4Orientation === 'portrait'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                Portrait
              </button>
              <button
                type="button"
                onClick={() => setA4Orientation('landscape')}
                className={`cursor-pointer border-l border-slate-300 px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700 ${
                  a4Orientation === 'landscape'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                Landscape
              </button>
            </div>
          </div>

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Card Size
            </span>
            <select
              value={presetKey}
              onChange={(e) => setPresetKey(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {Object.entries(CARD_PRESETS).map(([key, info]) => (
                <option key={key} value={key}>
                  {info.label}
                </option>
              ))}
            </select>
          </label>

          {presetKey === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                step={0.5}
                value={customW}
                onChange={(e) => setCustomW(Number(e.target.value))}
                className="w-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                title="Width (mm)"
              />
              <span className="text-slate-400">&times;</span>
              <input
                type="number"
                step={0.5}
                value={customH}
                onChange={(e) => setCustomH(Number(e.target.value))}
                className="w-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                title="Height (mm)"
              />
              <span className="text-[11px] text-slate-400">mm</span>
            </div>
          )}

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Repeat
            </span>
            <select
              value={repeatCount}
              onChange={(e) => setRepeatCount(Number(e.target.value))}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value={1}>1&times;</option>
              <option value={2}>2&times;</option>
              <option value={3}>3&times;</option>
              <option value={4}>4&times;</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Margin
            </span>
            <input
              type="number"
              min={4}
              max={40}
              value={topMarginMm}
              onChange={(e) => setTopMarginMm(Number(e.target.value))}
              className="w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
            />
            <span className="text-[11px] text-slate-400">mm</span>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Gap
            </span>
            <input
              type="number"
              min={2}
              max={25}
              value={gapMm}
              onChange={(e) => setGapMm(Number(e.target.value))}
              className="w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
            />
            <span className="text-[11px] text-slate-400">mm</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showBorder}
              onChange={(e) => setShowBorder(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Border Box</span>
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

          {sheetMode === 'duplex-sheet' && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Flip
                </span>
                <div className="inline-flex overflow-hidden rounded-md border border-slate-300 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setDuplexFlip('long')}
                    className={`cursor-pointer px-2 py-1 text-[11px] font-semibold ${
                      duplexFlip === 'long'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-slate-700 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    Long (0&deg;)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuplexFlip('short')}
                    className={`cursor-pointer border-l border-slate-300 px-2 py-1 text-[11px] font-semibold dark:border-slate-700 ${
                      duplexFlip === 'short'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-slate-700 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    Short (180&deg;)
                  </button>
                </div>
              </div>
              <label className="flex items-center gap-1">
                <span className="text-[11px] font-bold text-slate-500">X</span>
                <input
                  type="number"
                  step={0.5}
                  value={backOffsetXMm}
                  onChange={(e) => setBackOffsetXMm(Number(e.target.value))}
                  className="w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="flex items-center gap-1">
                <span className="text-[11px] font-bold text-slate-500">Y</span>
                <input
                  type="number"
                  step={0.5}
                  value={backOffsetYMm}
                  onChange={(e) => setBackOffsetYMm(Number(e.target.value))}
                  className="w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            </>
          )}
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Full-Width Card Pair Editor */}
      <section className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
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
