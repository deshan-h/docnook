import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Maximize2,
  PanelLeft,
  Printer,
  RefreshCw,
  Sliders,
  Wifi,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState } from 'react';
import { openBridgePrinterProperties } from '../utils/bridgeClient';

GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

function PdfCanvasPage({ pdfDoc, pageNumber, zoom, grayscale, onVisible }) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask = null;

    async function renderPage() {
      if (!pdfDoc || !canvasRef.current) return;

      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;

        const baseScale = 1.25 * zoom;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: baseScale });
        const renderViewport = page.getViewport({ scale: baseScale * dpr });

        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        renderTask = page.render({
          canvasContext: context,
          viewport: renderViewport,
        });

        await renderTask.promise;
      } catch (error) {
        if (error?.name !== 'RenderingCancelledException' && !cancelled) {
          console.error(`Failed to render PDF page ${pageNumber}:`, error);
        }
      }
    }

    renderPage();

    return () => {
      cancelled = true;
      if (renderTask) renderTask.cancel();
    };
  }, [pdfDoc, pageNumber, zoom]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !onVisible) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.45) {
            onVisible(pageNumber);
          }
        }
      },
      { threshold: [0.45] }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [pageNumber, onVisible]);

  return (
    <div
      ref={containerRef}
      id={`pdf-viewer-page-${pageNumber}`}
      className="flex flex-col items-center gap-2"
    >
      <div
        className={`overflow-hidden rounded-sm bg-white shadow-xl ring-1 ring-black/20 ${
          grayscale ? 'grayscale' : ''
        }`}
      >
        <canvas ref={canvasRef} className="block" />
      </div>
      <span className="text-[11px] font-medium text-slate-400">
        Page {pageNumber}
      </span>
    </div>
  );
}

function PdfThumbnail({ pdfDoc, pageNumber, active, onClick }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask = null;

    async function renderThumb() {
      if (!pdfDoc || !canvasRef.current) return;

      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;

        const viewport = page.getViewport({ scale: 0.24 });
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);

        renderTask = page.render({ canvasContext: context, viewport });
        await renderTask.promise;
      } catch (error) {
        if (error?.name !== 'RenderingCancelledException' && !cancelled) {
          console.error(`Failed to render thumbnail ${pageNumber}:`, error);
        }
      }
    }

    renderThumb();

    return () => {
      cancelled = true;
      if (renderTask) renderTask.cancel();
    };
  }, [pdfDoc, pageNumber]);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-xl p-2 transition ${
        active ? 'bg-indigo-600/25 ring-2 ring-indigo-400' : 'hover:bg-slate-800/80'
      }`}
    >
      <div className="overflow-hidden rounded-xs bg-white shadow-sm">
        <canvas ref={canvasRef} className="block" />
      </div>
      <span
        className={`text-[11px] font-semibold ${
          active ? 'text-indigo-200' : 'text-slate-400 group-hover:text-slate-200'
        }`}
      >
        Page {pageNumber}
      </span>
    </button>
  );
}

export default function PdfViewerModal({
  isOpen,
  activeSide,
  onSwitchSide,
  pdfBytesBySide,
  isGenerating,
  onClose,
  onDownload,
  onDirectPrint,
  onBrowserPrint,
  bridgeOnline,
  printers,
  selectedPrinter,
  onSelectPrinter,
  onRefreshPrinters,
  busyPrint,
}) {
  const [docState, setDocState] = useState({
    bytes: null,
    doc: null,
    numPages: 0,
    error: null,
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [showThumbnails, setShowThumbnails] = useState(true);
  const [showPrintPanel, setShowPrintPanel] = useState(() => Boolean(bridgeOnline));

  // Adobe-Style Print Options State
  const [copies, setCopies] = useState(1);
  const [monochrome, setMonochrome] = useState(false);
  const [pagesMode, setPagesMode] = useState('all'); // 'all' | 'current' | 'range'
  const [pagesRange, setPagesRange] = useState('');
  const [subset, setSubset] = useState('all'); // 'all' | 'odd' | 'even'
  const [reversePages, setReversePages] = useState(false);

  const [handlingMode, setHandlingMode] = useState('size'); // 'size' | 'poster' | 'multiple' | 'booklet'
  const [scaleMode, setScaleMode] = useState('noscale'); // 'fit' | 'noscale' | 'shrink' | 'custom'
  const [customScale, setCustomScale] = useState(100);
  const [choosePaperByPdfSize, setChoosePaperByPdfSize] = useState(false);

  const [posterScale, setPosterScale] = useState(150);
  const [posterOverlapMm, setPosterOverlapMm] = useState(6);
  const [posterCutMarks, setPosterCutMarks] = useState(true);

  const [multiplePerSheet, setMultiplePerSheet] = useState(4);
  const [multipleCols, setMultipleCols] = useState(2);
  const [multipleRows, setMultipleRows] = useState(2);
  const [multipleOrder, setMultipleOrder] = useState('horizontal');
  const [multipleBorder, setMultipleBorder] = useState(false);

  const [bookletSubset, setBookletSubset] = useState('both');
  const [bookletBinding, setBookletBinding] = useState('left');

  const [duplexEnabled, setDuplexEnabled] = useState(false);
  const [duplexMode, setDuplexMode] = useState('manual');
  const [duplexFlip, setDuplexFlip] = useState('long');

  const [orientation, setOrientation] = useState('auto'); // 'auto' | 'portrait' | 'landscape'
  const [paperSize, setPaperSize] = useState('A4');
  const [pendingManualDuplex, setPendingManualDuplex] = useState(null);

  const activeBytes = pdfBytesBySide?.[activeSide] || null;
  const isCurrentBytes = Boolean(activeBytes && docState.bytes === activeBytes);
  const pdfDoc = isCurrentBytes ? docState.doc : null;
  const numPages = isCurrentBytes ? docState.numPages : 0;
  const loadError = isCurrentBytes ? docState.error : null;
  const loadingDoc = Boolean(isOpen && activeBytes && !isCurrentBytes);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !activeBytes) return undefined;

    let cancelled = false;
    let loadedDoc = null;
    const loadingTask = getDocument({ data: activeBytes.slice() });

    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        loadedDoc = doc;
        setCurrentPage(1);
        setDocState({
          bytes: activeBytes,
          doc,
          numPages: doc.numPages,
          error: null,
        });
      })
      .catch((error) => {
        if (!cancelled) {
          setDocState({
            bytes: activeBytes,
            doc: null,
            numPages: 0,
            error: error instanceof Error ? error.message : 'Unable to preview PDF',
          });
        }
      });

    return () => {
      cancelled = true;
      loadingTask.destroy().catch(() => {});
      if (loadedDoc) loadedDoc.destroy().catch(() => {});
    };
  }, [isOpen, activeBytes]);

  if (!isOpen) return null;

  const jumpToPage = (pageNum) => {
    const clamped = Math.max(1, Math.min(numPages || 1, pageNum));
    setCurrentPage(clamped);
    const el = document.getElementById(`pdf-viewer-page-${clamped}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleOpenProperties = async () => {
    if (!bridgeOnline) return;
    await openBridgePrinterProperties(selectedPrinter);
  };

  const handleDirectPrintSubmit = async () => {
    const result = await onDirectPrint(activeSide, {
      printer: selectedPrinter,
      copies,
      monochrome,
      pagesMode,
      currentPage,
      pagesRange: pagesRange.trim(),
      subset,
      reversePages,
      handlingMode,
      scaleMode,
      customScale,
      choosePaperByPdfSize,
      posterScale,
      posterOverlapMm,
      posterCutMarks,
      multiplePerSheet,
      multipleCols,
      multipleRows,
      multipleOrder,
      multipleBorder,
      bookletSubset,
      bookletBinding,
      duplexEnabled,
      duplexMode,
      duplexFlip,
      duplexPhase: 'front',
      orientation,
      paperSize,
    });

    if (result?.manualDuplexPending && result.backPdfBase64) {
      setPendingManualDuplex({
        backPdfBase64: result.backPdfBase64,
        printer: selectedPrinter,
        copies,
        monochrome,
      });
    }
  };

  const handleManualBackPrint = async () => {
    if (!pendingManualDuplex) return;
    await onDirectPrint(activeSide, {
      pdfBase64Override: pendingManualDuplex.backPdfBase64,
      printer: pendingManualDuplex.printer,
      copies: pendingManualDuplex.copies,
      monochrome: pendingManualDuplex.monochrome,
      scale: 'noscale',
    });
    setPendingManualDuplex(null);
  };

  const pageNumbers = Array.from({ length: numPages }, (_, idx) => idx + 1);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 text-slate-100 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="ShopToolsHub PDF Viewer and Print Studio"
    >
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowThumbnails((v) => !v)}
            className={`cursor-pointer rounded-lg p-2 text-slate-300 transition hover:bg-slate-800 hover:text-white ${
              showThumbnails ? 'bg-slate-800 text-white' : ''
            }`}
            title="Toggle page thumbnails"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-indigo-400" />
            <span className="text-sm font-bold text-white">In-App PDF Viewer</span>
          </div>

          <div className="flex rounded-lg bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => onSwitchSide('front')}
              className={`cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition ${
                activeSide === 'front'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Front PDF
            </button>
            <button
              type="button"
              onClick={() => onSwitchSide('back')}
              className={`cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition ${
                activeSide === 'back'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Back PDF
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-xs">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => jumpToPage(currentPage - 1)}
              className="cursor-pointer rounded p-0.5 text-slate-300 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-18 text-center font-medium text-slate-200">
              {numPages > 0 ? `${currentPage} / ${numPages}` : '0 / 0'}
            </span>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => jumpToPage(currentPage + 1)}
              className="cursor-pointer rounded p-0.5 text-slate-300 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="cursor-pointer rounded p-0.5 text-slate-300 hover:bg-slate-700"
              title="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="min-w-12 text-center font-semibold text-slate-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
              className="cursor-pointer rounded p-0.5 text-slate-300 hover:bg-slate-700"
              title="Zoom in"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-300 hover:bg-slate-700"
              title="Reset zoom to 100%"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!activeBytes}
            onClick={() => onDownload(activeSide)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </button>

          <button
            type="button"
            disabled={!activeBytes}
            onClick={() => onBrowserPrint(activeSide)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>

          {bridgeOnline && (
            <button
              type="button"
              onClick={() => setShowPrintPanel((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                showPrintPanel
                  ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                  : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Printer className="h-3.5 w-3.5" />
              Print Options
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="Close PDF viewer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Viewer Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {showThumbnails && (
          <aside className="hidden w-40 shrink-0 overflow-y-auto border-r border-slate-800 bg-slate-900/90 p-3 sm:block">
            <div className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Pages ({numPages})
            </div>
            <div className="space-y-2">
              {pageNumbers.map((pageNumber) => (
                <PdfThumbnail
                  key={pageNumber}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNumber}
                  active={currentPage === pageNumber}
                  onClick={() => jumpToPage(pageNumber)}
                />
              ))}
            </div>
          </aside>
        )}

        <div className="flex-1 overflow-auto bg-slate-800/70 p-6 sm:p-8">
          {isGenerating || loadingDoc ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-300">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-400" />
              <span className="text-sm font-medium">
                Rendering {activeSide.toUpperCase()} PDF preview...
              </span>
            </div>
          ) : loadError ? (
            <div className="flex h-full items-center justify-center">
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-5 py-4 text-sm text-rose-200">
                {loadError}
              </div>
            </div>
          ) : pdfDoc ? (
            <div className="mx-auto flex flex-col items-center gap-8 pb-8">
              {pageNumbers.map((pageNumber) => (
                <PdfCanvasPage
                  key={`${activeSide}-${pageNumber}`}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNumber}
                  zoom={zoom}
                  grayscale={monochrome}
                  onVisible={setCurrentPage}
                />
              ))}
            </div>
          ) : null}
        </div>

        {/* Full Adobe-Style Print Options Sidebar (only when Desktop Bridge is connected) */}
        {bridgeOnline && showPrintPanel && (
          <aside className="w-96 shrink-0 overflow-y-auto border-l border-slate-800 bg-slate-900 p-4">
            <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Printer className="h-4 w-4 text-indigo-400" />
                <h3 className="text-sm font-bold text-white">
                  Print {activeSide === 'front' ? 'Front' : 'Back'} PDF
                </h3>
              </div>
              {bridgeOnline ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
                  <Wifi className="h-3 w-3" />
                  Direct Ready
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/30">
                  <WifiOff className="h-3 w-3" />
                  Browser Mode
                </span>
              )}
            </div>

            <div className="space-y-3.5 text-xs">
              {/* Printer + Properties */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="font-bold uppercase tracking-wide text-slate-400">
                    Printer
                  </label>
                  {bridgeOnline && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleOpenProperties}
                        className="inline-flex cursor-pointer items-center gap-1 font-semibold text-slate-300 hover:text-white"
                      >
                        <Sliders className="h-3 w-3" />
                        Properties
                      </button>
                      <button
                        type="button"
                        onClick={onRefreshPrinters}
                        className="inline-flex cursor-pointer items-center gap-1 font-semibold text-indigo-400 hover:text-indigo-300"
                      >
                        <RefreshCw className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>

                {bridgeOnline ? (
                  <select
                    value={selectedPrinter}
                    onChange={(e) => onSelectPrinter(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  >
                    {printers.length === 0 ? (
                      <option value="">Default System Printer</option>
                    ) : (
                      printers.map((p) => {
                        const name = p.name || p.deviceId;
                        return (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        );
                      })
                    )}
                  </select>
                ) : (
                  <div className="text-[11px] text-slate-400">
                    Start Desktop App for direct printer selection &amp; Properties.
                  </div>
                )}

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-slate-300">
                    <span>Copies:</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={copies}
                      onChange={(e) => setCopies(Math.max(1, Number(e.target.value) || 1))}
                      disabled={!bridgeOnline}
                      className="w-16 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-white disabled:opacity-50"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center gap-1.5 text-slate-200">
                    <input
                      type="checkbox"
                      checked={monochrome}
                      onChange={(e) => setMonochrome(e.target.checked)}
                    />
                    <span>Grayscale (B&amp;W)</span>
                  </label>
                </div>
              </div>

              {/* Pages to Print */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <div className="mb-2 font-bold uppercase tracking-wide text-slate-400">
                  Pages to Print
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'current', label: 'Current' },
                    { id: 'range', label: 'Pages' },
                  ].map((opt) => (
                    <label key={opt.id} className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="radio"
                        name="viewer-pages-mode"
                        checked={pagesMode === opt.id}
                        onChange={() => setPagesMode(opt.id)}
                        disabled={!bridgeOnline}
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                  {pagesMode === 'range' && (
                    <input
                      type="text"
                      placeholder="1-3, 5"
                      value={pagesRange}
                      onChange={(e) => setPagesRange(e.target.value)}
                      disabled={!bridgeOnline}
                      className="w-24 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                    />
                  )}
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2">
                  <select
                    value={subset}
                    onChange={(e) => setSubset(e.target.value)}
                    disabled={!bridgeOnline}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-white"
                  >
                    <option value="all">All pages in range</option>
                    <option value="odd">Odd pages only</option>
                    <option value="even">Even pages only</option>
                  </select>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                    <input
                      type="checkbox"
                      checked={reversePages}
                      onChange={(e) => setReversePages(e.target.checked)}
                      disabled={!bridgeOnline}
                    />
                    <span>Reverse pages</span>
                  </label>
                </div>
              </div>

              {/* Page Sizing & Handling */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <div className="mb-2 font-bold uppercase tracking-wide text-slate-400">
                  Page Sizing &amp; Handling
                </div>
                <div className="mb-2.5 grid grid-cols-4 gap-1">
                  {[
                    { id: 'size', label: 'Size' },
                    { id: 'poster', label: 'Poster' },
                    { id: 'multiple', label: 'Multiple' },
                    { id: 'booklet', label: 'Booklet' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setHandlingMode(tab.id)}
                      className={`cursor-pointer rounded-lg py-1.5 text-[11px] font-semibold transition ${
                        handlingMode === tab.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {handlingMode === 'size' && (
                  <div className="space-y-1.5">
                    {[
                      { id: 'fit', label: 'Fit' },
                      { id: 'noscale', label: 'Actual size (100%)' },
                      { id: 'shrink', label: 'Shrink oversized pages' },
                    ].map((opt) => (
                      <label key={opt.id} className="flex cursor-pointer items-center gap-2">
                        <input
                          type="radio"
                          name="viewer-scale-mode"
                          checked={scaleMode === opt.id}
                          onChange={() => setScaleMode(opt.id)}
                          disabled={!bridgeOnline}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                    <div className="flex items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="radio"
                          name="viewer-scale-mode"
                          checked={scaleMode === 'custom'}
                          onChange={() => setScaleMode('custom')}
                          disabled={!bridgeOnline}
                        />
                        <span>Custom Scale:</span>
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={400}
                        value={customScale}
                        onChange={(e) => setCustomScale(Number(e.target.value) || 100)}
                        disabled={!bridgeOnline || scaleMode !== 'custom'}
                        className="w-16 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-white disabled:opacity-40"
                      />
                      <span>%</span>
                    </div>
                    <label className="mt-1 flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={choosePaperByPdfSize}
                        onChange={(e) => setChoosePaperByPdfSize(e.target.checked)}
                        disabled={!bridgeOnline}
                      />
                      <span>Choose paper source by PDF size</span>
                    </label>
                  </div>
                )}

                {handlingMode === 'poster' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <label>
                        <span className="block text-[11px] text-slate-400">Tile Scale (%)</span>
                        <input
                          type="number"
                          min={50}
                          max={400}
                          value={posterScale}
                          onChange={(e) => setPosterScale(Number(e.target.value) || 150)}
                          className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        />
                      </label>
                      <label>
                        <span className="block text-[11px] text-slate-400">Overlap (mm)</span>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={posterOverlapMm}
                          onChange={(e) => setPosterOverlapMm(Number(e.target.value) || 0)}
                          className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        />
                      </label>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={posterCutMarks}
                        onChange={(e) => setPosterCutMarks(e.target.checked)}
                      />
                      <span>Cut marks</span>
                    </label>
                  </div>
                )}

                {handlingMode === 'multiple' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <label>
                        <span className="block text-[11px] text-slate-400">Pages per sheet</span>
                        <select
                          value={multiplePerSheet}
                          onChange={(e) =>
                            setMultiplePerSheet(
                              e.target.value === 'custom' ? 'custom' : Number(e.target.value)
                            )
                          }
                          className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        >
                          <option value={2}>2</option>
                          <option value={4}>4</option>
                          <option value={6}>6</option>
                          <option value={9}>9</option>
                          <option value={16}>16</option>
                          <option value="custom">Custom</option>
                        </select>
                      </label>
                      <label>
                        <span className="block text-[11px] text-slate-400">Order</span>
                        <select
                          value={multipleOrder}
                          onChange={(e) => setMultipleOrder(e.target.value)}
                          className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        >
                          <option value="horizontal">Horizontal</option>
                          <option value="horizontal-reverse">Horizontal Rev.</option>
                          <option value="vertical">Vertical</option>
                          <option value="vertical-reverse">Vertical Rev.</option>
                        </select>
                      </label>
                    </div>
                    {multiplePerSheet === 'custom' && (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min={1}
                          max={6}
                          value={multipleCols}
                          onChange={(e) => setMultipleCols(Number(e.target.value) || 2)}
                          className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        />
                        <input
                          type="number"
                          min={1}
                          max={6}
                          value={multipleRows}
                          onChange={(e) => setMultipleRows(Number(e.target.value) || 2)}
                          className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        />
                      </div>
                    )}
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={multipleBorder}
                        onChange={(e) => setMultipleBorder(e.target.checked)}
                      />
                      <span>Print page border</span>
                    </label>
                  </div>
                )}

                {handlingMode === 'booklet' && (
                  <div className="grid grid-cols-2 gap-2">
                    <label>
                      <span className="block text-[11px] text-slate-400">Booklet subset</span>
                      <select
                        value={bookletSubset}
                        onChange={(e) => setBookletSubset(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                      >
                        <option value="both">Both sides</option>
                        <option value="front">Front side only</option>
                        <option value="back">Back side only</option>
                      </select>
                    </label>
                    <label>
                      <span className="block text-[11px] text-slate-400">Binding</span>
                      <select
                        value={bookletBinding}
                        onChange={(e) => setBookletBinding(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                      >
                        <option value="left">Left</option>
                        <option value="right">Right</option>
                      </select>
                    </label>
                  </div>
                )}
              </div>

              {/* Duplex & Orientation */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <label className="flex cursor-pointer items-center gap-2 font-semibold text-white">
                  <input
                    type="checkbox"
                    checked={duplexEnabled}
                    onChange={(e) => setDuplexEnabled(e.target.checked)}
                    disabled={!bridgeOnline}
                  />
                  <span>Print on both sides of paper</span>
                </label>

                {duplexEnabled && (
                  <div className="mt-2 space-y-2 pl-5">
                    <div className="flex gap-3">
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          name="viewer-duplex-flip"
                          checked={duplexFlip === 'long'}
                          onChange={() => setDuplexFlip('long')}
                        />
                        <span>Long edge</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          name="viewer-duplex-flip"
                          checked={duplexFlip === 'short'}
                          onChange={() => setDuplexFlip('short')}
                        />
                        <span>Short edge</span>
                      </label>
                    </div>
                    <select
                      value={duplexMode}
                      onChange={(e) => setDuplexMode(e.target.value)}
                      className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-white"
                    >
                      <option value="manual">Manual 2-Step (Brother DCP-T220)</option>
                      <option value="auto">Auto-Duplex (Printer Driver)</option>
                    </select>
                  </div>
                )}

                <div className="mt-2.5 border-t border-slate-800 pt-2">
                  <div className="mb-1 text-[11px] font-bold uppercase text-slate-400">
                    Orientation &amp; Paper
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {[
                      { id: 'auto', label: 'Auto' },
                      { id: 'portrait', label: 'Portrait' },
                      { id: 'landscape', label: 'Landscape' },
                    ].map((opt) => (
                      <label key={opt.id} className="flex cursor-pointer items-center gap-1">
                        <input
                          type="radio"
                          name="viewer-orientation"
                          checked={orientation === opt.id}
                          onChange={() => setOrientation(opt.id)}
                          disabled={!bridgeOnline}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                  <select
                    value={paperSize}
                    onChange={(e) => setPaperSize(e.target.value)}
                    disabled={!bridgeOnline}
                    className="mt-2 w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-white"
                  >
                    <option value="A4">A4 (8.27 x 11.69 in)</option>
                    <option value="Letter">Letter (8.5 x 11 in)</option>
                    <option value="Legal">Legal (8.5 x 14 in)</option>
                    <option value="A5">A5 (5.83 x 8.27 in)</option>
                  </select>
                </div>
              </div>

              {pendingManualDuplex && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/50 p-3 text-amber-200">
                  <div className="font-bold">Step 1 (Fronts) Printed!</div>
                  <p className="mt-1 text-[11px]">
                    Reload the printed stack without shuffling, then click below to print Back pages.
                  </p>
                  <button
                    type="button"
                    onClick={handleManualBackPrint}
                    className="mt-2 w-full cursor-pointer rounded-lg bg-amber-600 py-1.5 font-bold text-white hover:bg-amber-500"
                  >
                    Print Back Pages
                  </button>
                </div>
              )}

              {/* Actions */}
              <div className="space-y-2 pt-1">
                {bridgeOnline && (
                  <button
                    type="button"
                    disabled={!activeBytes || busyPrint}
                    onClick={handleDirectPrintSubmit}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busyPrint ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Printer className="h-4 w-4" />
                    )}
                    Print Directly
                  </button>
                )}

                <button
                  type="button"
                  disabled={!activeBytes || busyPrint}
                  onClick={() => onBrowserPrint(activeSide)}
                  className={`inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    bridgeOnline
                      ? 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                      : 'bg-indigo-600 text-white hover:bg-indigo-500'
                  }`}
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print via Browser Dialog
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
