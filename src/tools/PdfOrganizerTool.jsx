import {
  Check,
  CheckSquare,
  CopyPlus,
  Download,
  Eraser,
  Eye,
  FileOutput,
  FileStack,
  FileUp,
  ListFilter,
  Loader2,
  RotateCw,
  Square,
  Trash2,
} from 'lucide-react';
import { PDFDocument, degrees } from 'pdf-lib';
import { useMemo, useRef, useState } from 'react';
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

let nextSourceSeq = 1;
let nextPageSeq = 1;

export default function PdfOrganizerTool() {
  const [pages, setPages] = useState([]); // { uid, sourceId, sourceName, sourcePageIndex, thumbUrl, rotationDeg }
  const [selectedUids, setSelectedUids] = useState([]);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [hoverUid, setHoverUid] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerGenerating, setViewerGenerating] = useState(false);
  const [previewBytes, setPreviewBytes] = useState(null);

  const sourcesRef = useRef(new Map()); // sourceId -> Uint8Array
  const fileInputRef = useRef(null);

  const selectedSet = useMemo(() => new Set(selectedUids), [selectedUids]);

  const hoveredPage = useMemo(
    () => (hoverUid ? pages.find((p) => p.uid === hoverUid) || null : null),
    [hoverUid, pages]
  );

  const handleAddFiles = async (fileList) => {
    const pdfFiles = Array.from(fileList || []).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (pdfFiles.length === 0) {
      setFeedback({ type: 'error', message: 'Please select one or more PDF files.' });
      return;
    }

    setLoadingPdf(true);
    setFeedback(null);

    try {
      const addedPages = [];
      for (const file of pdfFiles) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const sourceId = `src-${nextSourceSeq++}`;
        sourcesRef.current.set(sourceId, bytes);

        const rendered = await renderPdfToPageImages(bytes, {
          targetWidth: 360,
          quality: 0.84,
        });

        for (const p of rendered.pages) {
          addedPages.push({
            uid: `pg-${nextPageSeq++}`,
            sourceId,
            sourceName: file.name,
            sourcePageIndex: p.pageNumber - 1,
            thumbUrl: p.dataUrl,
            rotationDeg: 0,
          });
        }
      }

      setPages((prev) => [...prev, ...addedPages]);
      setFeedback({
        type: 'success',
        message: `Added ${addedPages.length} page${addedPages.length === 1 ? '' : 's'} from ${pdfFiles.length} PDF${pdfFiles.length === 1 ? '' : 's'}. Drag cards to reorder.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to read PDF file(s).',
      });
    } finally {
      setLoadingPdf(false);
    }
  };

  const toggleSelect = (uid) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleQuickSelect = (mode) => {
    if (mode === 'all') {
      setSelectedUids(pages.map((p) => p.uid));
    } else if (mode === 'none') {
      setSelectedUids([]);
    } else if (mode === 'odd') {
      setSelectedUids(pages.filter((_, idx) => idx % 2 === 0).map((p) => p.uid));
    } else if (mode === 'even') {
      setSelectedUids(pages.filter((_, idx) => idx % 2 === 1).map((p) => p.uid));
    }
  };

  const rotateTargetPages = (uids) => {
    const targetSet = uids && uids.length > 0 ? new Set(uids) : null;
    setPages((prev) =>
      prev.map((p) =>
        !targetSet || targetSet.has(p.uid)
          ? { ...p, rotationDeg: (p.rotationDeg + 90) % 360 }
          : p
      )
    );
  };

  const handleDuplicateSelected = () => {
    if (selectedUids.length === 0) return;
    setPages((prev) => {
      const next = [];
      for (const p of prev) {
        next.push(p);
        if (selectedSet.has(p.uid)) {
          next.push({ ...p, uid: `pg-${nextPageSeq++}` });
        }
      }
      return next;
    });
  };

  const handleDeletePages = (uids) => {
    const removeSet = new Set(uids);
    setPages((prev) => prev.filter((p) => !removeSet.has(p.uid)));
    setSelectedUids((prev) => prev.filter((id) => !removeSet.has(id)));
    if (hoverUid && removeSet.has(hoverUid)) setHoverUid(null);
  };

  const handleDropReorder = (targetIdx) => {
    if (dragIndex === null || dragIndex === targetIdx) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    setPages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(dragIndex, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleClear = () => {
    sourcesRef.current.clear();
    setPages([]);
    setSelectedUids([]);
    setHoverUid(null);
    setPreviewBytes(null);
    setFeedback(null);
  };

  const buildPdfFromList = async (pageList) => {
    if (!pageList || pageList.length === 0) {
      throw new Error('No pages to export.');
    }

    const outDoc = await PDFDocument.create();
    const loadedCache = new Map();

    for (const item of pageList) {
      let srcDoc = loadedCache.get(item.sourceId);
      if (!srcDoc) {
        const rawBytes = sourcesRef.current.get(item.sourceId);
        if (!rawBytes) continue;
        srcDoc = await PDFDocument.load(rawBytes, { ignoreEncryption: true });
        loadedCache.set(item.sourceId, srcDoc);
      }
      const [copiedPage] = await outDoc.copyPages(srcDoc, [item.sourcePageIndex]);
      if (item.rotationDeg) {
        const existing = copiedPage.getRotation().angle || 0;
        copiedPage.setRotation(degrees((existing + item.rotationDeg) % 360));
      }
      outDoc.addPage(copiedPage);
    }

    return outDoc.save();
  };

  const handleDownloadPdf = async (onlySelected = false) => {
    const targetList = onlySelected
      ? pages.filter((p) => selectedSet.has(p.uid))
      : pages;
    if (targetList.length === 0) return;

    setBusyAction(onlySelected ? 'extract' : 'download');
    setFeedback(null);
    try {
      const bytes = await buildPdfFromList(targetList);
      const outName = buildDocNookFilename(
        targetList[0]?.sourceName,
        onlySelected ? 'extracted' : 'merged',
        'pdf',
        'PDF'
      );
      downloadPdfBytes(bytes, outName);
      setFeedback({
        type: 'success',
        message: `Saved ${outName} (${targetList.length} page${targetList.length === 1 ? '' : 's'}).`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'PDF export failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenPreview = async () => {
    if (pages.length === 0) return;
    setViewerOpen(true);
    setViewerGenerating(true);
    try {
      const bytes = await buildPdfFromList(pages);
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

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Top Action Ribbon Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) handleAddFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <RibbonButton
            icon={FileUp}
            label="Add PDFs"
            accent="text-indigo-600 dark:text-indigo-400"
            onClick={() => fileInputRef.current?.click()}
            title="Add one or more PDF files to merge or split"
          />

          <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={RotateCw}
            label="Rotate"
            disabled={pages.length === 0}
            onClick={() => rotateTargetPages(selectedUids)}
            title="Rotate selected pages (or all pages if none selected)"
          />
          <RibbonButton
            icon={CopyPlus}
            label="Duplicate"
            disabled={selectedUids.length === 0}
            onClick={handleDuplicateSelected}
            title="Duplicate selected pages"
          />
          <RibbonButton
            icon={Trash2}
            label="Delete"
            accent="text-rose-600 dark:text-rose-400"
            disabled={selectedUids.length === 0}
            onClick={() => handleDeletePages(selectedUids)}
            title="Remove selected pages"
          />

          <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={CheckSquare}
            label="All"
            disabled={pages.length === 0}
            onClick={() => handleQuickSelect('all')}
          />
          <RibbonButton
            icon={ListFilter}
            label="Odd"
            disabled={pages.length === 0}
            onClick={() => handleQuickSelect('odd')}
          />
          <RibbonButton
            icon={ListFilter}
            label="Even"
            disabled={pages.length === 0}
            onClick={() => handleQuickSelect('even')}
          />
          <RibbonButton
            icon={Square}
            label="None"
            disabled={selectedUids.length === 0}
            onClick={() => handleQuickSelect('none')}
          />
          <RibbonButton
            icon={Eraser}
            label="Clear"
            accent="text-amber-600 dark:text-amber-400"
            disabled={pages.length === 0}
            onClick={handleClear}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {pages.length} Page{pages.length === 1 ? '' : 's'}
            {selectedUids.length > 0 ? ` · ${selectedUids.length} Sel` : ''}
          </span>

          {selectedUids.length > 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleDownloadPdf(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
            >
              <FileOutput className="h-3.5 w-3.5" />
              Extract ({selectedUids.length})
            </button>
          )}

          <button
            type="button"
            disabled={pages.length === 0 || busyAction !== null}
            onClick={handleOpenPreview}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </button>

          <button
            type="button"
            disabled={pages.length === 0 || busyAction !== null}
            onClick={() => handleDownloadPdf(false)}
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

      {/* Full-Width Page Grid */}
      <section
        onDragOver={(e) => {
          if (dragIndex === null) {
            e.preventDefault();
            setDragActive(true);
          }
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          if (dragIndex === null && e.dataTransfer?.files?.length) {
            e.preventDefault();
            setDragActive(false);
            handleAddFiles(e.dataTransfer.files);
          }
        }}
        onScroll={() => setHoverUid(null)}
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
            icon={FileStack}
            tone="indigo"
            title="Drop Multiple PDFs to Merge, Split or Reorder"
            description="Drag & drop pages to reorder, rotate or delete unwanted pages, select pages to extract, or download the combined PDF."
            actionLabel="Choose PDFs"
            onAction={() => fileInputRef.current?.click()}
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {pages.map((page, index) => {
              const isSelected = selectedSet.has(page.uid);
              const isDropTarget = dragOverIndex === index && dragIndex !== index;
              return (
                <div
                  key={page.uid}
                  draggable
                  onDragStart={() => setDragIndex(index)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverIndex(index);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDropReorder(index);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onClick={() => toggleSelect(page.uid)}
                  className={`group relative flex cursor-grab flex-col rounded-lg border p-2 transition active:cursor-grabbing ${
                    isDropTarget
                      ? 'border-indigo-500 ring-2 ring-indigo-400/50'
                      : isSelected
                        ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500 dark:bg-indigo-950/50'
                        : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded border text-[10px] ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-300 bg-white text-transparent dark:border-slate-600 dark:bg-slate-900'
                        }`}
                      >
                        <Check className="h-3 w-3" />
                      </span>
                      <span className="text-[11px] font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        P.{index + 1}
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onMouseEnter={() => setHoverUid(page.uid)}
                        onMouseLeave={() => setHoverUid(null)}
                        className="rounded p-1 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-indigo-950/60"
                        title="Hover to zoom"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => rotateTargetPages([page.uid])}
                        className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800"
                        title="Rotate 90°"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePages([page.uid])}
                        className="cursor-pointer rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                        title="Delete page"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex h-40 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800">
                    <img
                      src={page.thumbUrl}
                      alt={`${page.sourceName} page ${page.sourcePageIndex + 1}`}
                      style={{ transform: `rotate(${page.rotationDeg}deg)` }}
                      className="max-h-full max-w-full object-contain transition-transform duration-150"
                      draggable={false}
                    />
                  </div>

                  <div className="mt-1 truncate text-[10px] text-slate-400">
                    {page.sourceName} (#{page.sourcePageIndex + 1})
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Hover Zoom Preview */}
      {hoveredPage && (
        <div className="pointer-events-none fixed inset-0 z-50 hidden flex-col bg-slate-950/88 p-3 backdrop-blur-xs md:flex">
          <div className="mb-2 flex shrink-0 items-center justify-between gap-3 rounded-md border border-slate-800 bg-slate-900/95 px-3 py-1.5 text-slate-100">
            <span className="text-xs font-semibold">
              {hoveredPage.sourceName} — Page #{hoveredPage.sourcePageIndex + 1}
            </span>
            <span className="text-[11px] text-slate-400">Move mouse off eye icon to close</span>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-1">
            <img
              src={hoveredPage.thumbUrl}
              alt="Zoomed page"
              style={{ transform: `rotate(${hoveredPage.rotationDeg}deg)` }}
              className="max-h-full max-w-full rounded-sm bg-white object-contain shadow-2xl"
            />
          </div>
        </div>
      )}

      <PdfViewerModal
        isOpen={viewerOpen}
        pdfBytes={previewBytes}
        isGenerating={viewerGenerating}
        onClose={() => setViewerOpen(false)}
        onDownload={() =>
          previewBytes &&
          downloadPdfBytes(
            previewBytes,
            buildDocNookFilename(pages[0]?.sourceName, 'merged', 'pdf', 'PDF')
          )
        }
        onPrint={() => previewBytes && printPdfBytesInBrowser(previewBytes)}
      />
    </div>
  );
}
