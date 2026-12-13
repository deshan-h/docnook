import {
  Copy,
  Check,
  Download,
  Eraser,
  Eye,
  FileCode2,
  Link2,
  Loader2,
  MessageCircle,
  Printer,
  QrCode,
  Type,
  Wifi,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useRef, useState } from 'react';
import FeedbackBanner from '../components/FeedbackBanner';
import PdfViewerModal from '../components/PdfViewerModal';
import RibbonButton from '../components/RibbonButton';
import {
  buildDocNookFilename,
  downloadBlob,
  downloadPdfBytes,
  printPdfBytesInBrowser,
} from '../utils/browserFileActions';
import { buildRepeatedSheetPdf, SHEET_PAPERS } from '../utils/sheetGridPdf';

const QR_COLORS = {
  black: { label: 'Classic Black', dark: '#0f172a', light: '#ffffff' },
  indigo: { label: 'Royal Indigo', dark: '#312e81', light: '#ffffff' },
  emerald: { label: 'Emerald Ink', dark: '#064e3b', light: '#ffffff' },
};

const STICKER_GRIDS = [
  { id: '2x3', label: '2×3 (6 Stickers)', cols: 2, rows: 3 },
  { id: '3x4', label: '3×4 (12 Stickers)', cols: 3, rows: 4 },
  { id: '4x5', label: '4×5 (20 Stickers)', cols: 4, rows: 5 },
];

export default function QrStudioTool() {
  const [mode, setMode] = useState('url'); // 'url' | 'whatsapp' | 'wifi' | 'text'
  const [urlValue, setUrlValue] = useState('https://desh.s.gy/desh-digital-hub');
  const [waPhone, setWaPhone] = useState('947');
  const [waText, setWaText] = useState('Hello, I would like more details.');
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [wifiSec, setWifiSec] = useState('WPA');
  const [plainText, setPlainText] = useState('');

  const [colorKey, setColorKey] = useState('black');
  const [ecLevel, setEcLevel] = useState('M');
  const [captionText, setCaptionText] = useState('Scan with Phone Camera');
  const [gridId, setGridId] = useState('3x4');
  const [showCutMarks, setShowCutMarks] = useState(true);

  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerGenerating, setViewerGenerating] = useState(false);
  const [previewBytes, setPreviewBytes] = useState(null);

  const canvasRef = useRef(null);

  const payload = useMemo(() => {
    if (mode === 'url') {
      return urlValue.trim();
    }
    if (mode === 'whatsapp') {
      const digits = waPhone.replace(/[^\d]/g, '');
      if (!digits) return '';
      const q = waText.trim() ? `?text=${encodeURIComponent(waText.trim())}` : '';
      return `https://wa.me/${digits}${q}`;
    }
    if (mode === 'wifi') {
      if (!wifiSsid.trim()) return '';
      const esc = (s) => s.replace(/([\\;,:])/g, '\\$1');
      if (wifiSec === 'nopass') {
        return `WIFI:T:nopass;S:${esc(wifiSsid.trim())};;`;
      }
      return `WIFI:T:${wifiSec};S:${esc(wifiSsid.trim())};P:${esc(wifiPass)};;`;
    }
    return plainText.trim();
  }, [mode, urlValue, waPhone, waText, wifiSsid, wifiPass, wifiSec, plainText]);

  const activeColor = QR_COLORS[colorKey] || QR_COLORS.black;
  const activeGrid = STICKER_GRIDS.find((g) => g.id === gridId) || STICKER_GRIDS[1];
  const qrFileBase =
    captionText.trim() && captionText.trim() !== 'Scan with Phone Camera'
      ? captionText.trim()
      : 'QR-Code';

  useEffect(() => {
    let active = true;
    if (!payload) {
      return () => {
        active = false;
      };
    }

    QRCode.toDataURL(payload, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: ecLevel,
      color: { dark: activeColor.dark, light: activeColor.light },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [payload, ecLevel, activeColor]);

  const buildQrPngBytes = async () => {
    if (!payload) throw new Error('Enter QR content first.');
    const canvas = canvasRef.current || document.createElement('canvas');
    await QRCode.toCanvas(canvas, payload, {
      width: 720,
      margin: 2,
      errorCorrectionLevel: ecLevel,
      color: { dark: activeColor.dark, light: activeColor.light },
    });
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  };

  const handleDownloadPng = async () => {
    if (!payload) return;
    setBusyAction('png');
    try {
      const pngBytes = await buildQrPngBytes();
      downloadBlob(
        new Blob([pngBytes], { type: 'image/png' }),
        buildDocNookFilename(qrFileBase, '', 'png', 'QR-Code')
      );
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'PNG download failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadSvg = async () => {
    if (!payload) return;
    try {
      const svgString = await QRCode.toString(payload, {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: ecLevel,
        color: { dark: activeColor.dark, light: activeColor.light },
      });
      downloadBlob(
        new Blob([svgString], { type: 'image/svg+xml' }),
        buildDocNookFilename(qrFileBase, '', 'svg', 'QR-Code')
      );
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'SVG download failed.',
      });
    }
  };

  const buildStickerSheetPdf = async () => {
    const pngBytes = await buildQrPngBytes();
    const paper = SHEET_PAPERS['a4-portrait'];
    return buildRepeatedSheetPdf({
      imagePngBytes: pngBytes,
      paperWMm: paper.wMm,
      paperHMm: paper.hMm,
      cols: activeGrid.cols,
      rows: activeGrid.rows,
      marginMm: 10,
      gapMm: 6,
      showBorder: false,
      showCutMarks,
      captionText: captionText.trim(),
      squareCells: true,
    });
  };

  const handleDownloadSheetPdf = async () => {
    setBusyAction('pdf');
    setFeedback(null);
    try {
      const bytes = await buildStickerSheetPdf();
      downloadPdfBytes(
        bytes,
        buildDocNookFilename(qrFileBase, `${activeGrid.id}-Sheet`, 'pdf', 'QR')
      );
      setFeedback({
        type: 'success',
        message: `Downloaded A4 sticker sheet (${activeGrid.cols * activeGrid.rows} QR stickers).`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Sticker PDF failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreviewSheet = async () => {
    setViewerOpen(true);
    setViewerGenerating(true);
    try {
      const bytes = await buildStickerSheetPdf();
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

  const handlePrintSheet = async () => {
    setBusyAction('print');
    try {
      const bytes = await buildStickerSheetPdf();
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

  const handleCopyPayload = async () => {
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleClear = () => {
    setUrlValue('');
    setWaPhone('947');
    setWaText('');
    setWifiSsid('');
    setWifiPass('');
    setPlainText('');
    setPreviewBytes(null);
    setFeedback(null);
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <canvas ref={canvasRef} className="hidden" />

      {/* Unified Action Ribbon Toolbar */}
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <RibbonButton
              icon={Link2}
              label="URL / Link"
              active={mode === 'url'}
              accent="text-indigo-600 dark:text-indigo-400"
              onClick={() => setMode('url')}
            />
            <RibbonButton
              icon={MessageCircle}
              label="WhatsApp"
              active={mode === 'whatsapp'}
              accent="text-emerald-600 dark:text-emerald-400"
              onClick={() => setMode('whatsapp')}
            />
            <RibbonButton
              icon={Wifi}
              label="Wi-Fi"
              active={mode === 'wifi'}
              accent="text-sky-600 dark:text-sky-400"
              onClick={() => setMode('wifi')}
            />
            <RibbonButton
              icon={Type}
              label="Text"
              active={mode === 'text'}
              accent="text-amber-600 dark:text-amber-400"
              onClick={() => setMode('text')}
            />

            <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

            <RibbonButton
              icon={Eraser}
              label="Clear"
              accent="text-rose-600 dark:text-rose-400"
              onClick={handleClear}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!payload || busyAction !== null}
              onClick={handleDownloadPng}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5 text-indigo-600" />
              PNG
            </button>
            <button
              type="button"
              disabled={!payload || busyAction !== null}
              onClick={handleDownloadSvg}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <FileCode2 className="h-3.5 w-3.5 text-violet-600" />
              SVG
            </button>
            <button
              type="button"
              disabled={!payload || busyAction !== null}
              onClick={handlePreviewSheet}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Eye className="h-3.5 w-3.5" />
              Preview A4
            </button>
            <button
              type="button"
              disabled={!payload || busyAction !== null}
              onClick={handlePrintSheet}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              disabled={!payload || busyAction !== null}
              onClick={handleDownloadSheetPdf}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {busyAction === 'pdf' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              A4 Sticker PDF
            </button>
          </div>
        </div>

        {/* Inline Inputs & Sheet Styling Row */}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
          {mode === 'url' && (
            <label className="flex min-w-64 flex-1 items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Link
              </span>
              <input
                type="url"
                value={urlValue}
                onChange={(e) => setUrlValue(e.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          )}

          {mode === 'whatsapp' && (
            <>
              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Phone
                </span>
                <input
                  type="text"
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="94771234567"
                  className="w-36 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="flex min-w-52 flex-1 items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Message
                </span>
                <input
                  type="text"
                  value={waText}
                  onChange={(e) => setWaText(e.target.value)}
                  placeholder="Optional pre-filled message"
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            </>
          )}

          {mode === 'wifi' && (
            <>
              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  SSID
                </span>
                <input
                  type="text"
                  value={wifiSsid}
                  onChange={(e) => setWifiSsid(e.target.value)}
                  placeholder="Shop Wi-Fi Name"
                  className="w-36 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Pass
                </span>
                <input
                  type="text"
                  value={wifiPass}
                  onChange={(e) => setWifiPass(e.target.value)}
                  placeholder="Wi-Fi Password"
                  className="w-32 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <select
                value={wifiSec}
                onChange={(e) => setWifiSec(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="WPA">WPA/WPA2</option>
                <option value="WEP">WEP</option>
                <option value="nopass">Open</option>
              </select>
            </>
          )}

          {mode === 'text' && (
            <label className="flex min-w-64 flex-1 items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Text
              </span>
              <input
                type="text"
                value={plainText}
                onChange={(e) => setPlainText(e.target.value)}
                placeholder="Type any text, bank account, or note..."
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          )}

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Color
            </span>
            <select
              value={colorKey}
              onChange={(e) => setColorKey(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {Object.entries(QR_COLORS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Sheet
            </span>
            <select
              value={gridId}
              onChange={(e) => setGridId(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {STICKER_GRIDS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              EC
            </span>
            <select
              value={ecLevel}
              onChange={(e) => setEcLevel(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              title="Error Correction level"
            >
              <option value="M">M (15%)</option>
              <option value="Q">Q (25%)</option>
              <option value="H">H (30%)</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Label
            </span>
            <input
              type="text"
              value={captionText}
              onChange={(e) => setCaptionText(e.target.value)}
              placeholder="Bottom label on A4 sheet"
              className="w-36 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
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
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Full-Width QR Preview Workspace */}
      <section className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        {!payload || !qrDataUrl ? (
          <div className="flex flex-col items-center gap-2 text-center text-slate-400">
            <QrCode className="h-14 w-14 text-slate-300 dark:text-slate-700" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              Enter your link, WhatsApp number, Wi-Fi details, or text above to generate QR code
            </p>
          </div>
        ) : (
          <div className="grid w-full max-w-4xl grid-cols-1 items-center gap-8 md:grid-cols-2">
            {/* Single High-Res QR Card */}
            <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-slate-50/70 p-6 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <img
                  src={qrDataUrl}
                  alt="Generated QR code"
                  className="h-56 w-56 object-contain"
                />
                {captionText.trim() && (
                  <div className="mt-2 text-center text-xs font-bold text-slate-800">
                    {captionText.trim()}
                  </div>
                )}
              </div>

              <div className="mt-4 flex w-full max-w-xs items-center gap-2">
                <div className="min-w-0 flex-1 truncate rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                  {payload}
                </div>
                <button
                  type="button"
                  onClick={handleCopyPayload}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {copiedPayload ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* A4 Sticker Sheet Live Mini Preview */}
            <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-slate-50/70 p-6 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="mb-3 flex w-full items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                <span>A4 Sticker Sheet Preview</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-500">
                  {activeGrid.label}
                </span>
              </div>

              <div className="flex aspect-[210/297] w-56 items-center justify-center rounded border border-slate-300 bg-white p-3 shadow-inner dark:border-slate-700">
                <div
                  style={{
                    gridTemplateColumns: `repeat(${activeGrid.cols}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${activeGrid.rows}, minmax(0, 1fr))`,
                  }}
                  className="grid h-full w-full gap-1.5"
                >
                  {Array.from({ length: activeGrid.cols * activeGrid.rows }).map((_, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col items-center justify-center overflow-hidden border border-dashed border-slate-200 p-0.5"
                    >
                      <img src={qrDataUrl} alt="" className="max-h-full max-w-full object-contain" />
                    </div>
                  ))}
                </div>
              </div>

              <p className="mt-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
                Click <strong>A4 Sticker PDF</strong> to download calibrated sticker sheets with corner cut marks.
              </p>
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
            buildDocNookFilename(qrFileBase, `${activeGrid.id}-Sheet`, 'pdf', 'QR')
          )
        }
        onPrint={() => previewBytes && printPdfBytesInBrowser(previewBytes)}
      />
    </div>
  );
}
