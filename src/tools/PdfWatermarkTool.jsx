import {
  Download,
  Eraser,
  Eye,
  FileUp,
  Hash,
  Loader2,
  Printer,
  Stamp,
} from 'lucide-react';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { useRef, useState } from 'react';
import FeedbackBanner from '../components/FeedbackBanner';
import PdfViewerModal from '../components/PdfViewerModal';
import RibbonButton from '../components/RibbonButton';
import ToolEmptyState from '../components/ToolEmptyState';
import {
  buildDocNookFilename,
  downloadPdfBytes,
  printPdfBytesInBrowser,
} from '../utils/browserFileActions';
import { renderPdfToPageImages } from '../utils/pdfPageHelper';

const WATERMARK_COLORS = {
  slate: { label: 'Slate Gray', rgb: [0.35, 0.4, 0.48], css: 'rgba(71, 85, 105, VAR)' },
  indigo: { label: 'Indigo', rgb: [0.31, 0.27, 0.89], css: 'rgba(79, 70, 229, VAR)' },
  red: { label: 'Crimson Red', rgb: [0.85, 0.14, 0.24], css: 'rgba(225, 29, 72, VAR)' },
};

export default function PdfWatermarkTool() {
  const [pdfFileName, setPdfFileName] = useState('');
  const [pages, setPages] = useState([]);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [enableWatermark, setEnableWatermark] = useState(true);
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL');
  const [watermarkStyle, setWatermarkStyle] = useState('diagonal'); // 'diagonal' | 'top' | 'bottom'
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.24);
  const [watermarkSize, setWatermarkSize] = useState(44);
  const [watermarkColor, setWatermarkColor] = useState('slate');

  const [enablePageNums, setEnablePageNums] = useState(true);
  const [pageNumPosition, setPageNumPosition] = useState('bottom-center'); // 'bottom-center' | 'bottom-right' | 'top-right'
  const [pageNumFormat, setPageNumFormat] = useState('page-of'); // 'page-of' | 'slash' | 'simple'
  const [skipFirstPage, setSkipFirstPage] = useState(false);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerGenerating, setViewerGenerating] = useState(false);
  const [previewBytes, setPreviewBytes] = useState(null);

  const rawBytesRef = useRef(null);
  const fileInputRef = useRef(null);

  const loadPdfFile = async (file) => {
    if (!file || (!file.type.includes('pdf') && !file.name.toLowerCase().endsWith('.pdf'))) {
      setFeedback({ type: 'error', message: 'Please upload a valid PDF file.' });
      return;
    }

    setLoadingPdf(true);
    setFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      rawBytesRef.current = bytes;
      setPdfFileName(file.name.replace(/\.pdf$/i, ''));

      const rendered = await renderPdfToPageImages(bytes, {
        targetWidth: 380,
        quality: 0.85,
      });
      setPages(rendered.pages);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to open PDF.',
      });
    } finally {
      setLoadingPdf(false);
    }
  };

  const formatPageLabel = (num, total) => {
    if (pageNumFormat === 'simple') return `${num}`;
    if (pageNumFormat === 'slash') return `${num} / ${total}`;
    return `Page ${num} of ${total}`;
  };

  const buildProcessedPdf = async () => {
    if (!rawBytesRef.current) {
      throw new Error('Upload a PDF file first.');
    }

    const pdfDoc = await PDFDocument.load(rawBytesRef.current, { ignoreEncryption: true });
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const docPages = pdfDoc.getPages();
    const total = docPages.length;
    const colorEntry = WATERMARK_COLORS[watermarkColor] || WATERMARK_COLORS.slate;
    const [r, g, b] = colorEntry.rgb;
    const trimmedWm = watermarkText.trim();

    for (let i = 0; i < total; i += 1) {
      if (skipFirstPage && i === 0) continue;

      const page = docPages[i];
      const { width, height } = page.getSize();

      if (enableWatermark && trimmedWm) {
        if (watermarkStyle === 'diagonal') {
          const textW = boldFont.widthOfTextAtSize(trimmedWm, watermarkSize);
          const angleRad = Math.PI / 4;
          const x = width / 2 - (textW / 2) * Math.cos(angleRad);
          const y = height / 2 - (textW / 2) * Math.sin(angleRad);
          page.drawText(trimmedWm, {
            x,
            y,
            size: watermarkSize,
            font: boldFont,
            color: rgb(r, g, b),
            opacity: watermarkOpacity,
            rotate: degrees(45),
          });
        } else {
          const headerSize = Math.min(22, Math.max(10, watermarkSize * 0.35));
          const textW = boldFont.widthOfTextAtSize(trimmedWm, headerSize);
          page.drawText(trimmedWm, {
            x: (width - textW) / 2,
            y: watermarkStyle === 'top' ? height - 24 : 28,
            size: headerSize,
            font: boldFont,
            color: rgb(r, g, b),
            opacity: watermarkOpacity,
          });
        }
      }

      if (enablePageNums) {
        const label = formatPageLabel(i + 1, total);
        const fontSize = 10;
        const textW = regularFont.widthOfTextAtSize(label, fontSize);
        let x = (width - textW) / 2;
        let y = 16;

        if (pageNumPosition === 'bottom-right') {
          x = width - textW - 24;
          y = 16;
        } else if (pageNumPosition === 'top-right') {
          x = width - textW - 24;
          y = height - 24;
        }

        page.drawText(label, {
          x,
          y,
          size: fontSize,
          font: regularFont,
          color: rgb(0.25, 0.3, 0.38),
        });
      }
    }

    return pdfDoc.save();
  };

  const handleDownload = async () => {
    setBusyAction('download');
    setFeedback(null);
    try {
      const bytes = await buildProcessedPdf();
      const outName = buildDocNookFilename(pdfFileName, 'stamped', 'pdf', 'Document');
      downloadPdfBytes(bytes, outName);
      setFeedback({ type: 'success', message: `Downloaded ${outName}.` });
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
      const bytes = await buildProcessedPdf();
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

  const handleQuickPrint = async () => {
    setBusyAction('print');
    try {
      const bytes = await buildProcessedPdf();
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
    rawBytesRef.current = null;
    setPdfFileName('');
    setPages([]);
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
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) loadPdfFile(file);
              }}
            />

            <RibbonButton
              icon={FileUp}
              label={pages.length > 0 ? 'Change PDF' : 'Import PDF'}
              accent="text-indigo-600 dark:text-indigo-400"
              onClick={() => fileInputRef.current?.click()}
            />

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            <RibbonButton
              icon={Stamp}
              label="Watermark"
              active={enableWatermark}
              onClick={() => setEnableWatermark((v) => !v)}
              title="Toggle text watermark"
            />
            <RibbonButton
              icon={Hash}
              label="Page #s"
              active={enablePageNums}
              onClick={() => setEnablePageNums((v) => !v)}
              title="Toggle automatic page numbers"
            />
            <RibbonButton
              icon={Eraser}
              label="Clear"
              accent="text-rose-600 dark:text-rose-400"
              disabled={pages.length === 0}
              onClick={handleClear}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {pages.length} Page{pages.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              disabled={pages.length === 0 || busyAction !== null}
              onClick={handlePreview}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Eye className="h-3.5 w-3.5" />
              Preview
            </button>
            <button
              type="button"
              disabled={pages.length === 0 || busyAction !== null}
              onClick={handleQuickPrint}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              disabled={pages.length === 0 || busyAction !== null || (!enableWatermark && !enablePageNums)}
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
          {enableWatermark && (
            <>
              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Text
                </span>
                <input
                  type="text"
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                  placeholder="CONFIDENTIAL"
                  className="w-36 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Style
                </span>
                <select
                  value={watermarkStyle}
                  onChange={(e) => setWatermarkStyle(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="diagonal">Diagonal 45&deg;</option>
                  <option value="top">Top Header</option>
                  <option value="bottom">Bottom Footer</option>
                </select>
              </label>

              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Color
                </span>
                <select
                  value={watermarkColor}
                  onChange={(e) => setWatermarkColor(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {Object.entries(WATERMARK_COLORS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Opacity
                </span>
                <input
                  type="range"
                  min={10}
                  max={75}
                  value={Math.round(watermarkOpacity * 100)}
                  onChange={(e) => setWatermarkOpacity(Number(e.target.value) / 100)}
                  className="w-20 accent-indigo-600"
                />
                <span className="font-mono text-[11px] tabular-nums">
                  {Math.round(watermarkOpacity * 100)}%
                </span>
              </label>

              {watermarkStyle === 'diagonal' && (
                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Size
                  </span>
                  <input
                    type="number"
                    min={18}
                    max={84}
                    value={watermarkSize}
                    onChange={(e) => setWatermarkSize(Number(e.target.value))}
                    className="w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              )}
            </>
          )}

          {enablePageNums && (
            <>
              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Num Pos
                </span>
                <select
                  value={pageNumPosition}
                  onChange={(e) => setPageNumPosition(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="bottom-center">Bottom Center</option>
                  <option value="bottom-right">Bottom Right</option>
                  <option value="top-right">Top Right</option>
                </select>
              </label>

              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Format
                </span>
                <select
                  value={pageNumFormat}
                  onChange={(e) => setPageNumFormat(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="page-of">Page 1 of N</option>
                  <option value="slash">1 / N</option>
                  <option value="simple">1, 2, 3</option>
                </select>
              </label>
            </>
          )}

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={skipFirstPage}
              onChange={(e) => setSkipFirstPage(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Skip Cover (Page 1)</span>
          </label>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Live Preview Grid */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const file = e.dataTransfer?.files?.[0];
          if (file) loadPdfFile(file);
        }}
        className={`flex min-h-0 flex-1 flex-col overflow-y-auto rounded-lg border bg-white p-4 transition dark:bg-slate-900 ${
          dragActive
            ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {loadingPdf ? (
          <div className="flex h-full min-h-80 flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            <span className="text-xs font-semibold">Loading PDF pages...</span>
          </div>
        ) : pages.length === 0 ? (
          <ToolEmptyState
            icon={Stamp}
            tone="violet"
            title="Add Watermark & Page Numbers to Any PDF"
            description="Protect class notes, assignments, or office documents with a custom text watermark and automatic page numbers."
            actionLabel="Choose PDF"
            onAction={() => fileInputRef.current?.click()}
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {pages.map((page, index) => {
              const skipped = skipFirstPage && index === 0;
              const colorEntry = WATERMARK_COLORS[watermarkColor] || WATERMARK_COLORS.slate;
              const previewCssColor = colorEntry.css.replace('VAR', String(watermarkOpacity));
              return (
                <div
                  key={page.pageNumber}
                  className="flex flex-col rounded-lg border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold tabular-nums text-slate-600 dark:text-slate-300">
                    <span>Page {page.pageNumber}</span>
                    {skipped && (
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        Cover
                      </span>
                    )}
                  </div>

                  <div className="relative flex h-52 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white dark:border-slate-800">
                    <img
                      src={page.thumbUrl}
                      alt={`Page ${page.pageNumber}`}
                      className="max-h-full max-w-full object-contain"
                    />

                    {!skipped && enableWatermark && watermarkText.trim() && (
                      <div
                        style={{ color: previewCssColor }}
                        className={`pointer-events-none absolute inset-x-1 select-none text-center font-extrabold uppercase tracking-wider ${
                          watermarkStyle === 'diagonal'
                            ? 'top-1/2 -translate-y-1/2 -rotate-45 text-xs'
                            : watermarkStyle === 'top'
                              ? 'top-1.5 text-[10px]'
                              : 'bottom-5 text-[10px]'
                        }`}
                      >
                        {watermarkText.trim()}
                      </div>
                    )}

                    {!skipped && enablePageNums && (
                      <div
                        className={`pointer-events-none absolute select-none text-[9px] font-semibold text-slate-600 ${
                          pageNumPosition === 'bottom-center'
                            ? 'bottom-1 inset-x-0 text-center'
                            : pageNumPosition === 'bottom-right'
                              ? 'bottom-1 right-2'
                              : 'top-1 right-2'
                        }`}
                      >
                        {formatPageLabel(page.pageNumber, pages.length)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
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
          downloadPdfBytes(previewBytes, buildDocNookFilename(pdfFileName, 'stamped', 'pdf', 'Document'))
        }
        onPrint={() => previewBytes && printPdfBytesInBrowser(previewBytes)}
      />
    </div>
  );
}
