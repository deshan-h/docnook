import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Maximize2,
  PanelLeft,
  Printer,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState } from 'react';

GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

function PdfCanvasPage({ pdfDoc, pageNumber, zoom, onVisible }) {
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

        renderTask = page.render({ canvasContext: context, viewport: renderViewport });
        await renderTask.promise;
      } catch {
        // ignore cancelled renders when zooming or closing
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
      <div className="overflow-hidden rounded-sm bg-white shadow-xl ring-1 ring-black/20">
        <canvas ref={canvasRef} className="block" />
      </div>
      <span className="text-[11px] font-medium text-slate-400">Page {pageNumber}</span>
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

        const baseViewport = page.getViewport({ scale: 1 });
        const thumbScale = Math.min(112 / baseViewport.width, 148 / baseViewport.height);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: thumbScale });
        const renderViewport = page.getViewport({ scale: thumbScale * dpr });
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        renderTask = page.render({ canvasContext: context, viewport: renderViewport });
        await renderTask.promise;
      } catch {
        // ignore cancelled renders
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
      className={`group flex w-full cursor-pointer flex-col items-center gap-1.5 overflow-hidden rounded-md p-2 transition ${
        active ? 'bg-indigo-600/25 ring-2 ring-indigo-400' : 'hover:bg-slate-800/80'
      }`}
    >
      <div className="flex max-w-full items-center justify-center overflow-hidden rounded-xs bg-white shadow-sm">
        <canvas ref={canvasRef} className="block h-auto max-w-full" />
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

/**
 * Full-screen browser PDF previewer with thumbnail navigation, zoom, download, and browser print.
 */
export default function PdfViewerModal({
  isOpen,
  pdfBytes,
  isGenerating,
  onClose,
  onDownload,
  onPrint,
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

  const isCurrentBytes = Boolean(pdfBytes && docState.bytes === pdfBytes);
  const pdfDoc = isCurrentBytes ? docState.doc : null;
  const numPages = isCurrentBytes ? docState.numPages : 0;
  const loadError = isCurrentBytes ? docState.error : null;
  const loadingDoc = Boolean(isOpen && pdfBytes && !isCurrentBytes);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !pdfBytes) return undefined;

    let cancelled = false;
    let loadedDoc = null;
    const loadingTask = getDocument({ data: pdfBytes.slice() });

    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        loadedDoc = doc;
        setCurrentPage(1);
        setDocState({
          bytes: pdfBytes,
          doc,
          numPages: doc.numPages,
          error: null,
        });
      })
      .catch((error) => {
        if (!cancelled) {
          setDocState({
            bytes: pdfBytes,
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
  }, [isOpen, pdfBytes]);

  if (!isOpen) return null;

  const jumpToPage = (pageNum) => {
    const clamped = Math.max(1, Math.min(numPages || 1, pageNum));
    setCurrentPage(clamped);
    const el = document.getElementById(`pdf-viewer-page-${clamped}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const pageNumbers = Array.from({ length: numPages }, (_, idx) => idx + 1);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 text-slate-100 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="DocNook PDF Viewer"
    >
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowThumbnails((v) => !v)}
            className={`cursor-pointer rounded-md p-2 text-slate-300 transition hover:bg-slate-800 hover:text-white ${
              showThumbnails ? 'bg-slate-800 text-white' : ''
            }`}
            title="Toggle page thumbnails"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-indigo-400" />
            <span className="text-sm font-semibold text-white">PDF Preview</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => jumpToPage(currentPage - 1)}
              className="cursor-pointer rounded p-0.5 text-slate-300 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-16 text-center font-medium tabular-nums text-slate-200">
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

          <div className="flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="cursor-pointer rounded p-0.5 text-slate-300 hover:bg-slate-700"
              title="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="min-w-12 text-center font-semibold tabular-nums text-slate-200">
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
            disabled={!pdfBytes}
            onClick={onDownload}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </button>

          <button
            type="button"
            disabled={!pdfBytes}
            onClick={onPrint}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>

          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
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
              <span className="text-sm font-medium">Rendering PDF preview...</span>
            </div>
          ) : loadError ? (
            <div className="flex h-full items-center justify-center">
              <div className="rounded-md border border-rose-500/40 bg-rose-950/50 px-5 py-4 text-sm text-rose-200">
                {loadError}
              </div>
            </div>
          ) : pdfDoc ? (
            <div className="mx-auto flex flex-col items-center gap-8 pb-8">
              {pageNumbers.map((pageNumber) => (
                <PdfCanvasPage
                  key={pageNumber}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNumber}
                  zoom={zoom}
                  onVisible={setCurrentPage}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
