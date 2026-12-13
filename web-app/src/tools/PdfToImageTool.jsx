import {
  Check,
  CheckSquare,
  Download,
  Eraser,
  Eye,
  FileArchive,
  FileImage,
  FileUp,
  Image as ImageIcon,
  Layers,
  ListFilter,
  Loader2,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FeedbackBanner from '../components/FeedbackBanner';
import RibbonButton from '../components/RibbonButton';
import { downloadBlob } from '../utils/browserFileActions';
import { buildZipBlob } from '../utils/zipBuilder';

GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

const DPI_OPTIONS = [
  { id: '72', label: '72 DPI (Fast / Compact)', scale: 1 },
  { id: '150', label: '150 DPI (Standard)', scale: 150 / 72 },
  { id: '200', label: '200 DPI (Crisp)', scale: 200 / 72 },
  { id: '300', label: '300 DPI (Print Quality)', scale: 300 / 72 },
];

function parsePageSelection(totalPages, rangeText) {
  if (!rangeText || !rangeText.trim()) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const picked = new Set();
  for (const raw of rangeText.split(',')) {
    const part = raw.trim();
    if (!part) continue;
    if (part.includes('-')) {
      const [a, b] = part.split('-').map((n) => Number(n.trim()));
      if (Number.isInteger(a) && Number.isInteger(b)) {
        const start = Math.max(1, Math.min(a, b));
        const end = Math.min(totalPages, Math.max(a, b));
        for (let p = start; p <= end; p += 1) picked.add(p);
      }
    } else {
      const p = Number(part);
      if (Number.isInteger(p) && p >= 1 && p <= totalPages) picked.add(p);
    }
  }
  return picked.size > 0
    ? Array.from(picked).sort((a, b) => a - b)
    : Array.from({ length: totalPages }, (_, i) => i + 1);
}

export default function PdfToImageTool() {
  const [pdfFileName, setPdfFileName] = useState('');
  const [pdfBytes, setPdfBytes] = useState(null);
  const [pages, setPages] = useState([]); // { pageNumber, thumbUrl, widthPt, heightPt }
  const [selectedPages, setSelectedPages] = useState([]);

  const [format, setFormat] = useState('jpeg'); // 'jpeg' | 'png'
  const [jpgQuality, setJpgQuality] = useState(92);
  const [dpiId, setDpiId] = useState('200');
  const [pageRange, setPageRange] = useState('');

  const [loadingPdf, setLoadingPdf] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState({ current: 0, total: 0 });
  const [dragActive, setDragActive] = useState(false);
  const [hoverPageNum, setHoverPageNum] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const fileInputRef = useRef(null);
  const pdfDocRef = useRef(null);

  useEffect(() => {
    return () => {
      if (pdfDocRef.current) {
        pdfDocRef.current.destroy().catch(() => {});
        pdfDocRef.current = null;
      }
    };
  }, []);

  const loadPdfFile = useCallback(async (file) => {
    if (!file || (!file.type.includes('pdf') && !file.name.toLowerCase().endsWith('.pdf'))) {
      setFeedback({ type: 'error', message: 'Please select a valid PDF file.' });
      return;
    }

    setLoadingPdf(true);
    setFeedback(null);
    setPages([]);

    try {
      if (pdfDocRef.current) {
        await pdfDocRef.current.destroy().catch(() => {});
        pdfDocRef.current = null;
      }

      const arrayBuffer = await file.arrayBuffer();
      const rawBytes = new Uint8Array(arrayBuffer);
      const doc = await getDocument({ data: rawBytes.slice() }).promise;
      pdfDocRef.current = doc;

      const renderedThumbs = [];
      for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
        const page = await doc.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1 });
        const thumbViewport = page.getViewport({ scale: 0.7 });

        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(thumbViewport.width);
        canvas.height = Math.floor(thumbViewport.height);
        const ctx = canvas.getContext('2d');
        await page.render({ canvasContext: ctx, viewport: thumbViewport }).promise;

        renderedThumbs.push({
          pageNumber: pageNum,
          thumbUrl: canvas.toDataURL('image/jpeg', 0.86),
          widthPt: Math.round(baseViewport.width),
          heightPt: Math.round(baseViewport.height),
        });
      }

      setPdfFileName(file.name.replace(/\.pdf$/i, ''));
      setPdfBytes(rawBytes);
      setPages(renderedThumbs);
      setSelectedPages(renderedThumbs.map((p) => p.pageNumber));
      setPageRange('');
      setFeedback({
        type: 'success',
        message: `Loaded "${file.name}" (${doc.numPages} page${doc.numPages === 1 ? '' : 's'}).`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to read PDF file.',
      });
    } finally {
      setLoadingPdf(false);
    }
  }, []);

  const selectedSet = useMemo(() => new Set(selectedPages), [selectedPages]);

  const effectiveTargetPages = useMemo(() => {
    if (pages.length === 0) return [];
    if (pageRange.trim()) {
      return parsePageSelection(pages.length, pageRange);
    }
    return selectedPages.length > 0
      ? [...selectedPages].sort((a, b) => a - b)
      : [];
  }, [pages, pageRange, selectedPages]);

  const togglePageSelection = (pageNumber) => {
    setPageRange('');
    setSelectedPages((prev) =>
      prev.includes(pageNumber)
        ? prev.filter((p) => p !== pageNumber)
        : [...prev, pageNumber]
    );
  };

  const handleQuickSelect = (mode) => {
    if (pages.length === 0) return;
    setPageRange('');
    if (mode === 'all') {
      setSelectedPages(pages.map((p) => p.pageNumber));
    } else if (mode === 'none') {
      setSelectedPages([]);
    } else if (mode === 'odd') {
      setSelectedPages(pages.filter((p) => p.pageNumber % 2 === 1).map((p) => p.pageNumber));
    } else if (mode === 'even') {
      setSelectedPages(pages.filter((p) => p.pageNumber % 2 === 0).map((p) => p.pageNumber));
    }
  };

  const renderPageToBlob = async (pageNumber) => {
    if (!pdfDocRef.current && !pdfBytes) {
      throw new Error('No PDF loaded');
    }
    const doc =
      pdfDocRef.current || (await getDocument({ data: pdfBytes.slice() }).promise);
    const dpiSpec = DPI_OPTIONS.find((d) => d.id === dpiId) || DPI_OPTIONS[2];
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: dpiSpec.scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');

    if (format === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    await page.render({ canvasContext: ctx, viewport }).promise;

    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const quality = format === 'jpeg' ? jpgQuality / 100 : undefined;

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Image encoding failed'))),
        mime,
        quality
      );
    });

    return {
      blob,
      ext: format === 'png' ? 'png' : 'jpg',
      width: canvas.width,
      height: canvas.height,
    };
  };

  const handleDownloadSingle = async (pageNumber) => {
    setExporting(true);
    setExportProgress({ current: 1, total: 1 });
    try {
      const { blob, ext } = await renderPageToBlob(pageNumber);
      const baseName = pdfFileName || 'document';
      downloadBlob(blob, `${baseName}-page-${pageNumber}.${ext}`);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Export failed.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleExportAll = async (asZip) => {
    if (effectiveTargetPages.length === 0) {
      setFeedback({ type: 'error', message: 'Select at least one page to export.' });
      return;
    }

    setExporting(true);
    setFeedback(null);
    setExportProgress({ current: 0, total: effectiveTargetPages.length });

    try {
      const baseName = pdfFileName || 'document';
      const zipEntries = [];

      for (let i = 0; i < effectiveTargetPages.length; i += 1) {
        const pageNum = effectiveTargetPages[i];
        setExportProgress({ current: i + 1, total: effectiveTargetPages.length });
        const { blob, ext } = await renderPageToBlob(pageNum);
        const filename = `${baseName}-page-${String(pageNum).padStart(2, '0')}.${ext}`;

        if (asZip) {
          const buf = await blob.arrayBuffer();
          zipEntries.push({ name: filename, bytes: new Uint8Array(buf) });
        } else {
          downloadBlob(blob, filename);
          await new Promise((r) => setTimeout(r, 120));
        }
      }

      if (asZip) {
        const zipBlob = buildZipBlob(zipEntries);
        downloadBlob(zipBlob, `${baseName}-images.zip`);
      }

      setFeedback({
        type: 'success',
        message: `Exported ${effectiveTargetPages.length} ${format.toUpperCase()} image${
          effectiveTargetPages.length === 1 ? '' : 's'
        }${asZip ? ' as ZIP' : ''}.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Batch export failed.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleClear = () => {
    if (pdfDocRef.current) {
      pdfDocRef.current.destroy().catch(() => {});
      pdfDocRef.current = null;
    }
    setPdfBytes(null);
    setPdfFileName('');
    setPages([]);
    setSelectedPages([]);
    setPageRange('');
    setHoverPageNum(null);
    setFeedback(null);
  };

  const hoveredPage = hoverPageNum
    ? pages.find((p) => p.pageNumber === hoverPageNum) || null
    : null;

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Top Action Ribbon Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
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
            label={pages.length > 0 ? 'Open PDF' : 'Import PDF'}
            onClick={() => fileInputRef.current?.click()}
            accent="text-amber-600 dark:text-amber-400"
          />

          <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={ImageIcon}
            label="JPG"
            active={format === 'jpeg'}
            onClick={() => setFormat('jpeg')}
            accent="text-sky-600 dark:text-sky-400"
            title="Export as JPG (smaller size)"
          />

          <RibbonButton
            icon={Layers}
            label="PNG"
            active={format === 'png'}
            onClick={() => setFormat('png')}
            accent="text-violet-600 dark:text-violet-400"
            title="Export as lossless PNG"
          />

          <RibbonButton
            icon={SlidersHorizontal}
            label="150 DPI"
            active={dpiId === '150'}
            onClick={() => setDpiId('150')}
            accent="text-slate-600 dark:text-slate-300"
          />

          <RibbonButton
            icon={SlidersHorizontal}
            label="300 DPI"
            active={dpiId === '300'}
            onClick={() => setDpiId('300')}
            accent="text-emerald-600 dark:text-emerald-400"
          />

          <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={CheckSquare}
            label="Select All"
            disabled={pages.length === 0}
            onClick={() => handleQuickSelect('all')}
            accent="text-indigo-600 dark:text-indigo-400"
          />

          <RibbonButton
            icon={ListFilter}
            label="Odd Pgs"
            disabled={pages.length === 0}
            onClick={() => handleQuickSelect('odd')}
            accent="text-sky-600 dark:text-sky-400"
          />

          <RibbonButton
            icon={ListFilter}
            label="Even Pgs"
            disabled={pages.length === 0}
            onClick={() => handleQuickSelect('even')}
            accent="text-sky-600 dark:text-sky-400"
          />

          <RibbonButton
            icon={Square}
            label="None"
            disabled={pages.length === 0}
            onClick={() => handleQuickSelect('none')}
            accent="text-slate-500 dark:text-slate-400"
          />

          <RibbonButton
            icon={Eraser}
            label="Clear"
            disabled={pages.length === 0}
            onClick={handleClear}
            accent="text-amber-600 dark:text-amber-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded bg-slate-100 px-2 py-1 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {pages.length > 0
              ? `${effectiveTargetPages.length}/${pages.length} Selected`
              : '0 Pages'}
          </span>

          <button
            type="button"
            disabled={effectiveTargetPages.length === 0 || exporting}
            onClick={() => handleExportAll(false)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            Save Files
          </button>

          <button
            type="button"
            disabled={effectiveTargetPages.length === 0 || exporting}
            onClick={() => handleExportAll(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileArchive className="h-3.5 w-3.5" />
            )}
            {exporting
              ? `Exporting ${exportProgress.current}/${exportProgress.total}`
              : `Download ZIP (${format.toUpperCase()})`}
          </button>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Main Split Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Compact Export Options */}
        <aside className="space-y-4 overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-3">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
            <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Export Settings
            </h2>
          </div>

          {format === 'jpeg' && (
            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400">
                <span>JPG Quality</span>
                <span className="font-mono tabular-nums">{jpgQuality}%</span>
              </div>
              <input
                type="range"
                min={60}
                max={100}
                value={jpgQuality}
                onChange={(e) => setJpgQuality(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="pdf-dpi-select"
              className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              Resolution (DPI)
            </label>
            <select
              id="pdf-dpi-select"
              value={dpiId}
              onChange={(e) => setDpiId(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {DPI_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="pdf-page-range"
              className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              Page Range (Optional)
            </label>
            <input
              id="pdf-page-range"
              type="text"
              placeholder="e.g. 1-3, 5"
              value={pageRange}
              onChange={(e) => setPageRange(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          {pdfFileName && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              <div className="truncate font-semibold text-slate-800 dark:text-slate-200">
                {pdfFileName}.pdf
              </div>
              <div className="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                {pages.length} total pages &middot; {effectiveTargetPages.length} to export
              </div>
            </div>
          )}
        </aside>

        {/* Scrollable PDF Page Preview Grid */}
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
          onScroll={() => setHoverPageNum(null)}
          className={`flex min-h-0 flex-1 flex-col overflow-y-auto rounded-lg border bg-white p-4 transition dark:bg-slate-900 lg:col-span-9 ${
            dragActive
              ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          {loadingPdf ? (
            <div className="flex h-full min-h-80 flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
              <span className="text-xs font-semibold">Rendering PDF pages...</span>
            </div>
          ) : pages.length === 0 ? (
            <div className="flex h-full min-h-80 flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50/60 p-8 text-center dark:border-slate-700 dark:bg-slate-950/40">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-lg bg-sky-50 text-sky-600 ring-1 ring-sky-100 dark:bg-sky-950/60 dark:text-sky-400 dark:ring-sky-900">
                <FileImage className="h-7 w-7" />
              </div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                Drop a PDF Here to Convert
              </h3>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Pick JPG or PNG in the toolbar above, select pages to keep, and click <strong>Download ZIP</strong>.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <FileUp className="h-4 w-4" />
                Choose PDF
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
              {pages.map((page) => {
                const isChecked = pageRange.trim()
                  ? effectiveTargetPages.includes(page.pageNumber)
                  : selectedSet.has(page.pageNumber);

                return (
                  <div
                    key={page.pageNumber}
                    onClick={() => togglePageSelection(page.pageNumber)}
                    className={`group flex cursor-pointer flex-col rounded-md border p-2 transition ${
                      isChecked
                        ? 'border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-500 dark:border-indigo-400 dark:bg-indigo-950/30'
                        : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded border ${
                            isChecked
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                          }`}
                        >
                          {isChecked && <Check className="h-3 w-3" />}
                        </span>
                        Page {page.pageNumber}
                      </span>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onMouseEnter={() => setHoverPageNum(page.pageNumber)}
                          onMouseLeave={() =>
                            setHoverPageNum((cur) => (cur === page.pageNumber ? null : cur))
                          }
                          onClick={(e) => e.stopPropagation()}
                          className="cursor-pointer rounded p-1 text-slate-400 transition hover:bg-indigo-50 hover:text-indigo-600 group-hover:text-slate-600 dark:text-slate-500 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-400 dark:group-hover:text-slate-300"
                          title="Hover to zoom page"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadSingle(page.pageNumber);
                          }}
                          className="cursor-pointer rounded p-1 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800"
                          title={`Download Page ${page.pageNumber} as ${format.toUpperCase()}`}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex h-44 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800">
                      <img
                        src={page.thumbUrl}
                        alt={`Page ${page.pageNumber}`}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Full-Window Hover Zoom Preview on Eye button */}
      {hoveredPage && (
        <div className="pointer-events-none fixed inset-0 z-50 hidden flex-col bg-slate-950/88 p-3 backdrop-blur-xs md:flex">
          <div className="mb-2 flex shrink-0 items-center justify-between gap-3 rounded-md border border-slate-800 bg-slate-900/95 px-3 py-1.5 text-slate-100">
            <div className="flex items-center gap-2">
              <span className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-bold text-white">
                Page {hoveredPage.pageNumber}
              </span>
              <span className="text-xs font-medium text-slate-300">
                {pdfFileName}.pdf
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              Move mouse off eye button to close
            </span>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-1">
            <img
              src={hoveredPage.thumbUrl}
              alt={`Page ${hoveredPage.pageNumber}`}
              className="max-h-full max-w-full rounded-sm bg-white object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
