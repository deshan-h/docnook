import {
  Download,
  Eraser,
  Eye,
  FileUp,
  Grid2X2,
  Grid3X3,
  LayoutGrid,
  Loader2,
  Printer,
  RotateCw,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import FeedbackBanner from '../components/FeedbackBanner';
import PdfViewerModal from '../components/PdfViewerModal';
import RibbonButton from '../components/RibbonButton';
import ToolEmptyState from '../components/ToolEmptyState';
import {
  buildDocNookFilename,
  downloadPdfBytes,
  printPdfBytesInBrowser,
} from '../utils/browserFileActions';
import { buildRepeatedSheetPdf, SHEET_PAPERS } from '../utils/sheetGridPdf';

const GRID_PRESETS = [
  { id: '2x2', label: '2×2 (4)', cols: 2, rows: 2 },
  { id: '2x3', label: '2×3 (6)', cols: 2, rows: 3 },
  { id: '2x4', label: '2×4 (8)', cols: 2, rows: 4 },
  { id: '3x3', label: '3×3 (9)', cols: 3, rows: 3 },
  { id: '3x4', label: '3×4 (12)', cols: 3, rows: 4 },
];

export default function RepeatGridTool() {
  const [imageUrl, setImageUrl] = useState('');
  const [imageName, setImageName] = useState('');
  const [rotationDeg, setRotationDeg] = useState(0);

  const [cols, setCols] = useState(2);
  const [rows, setRows] = useState(3);
  const [paperId, setPaperId] = useState('a4-portrait');
  const [marginMm, setMarginMm] = useState(8);
  const [gapMm, setGapMm] = useState(4);
  const [showBorder, setShowBorder] = useState(false);
  const [showCutMarks, setShowCutMarks] = useState(true);

  const [busyAction, setBusyAction] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerGenerating, setViewerGenerating] = useState(false);
  const [previewBytes, setPreviewBytes] = useState(null);

  const imgElRef = useRef(null);
  const urlRef = useRef('');
  const fileInputRef = useRef(null);

  const paper = SHEET_PAPERS[paperId] || SHEET_PAPERS['a4-portrait'];
  const totalCount = Math.max(1, cols) * Math.max(1, rows);

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  const handleLoadImage = (file) => {
    if (!file || !file.type.startsWith('image/')) {
      setFeedback({ type: 'error', message: 'Please upload a JPG, PNG, or WebP card/label image.' });
      return;
    }

    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const url = URL.createObjectURL(file);
    urlRef.current = url;

    const img = new Image();
    img.onload = () => {
      imgElRef.current = img;
      setImageUrl(url);
      setImageName(file.name.replace(/\.[^.]+$/, ''));
      setRotationDeg(0);
      setFeedback(null);
    };
    img.onerror = () => {
      setFeedback({ type: 'error', message: 'Failed to decode uploaded image.' });
    };
    img.src = url;
  };

  const renderRotatedPngBytes = async () => {
    const img = imgElRef.current;
    if (!img) throw new Error('Upload a card, sticker, or flyer image first.');

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const swap = rotationDeg === 90 || rotationDeg === 270;
    const w = swap ? srcH : srcW;
    const h = swap ? srcW : srcH;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.rotate((rotationDeg * Math.PI) / 180);
    ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);

    const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return new Uint8Array(await pngBlob.arrayBuffer());
  };

  const buildPdfBytes = async () => {
    const pngBytes = await renderRotatedPngBytes();
    return buildRepeatedSheetPdf({
      imagePngBytes: pngBytes,
      paperWMm: paper.wMm,
      paperHMm: paper.hMm,
      cols,
      rows,
      marginMm,
      gapMm,
      showBorder,
      showCutMarks,
    });
  };

  const handleDownload = async () => {
    setBusyAction('download');
    setFeedback(null);
    try {
      const bytes = await buildPdfBytes();
      const outName = buildDocNookFilename(imageName || 'Grid', `${cols}x${rows}`, 'pdf', 'Grid');
      downloadPdfBytes(bytes, outName);
      setFeedback({
        type: 'success',
        message: `Downloaded ${outName} (${totalCount} copies).`,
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

  const handlePreview = async () => {
    setViewerOpen(true);
    setViewerGenerating(true);
    try {
      const bytes = await buildPdfBytes();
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
      const bytes = await buildPdfBytes();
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
    imgElRef.current = null;
    setImageUrl('');
    setImageName('');
    setPreviewBytes(null);
    setFeedback(null);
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
                if (f) handleLoadImage(f);
              }}
            />

            <RibbonButton
              icon={FileUp}
              label={imageUrl ? 'Change Image' : 'Upload Design'}
              accent="text-indigo-600 dark:text-indigo-400"
              onClick={() => fileInputRef.current?.click()}
            />

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            {GRID_PRESETS.map((preset) => (
              <RibbonButton
                key={preset.id}
                icon={preset.cols === 2 && preset.rows === 2 ? Grid2X2 : Grid3X3}
                label={preset.label}
                active={cols === preset.cols && rows === preset.rows}
                onClick={() => {
                  setCols(preset.cols);
                  setRows(preset.rows);
                }}
              />
            ))}

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            <RibbonButton
              icon={RotateCw}
              label="Rotate 90°"
              disabled={!imageUrl}
              onClick={() => setRotationDeg((d) => (d + 90) % 360)}
            />
            <RibbonButton
              icon={Eraser}
              label="Clear"
              accent="text-rose-600 dark:text-rose-400"
              disabled={!imageUrl}
              onClick={handleClear}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {totalCount} Copies ({cols}&times;{rows})
            </span>

            <button
              type="button"
              disabled={!imageUrl || busyAction !== null}
              onClick={handlePreview}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Eye className="h-3.5 w-3.5" />
              Preview
            </button>
            <button
              type="button"
              disabled={!imageUrl || busyAction !== null}
              onClick={handlePrint}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              disabled={!imageUrl || busyAction !== null}
              onClick={handleDownload}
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

        {/* Inline Controls Row */}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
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

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Grid
            </span>
            <input
              type="number"
              min={1}
              max={8}
              value={cols}
              onChange={(e) => setCols(Math.max(1, Math.min(8, Number(e.target.value))))}
              className="w-12 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
              title="Columns"
            />
            <span className="text-slate-400">&times;</span>
            <input
              type="number"
              min={1}
              max={10}
              value={rows}
              onChange={(e) => setRows(Math.max(1, Math.min(10, Number(e.target.value))))}
              className="w-12 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
              title="Rows"
            />
          </div>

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
              min={0}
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
            <span>Border Box</span>
          </label>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Full-Width Sheet Preview */}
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
          if (f) handleLoadImage(f);
        }}
        className={`flex min-h-0 flex-1 flex-col overflow-y-auto rounded-lg border bg-white p-4 transition dark:bg-slate-900 ${
          dragActive
            ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {!imageUrl ? (
          <ToolEmptyState
            icon={LayoutGrid}
            tone="teal"
            title="Multi-Copy Label, Card & Ticket A4 Grid"
            description="Upload one visiting card, sticker, flashcard, ticket, or notice image and repeat it cleanly in a calibrated grid (2×2 up to 8×10) with cut marks."
            actionLabel="Choose Card / Sticker Image"
            onAction={() => fileInputRef.current?.click()}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {imageName} &middot; {cols} &times; {rows} Grid ({totalCount} copies on {paper.label})
            </div>

            <div
              style={{
                aspectRatio: `${paper.wMm} / ${paper.hMm}`,
                padding: `${Math.max(4, marginMm)}px`,
              }}
              className="flex h-full max-h-[62vh] max-w-full items-center justify-center overflow-hidden rounded border border-slate-300 bg-white shadow-md dark:border-slate-700"
            >
              <div
                style={{
                  gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                  gap: `${Math.max(2, gapMm)}px`,
                }}
                className="grid h-full w-full"
              >
                {Array.from({ length: totalCount }).map((_, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center justify-center overflow-hidden p-0.5 ${
                      showBorder ? 'border border-slate-400' : ''
                    }`}
                  >
                    <img
                      src={imageUrl}
                      alt=""
                      style={{ transform: `rotate(${rotationDeg}deg)` }}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                ))}
              </div>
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
            buildDocNookFilename(imageName || 'Grid', `${cols}x${rows}`, 'pdf', 'Grid')
          )
        }
        onPrint={() => previewBytes && printPdfBytesInBrowser(previewBytes)}
      />
    </div>
  );
}
