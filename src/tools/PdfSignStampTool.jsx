import {
  Check,
  Download,
  Eraser,
  Eye,
  FileSignature,
  FileUp,
  ImagePlus,
  Loader2,
  PenTool,
  Printer,
  Trash2,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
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
import { renderPdfToPageImages } from '../utils/pdfPageHelper';

const MM_TO_PT = 72 / 25.4;
let nextAssetId = 1;
let nextPlacedId = 1;

async function processSignatureImage(file, removeWhiteBg) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load signature/stamp image'));
      el.src = url;
    });

    const maxDim = 900;
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const w = Math.max(10, Math.round(natW * scale));
    const h = Math.max(10, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);

    if (removeWhiteBg) {
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
        // Transparentize bright near-white paper pixels while preserving dark ink and colored rubber stamps
        if (lum > 205 && maxDiff < 28) {
          data[i + 3] = 0;
        } else if (lum > 175 && maxDiff < 24) {
          data[i + 3] = Math.round(((205 - lum) / 30) * data[i + 3]);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    const pngBlob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG conversion failed'))), 'image/png');
    });

    return {
      dataUrl: canvas.toDataURL('image/png'),
      pngBytes: new Uint8Array(await pngBlob.arrayBuffer()),
      width: w,
      height: h,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function PdfSignStampTool() {
  const [docType, setDocType] = useState(null); // 'pdf' | 'image'
  const [docName, setDocName] = useState('');
  const [pages, setPages] = useState([]); // { pageNumber, dataUrl, widthPt, heightPt }
  const [loadingDoc, setLoadingDoc] = useState(false);

  const [assets, setAssets] = useState([]); // { id, name, dataUrl, pngBytes, aspect }
  const [activeAssetId, setActiveAssetId] = useState(null);
  const [placedStamps, setPlacedStamps] = useState([]); // { id, assetId, pageNumber, xRatio, yRatio, widthMm }
  const [stampWidthMm, setStampWidthMm] = useState(38);
  const [removeWhiteBg, setRemoveWhiteBg] = useState(true);

  const [drawModalOpen, setDrawModalOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerGenerating, setViewerGenerating] = useState(false);
  const [previewBytes, setPreviewBytes] = useState(null);

  const rawPdfBytesRef = useRef(null);
  const rawImageInfoRef = useRef(null); // { pngBytes, widthPt, heightPt }
  const docInputRef = useRef(null);
  const stampInputRef = useRef(null);

  const activeAsset = assets.find((a) => a.id === activeAssetId) || assets[0] || null;

  const handleLoadDocument = async (file) => {
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImg = file.type.startsWith('image/');
    if (!isPdf && !isImg) {
      setFeedback({ type: 'error', message: 'Please upload a PDF or JPG/PNG/WebP document image.' });
      return;
    }

    setLoadingDoc(true);
    setFeedback(null);
    setPlacedStamps([]);
    setPreviewBytes(null);

    try {
      const baseName = file.name.replace(/\.[^.]+$/, '');
      setDocName(baseName);

      if (isPdf) {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        rawPdfBytesRef.current = bytes;
        rawImageInfoRef.current = null;
        setDocType('pdf');

        const rendered = await renderPdfToPageImages(bytes, {
          targetWidth: 820,
          quality: 0.9,
        });
        setPages(rendered.pages);
      } else {
        rawPdfBytesRef.current = null;
        const url = URL.createObjectURL(file);
        try {
          const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Failed to load image'));
            el.src = url;
          });
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
          const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

          // Fit image onto standard A4 width (595.28 pt) keeping aspect ratio
          const widthPt = 595.28;
          const heightPt = (h / Math.max(1, w)) * widthPt;
          rawImageInfoRef.current = { pngBytes, widthPt, heightPt };
          setDocType('image');
          setPages([
            {
              pageNumber: 1,
              dataUrl: canvas.toDataURL('image/jpeg', 0.9),
              widthPt,
              heightPt,
            },
          ]);
        } finally {
          URL.revokeObjectURL(url);
        }
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to load document.',
      });
    } finally {
      setLoadingDoc(false);
    }
  };

  const handleUploadStampAsset = async (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const processed = await processSignatureImage(file, removeWhiteBg);
      const id = `asset-${nextAssetId++}`;
      const newAsset = {
        id,
        name: file.name,
        dataUrl: processed.dataUrl,
        pngBytes: processed.pngBytes,
        aspect: processed.width / Math.max(1, processed.height),
      };
      setAssets((prev) => [...prev, newAsset]);
      setActiveAssetId(id);
      setFeedback({
        type: 'success',
        message: 'Signature/Stamp added! Click anywhere on the document page to place it.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to process stamp image.',
      });
    }
  };

  const handleAddDrawnSignature = (pngBytes, dataUrl, width, height) => {
    const id = `asset-${nextAssetId++}`;
    const newAsset = {
      id,
      name: `Signature #${nextAssetId - 1}`,
      dataUrl,
      pngBytes,
      aspect: width / Math.max(1, height),
    };
    setAssets((prev) => [...prev, newAsset]);
    setActiveAssetId(id);
    setDrawModalOpen(false);
    setFeedback({
      type: 'success',
      message: 'Signature ready! Click anywhere on a page below to stamp it.',
    });
  };

  const handlePageClick = (event, pageNumber) => {
    if (!activeAsset) {
      setFeedback({
        type: 'error',
        message: 'Create or upload a Signature / Stamp first, then click on the page to place it.',
      });
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const xRatio = Math.max(0.05, Math.min(0.95, (event.clientX - rect.left) / rect.width));
    const yRatio = Math.max(0.05, Math.min(0.95, (event.clientY - rect.top) / rect.height));

    setPlacedStamps((prev) => [
      ...prev,
      {
        id: `placed-${nextPlacedId++}`,
        assetId: activeAsset.id,
        pageNumber,
        xRatio,
        yRatio,
        widthMm: stampWidthMm,
      },
    ]);
  };

  const buildSignedPdf = async () => {
    if (!docType || pages.length === 0) {
      throw new Error('Upload a PDF or document image first.');
    }

    let pdfDoc;
    if (docType === 'pdf' && rawPdfBytesRef.current) {
      pdfDoc = await PDFDocument.load(rawPdfBytesRef.current, { ignoreEncryption: true });
    } else if (docType === 'image' && rawImageInfoRef.current) {
      pdfDoc = await PDFDocument.create();
      const { pngBytes, widthPt, heightPt } = rawImageInfoRef.current;
      const page = pdfDoc.addPage([widthPt, heightPt]);
      const bgImg = await pdfDoc.embedPng(pngBytes);
      page.drawImage(bgImg, { x: 0, y: 0, width: widthPt, height: heightPt });
    } else {
      throw new Error('Document data unavailable.');
    }

    const embedCache = new Map();
    const docPages = pdfDoc.getPages();

    for (const stamp of placedStamps) {
      const targetPage = docPages[stamp.pageNumber - 1];
      const asset = assets.find((a) => a.id === stamp.assetId);
      if (!targetPage || !asset) continue;

      let embedded = embedCache.get(asset.id);
      if (!embedded) {
        embedded = await pdfDoc.embedPng(asset.pngBytes);
        embedCache.set(asset.id, embedded);
      }

      const { width: pageW, height: pageH } = targetPage.getSize();
      const drawW = stamp.widthMm * MM_TO_PT;
      const drawH = drawW / Math.max(0.1, asset.aspect);

      const x = stamp.xRatio * pageW - drawW / 2;
      const y = (1 - stamp.yRatio) * pageH - drawH / 2;

      targetPage.drawImage(embedded, {
        x,
        y,
        width: drawW,
        height: drawH,
      });
    }

    return pdfDoc.save();
  };

  const handleDownload = async () => {
    setBusyAction('download');
    setFeedback(null);
    try {
      const bytes = await buildSignedPdf();
      const outName = buildDocNookFilename(docName, 'signed', 'pdf', 'Document');
      downloadPdfBytes(bytes, outName);
      setFeedback({ type: 'success', message: `Downloaded ${outName}.` });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to save signed PDF.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreview = async () => {
    setViewerOpen(true);
    setViewerGenerating(true);
    try {
      const bytes = await buildSignedPdf();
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
      const bytes = await buildSignedPdf();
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

  const handleClearDoc = () => {
    rawPdfBytesRef.current = null;
    rawImageInfoRef.current = null;
    setDocType(null);
    setDocName('');
    setPages([]);
    setPlacedStamps([]);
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
              ref={docInputRef}
              type="file"
              accept="application/pdf,.pdf,image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) handleLoadDocument(f);
              }}
            />
            <input
              ref={stampInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) handleUploadStampAsset(f);
              }}
            />

            <RibbonButton
              icon={FileUp}
              label={pages.length > 0 ? 'Change Doc' : 'Open PDF/Img'}
              accent="text-indigo-600 dark:text-indigo-400"
              onClick={() => docInputRef.current?.click()}
            />

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            <RibbonButton
              icon={PenTool}
              label="Draw Sign"
              accent="text-blue-600 dark:text-blue-400"
              onClick={() => setDrawModalOpen(true)}
              title="Draw signature with mouse or touch"
            />
            <RibbonButton
              icon={ImagePlus}
              label="Upload Stamp"
              accent="text-rose-600 dark:text-rose-400"
              onClick={() => stampInputRef.current?.click()}
              title="Upload photo of handwritten signature or rubber seal"
            />
            <RibbonButton
              icon={Wand2}
              label="Clean BG"
              active={removeWhiteBg}
              onClick={() => setRemoveWhiteBg((v) => !v)}
              title="Automatically make white paper background transparent on stamp upload"
            />

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            <RibbonButton
              icon={Undo2}
              label="Undo"
              disabled={placedStamps.length === 0}
              onClick={() => setPlacedStamps((prev) => prev.slice(0, -1))}
            />
            <RibbonButton
              icon={Eraser}
              label="Clear Doc"
              accent="text-amber-600 dark:text-amber-400"
              disabled={pages.length === 0}
              onClick={handleClearDoc}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {placedStamps.length} Placed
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
              onClick={handlePrint}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              disabled={pages.length === 0 || busyAction !== null}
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

        {/* Inline Stamp Size + Saved Signatures Tray */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Stamp Width
              </span>
              <input
                type="range"
                min={18}
                max={95}
                value={stampWidthMm}
                onChange={(e) => setStampWidthMm(Number(e.target.value))}
                className="w-24 accent-indigo-600"
              />
              <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                {stampWidthMm} mm
              </span>
            </label>

            {assets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Active:
                </span>
                {assets.map((asset) => {
                  const selected = activeAsset?.id === asset.id;
                  return (
                    <div
                      key={asset.id}
                      onClick={() => setActiveAssetId(asset.id)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 transition ${
                        selected
                          ? 'border-indigo-600 bg-indigo-50 ring-1 ring-indigo-500 dark:bg-indigo-950/60'
                          : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950'
                      }`}
                    >
                      <img
                        src={asset.dataUrl}
                        alt={asset.name}
                        className="h-5 max-w-14 object-contain"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAssets((prev) => prev.filter((a) => a.id !== asset.id));
                          setPlacedStamps((prev) => prev.filter((s) => s.assetId !== asset.id));
                        }}
                        className="text-slate-400 hover:text-rose-600"
                        title="Delete signature"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {activeAsset
              ? 'Click anywhere on a page below to stamp'
              : 'Draw or upload a signature/stamp first'}
          </span>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Full-Width Interactive Document Pages */}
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
          if (f) handleLoadDocument(f);
        }}
        className={`flex min-h-0 flex-1 flex-col overflow-y-auto rounded-lg border bg-slate-100/70 p-4 transition dark:bg-slate-950/60 ${
          dragActive
            ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {loadingDoc ? (
          <div className="flex h-full min-h-80 flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            <span className="text-xs font-semibold">Rendering document...</span>
          </div>
        ) : pages.length === 0 ? (
          <ToolEmptyState
            icon={FileSignature}
            tone="blue"
            title="Sign PDF Forms & Stamp Documents"
            description="Upload a PDF or form photo, draw your signature or upload a rubber seal (white paper background auto-removed), and click anywhere to place it."
            actionLabel="Open PDF / Image"
            onAction={() => docInputRef.current?.click()}
            className="bg-white dark:bg-slate-900/60"
            secondaryAction={
              <button
                type="button"
                onClick={() => setDrawModalOpen(true)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <PenTool className="h-4 w-4" />
                Draw Signature First
              </button>
            }
          />
        ) : (
          <div className="mx-auto w-full max-w-3xl space-y-5">
            {pages.map((page) => {
              const pageStamps = placedStamps.filter((s) => s.pageNumber === page.pageNumber);
              return (
                <div key={page.pageNumber} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>
                      Page {page.pageNumber} {docName ? `· ${docName}` : ''}
                    </span>
                    {pageStamps.length > 0 && (
                      <span>
                        {pageStamps.length} stamp{pageStamps.length === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>

                  <div
                    onClick={(e) => handlePageClick(e, page.pageNumber)}
                    className={`relative overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm dark:border-slate-700 ${
                      activeAsset ? 'cursor-crosshair' : 'cursor-default'
                    }`}
                  >
                    <img
                      src={page.dataUrl}
                      alt={`Page ${page.pageNumber}`}
                      className="block w-full select-none"
                      draggable={false}
                    />

                    {pageStamps.map((stamp) => {
                      const asset = assets.find((a) => a.id === stamp.assetId);
                      if (!asset) return null;
                      const pageWidthMm = page.widthPt / MM_TO_PT;
                      const widthPct = (stamp.widthMm / Math.max(40, pageWidthMm)) * 100;
                      return (
                        <div
                          key={stamp.id}
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            left: `${stamp.xRatio * 100}%`,
                            top: `${stamp.yRatio * 100}%`,
                            width: `${widthPct}%`,
                            transform: 'translate(-50%, -50%)',
                          }}
                          className="group absolute border border-dashed border-indigo-500/80 bg-indigo-500/5 p-0.5 hover:border-indigo-600"
                        >
                          <img
                            src={asset.dataUrl}
                            alt={asset.name}
                            className="block w-full select-none object-contain"
                            draggable={false}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setPlacedStamps((prev) => prev.filter((s) => s.id !== stamp.id))
                            }
                            className="absolute -right-2 -top-2 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-rose-600 text-white shadow-xs opacity-90 hover:bg-rose-700"
                            title="Remove placed stamp"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Draw Signature Pad Modal */}
      {drawModalOpen && (
        <SignatureDrawModal
          onClose={() => setDrawModalOpen(false)}
          onSave={handleAddDrawnSignature}
        />
      )}

      <PdfViewerModal
        isOpen={viewerOpen}
        pdfBytes={previewBytes}
        isGenerating={viewerGenerating}
        onClose={() => setViewerOpen(false)}
        onDownload={() =>
          previewBytes &&
          downloadPdfBytes(previewBytes, buildDocNookFilename(docName, 'signed', 'pdf', 'Document'))
        }
        onPrint={() => previewBytes && printPdfBytesInBrowser(previewBytes)}
      />
    </div>
  );
}

function SignatureDrawModal({ onClose, onSave }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(false);
  const [inkColor, setInkColor] = useState('#1d4ed8');
  const [lineWidth, setLineWidth] = useState(3);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = 640;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  const getPoint = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleStart = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pt = getPoint(e);
    drawingRef.current = true;
    hasStrokeRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = lineWidth;
  };

  const handleMove = (e) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleEnd = () => {
    drawingRef.current = false;
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasStrokeRef.current = false;
  };

  const handleApply = async () => {
    if (!hasStrokeRef.current) return;
    const src = canvasRef.current;
    const ctx = src.getContext('2d');
    const { width, height } = src;
    const data = ctx.getImageData(0, 0, width, height).data;

    // Trim transparent padding neatly around strokes
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (data[(y * width + x) * 4 + 3] > 10) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX <= minX || maxY <= minY) return;
    const pad = 12;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(width - sx, maxX - minX + pad * 2);
    const sh = Math.min(height - sy, maxY - minY + pad * 2);

    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    out.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);

    const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    onSave(bytes, out.toDataURL('image/png'), sw, sh);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-lg border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <PenTool className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Draw Signature
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-500">Ink:</span>
            {[
              { color: '#1d4ed8', label: 'Blue' },
              { color: '#0f172a', label: 'Black' },
              { color: '#be123c', label: 'Red' },
            ].map((c) => (
              <button
                key={c.color}
                type="button"
                onClick={() => setInkColor(c.color)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 font-semibold ${
                  inkColor === c.color
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: c.color }}
                />
                {c.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1.5 font-semibold text-slate-500">
            <span>Pen</span>
            <select
              value={lineWidth}
              onChange={(e) => setLineWidth(Number(e.target.value))}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value={2}>Fine</option>
              <option value={3}>Medium</option>
              <option value={5}>Bold</option>
            </select>
          </label>
        </div>

        <div className="overflow-hidden rounded-md border-2 border-dashed border-slate-300 bg-white">
          <canvas
            ref={canvasRef}
            onMouseDown={handleStart}
            onMouseMove={handleMove}
            onMouseUp={handleEnd}
            onMouseLeave={handleEnd}
            onTouchStart={handleStart}
            onTouchMove={handleMove}
            onTouchEnd={handleEnd}
            className="block h-48 w-full touch-none cursor-crosshair"
          />
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleClearCanvas}
            className="cursor-pointer rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Clear Pad
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
            >
              <Check className="h-3.5 w-3.5" />
              Use Signature
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
