import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  FileArchive,
  FileImage,
  FileUp,
  Loader2,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildZipBlob } from '../utils/zipBuilder';

GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

const DPI_OPTIONS = [
  { id: '72', label: '72 DPI (Fast / Compact)', scale: 1 },
  { id: '150', label: '150 DPI (Standard)', scale: 150 / 72 },
  { id: '200', label: '200 DPI (Crisp)', scale: 200 / 72 },
  { id: '300', label: '300 DPI (Print Quality)', scale: 300 / 72 },
];

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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
    setSelectedPages([]);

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
        const thumbViewport = page.getViewport({ scale: 0.45 });

        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(thumbViewport.width);
        canvas.height = Math.floor(thumbViewport.height);
        const ctx = canvas.getContext('2d');
        await page.render({ canvasContext: ctx, viewport: thumbViewport }).promise;

        renderedThumbs.push({
          pageNumber: pageNum,
          thumbUrl: canvas.toDataURL('image/jpeg', 0.82),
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
      : pages.map((p) => p.pageNumber);
  }, [pages, pageRange, selectedPages]);

  const togglePageSelection = (pageNumber) => {
    setPageRange('');
    setSelectedPages((prev) =>
      prev.includes(pageNumber)
        ? prev.filter((p) => p !== pageNumber)
        : [...prev, pageNumber]
    );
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
      // Fill white background for JPG so transparent PDFs don't turn black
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
      triggerBlobDownload(blob, `${baseName}-page-${pageNumber}.${ext}`);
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
          triggerBlobDownload(blob, filename);
          await new Promise((r) => setTimeout(r, 120));
        }
      }

      if (asZip) {
        const zipBlob = buildZipBlob(zipEntries);
        triggerBlobDownload(zipBlob, `${baseName}-images.zip`);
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
    setFeedback(null);
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100 dark:bg-sky-950/60 dark:text-sky-400 dark:ring-sky-900">
            <FileImage className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white sm:text-xl">
              PDF to JPG / PNG
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Convert PDF pages into crisp high-DPI JPG or PNG images locally in your browser.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <FileUp className="h-4 w-4" />
            {pages.length > 0 ? 'Open Another PDF' : 'Select PDF File'}
          </button>
          {pages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Export Settings */}
        <aside className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Conversion Settings
            </h2>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Output Format
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'jpeg', label: 'JPG', desc: 'Smaller file size' },
                { id: 'png', label: 'PNG', desc: 'Lossless sharp text' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFormat(opt.id)}
                  className={`cursor-pointer rounded-xl border p-2.5 text-left transition ${
                    format === opt.id
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-900 ring-1 ring-indigo-600 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {format === 'jpeg' && (
            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400">
                <span>JPG Quality</span>
                <span>{jpgQuality}%</span>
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
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
            >
              Resolution (DPI)
            </label>
            <select
              id="pdf-dpi-select"
              value={dpiId}
              onChange={(e) => setDpiId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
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
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
            >
              Page Range (Optional)
            </label>
            <input
              id="pdf-page-range"
              type="text"
              placeholder="All selected (e.g. 1-3, 5)"
              value={pageRange}
              onChange={(e) => setPageRange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              disabled={pages.length === 0 || exporting}
              onClick={() => handleExportAll(true)}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileArchive className="h-4 w-4" />
              )}
              {exporting
                ? `Exporting ${exportProgress.current}/${exportProgress.total}...`
                : `Download ZIP (${effectiveTargetPages.length} ${format.toUpperCase()})`}
            </button>

            <button
              type="button"
              disabled={pages.length === 0 || exporting}
              onClick={() => handleExportAll(false)}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Download Files Individually
            </button>
          </div>
        </aside>

        {/* Right Page Preview Grid */}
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
          className={`rounded-2xl border bg-white p-5 shadow-xs transition dark:bg-slate-900 lg:col-span-8 ${
            dragActive
              ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          {loadingPdf ? (
            <div className="flex min-h-80 flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
              <span className="text-xs font-semibold">Rendering PDF pages...</span>
            </div>
          ) : pages.length === 0 ? (
            <div className="flex min-h-80 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/60 p-8 text-center dark:border-slate-700 dark:bg-slate-950/40">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 ring-1 ring-sky-100 dark:bg-sky-950/60 dark:text-sky-400 dark:ring-sky-900">
                <FileImage className="h-7 w-7" />
              </div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                Drop a PDF Here to Convert
              </h3>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Select individual pages or export the entire document to JPG or PNG at up to 300 DPI.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <FileUp className="h-4 w-4" />
                Choose PDF
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  {pdfFileName}.pdf &middot; {pages.length} Pages ({effectiveTargetPages.length} selected)
                </span>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setPageRange('');
                      setSelectedPages(pages.map((p) => p.pageNumber));
                    }}
                    className="cursor-pointer font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Select All
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPageRange('');
                      setSelectedPages([]);
                    }}
                    className="cursor-pointer font-semibold text-slate-500 hover:underline dark:text-slate-400"
                  >
                    Deselect All
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                {pages.map((page) => {
                  const isChecked = pageRange.trim()
                    ? effectiveTargetPages.includes(page.pageNumber)
                    : selectedSet.has(page.pageNumber);

                  return (
                    <div
                      key={page.pageNumber}
                      onClick={() => togglePageSelection(page.pageNumber)}
                      className={`group flex cursor-pointer flex-col rounded-xl border p-2.5 transition ${
                        isChecked
                          ? 'border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-500 dark:border-indigo-400 dark:bg-indigo-950/30'
                          : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50'
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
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

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadSingle(page.pageNumber);
                          }}
                          className="cursor-pointer rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          title={`Download Page ${page.pageNumber} as ${format.toUpperCase()}`}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex h-44 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-800">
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
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
