import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  CreditCard,
  Download,
  Eraser,
  Eye,
  FilePlus2,
  FolderOpen,
  ImagePlus,
  Loader2,
  Printer,
  RefreshCw,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  Wifi,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PdfViewerModal from '../components/PdfViewerModal';
import {
  generateDuplexPdf,
  generateOrderedPdf,
  uint8ArrayToBase64,
} from '../utils/pdfBuilder';

const BRIDGE_BASE_URL = 'http://localhost:9100';
const BRIDGE_POLL_INTERVAL_MS = 5000;

let nextItemId = 1;
function createImageCard(file) {
  return {
    id: `page-item-${nextItemId++}`,
    file,
    name: file.name,
    previewUrl: URL.createObjectURL(file),
    rotationDeg: 0,
  };
}

function downloadBytes(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function printBytesInBrowser(bytes) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = '0';
  iframe.src = url;

  const cleanup = () => {
    setTimeout(() => {
      iframe.remove();
      URL.revokeObjectURL(url);
    }, 1000);
  };

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (win) {
        win.addEventListener('afterprint', cleanup, { once: true });
        win.focus();
        win.print();
      }
    } catch {
      cleanup();
    }
  };

  setTimeout(cleanup, 120000);
  document.body.appendChild(iframe);
}

function itemsToDuplexSheets(items) {
  const sheets = [];
  for (let i = 0; i < items.length; i += 2) {
    sheets.push({
      id: `sheet-${i}`,
      front: items[i] || null,
      back: items[i + 1] || null,
    });
  }
  return sheets;
}

export default function DuplexTool() {
  const [items, setItems] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [thumbScale, setThumbScale] = useState(2); // 1 = compact, 2 = medium, 3 = large
  const [bridgeOnline, setBridgeOnline] = useState(false);
  const [printers, setPrinters] = useState([]);
  const [selectedPrinter, setSelectedPrinter] = useState('');

  // Settings
  const [workflowMode, setWorkflowMode] = useState('ordered'); // 'ordered' | 'duplex-split'
  const [layoutMode, setLayoutMode] = useState('1-up');
  const [nicPreset, setNicPreset] = useState(false);
  const [pageOrientation, setPageOrientation] = useState('auto');
  const [marginMm, setMarginMm] = useState(10);

  // Duplex-split specific settings
  const [flipDirection, setFlipDirection] = useState('long');
  const [reverseBackOrder, setReverseBackOrder] = useState(true);
  const [backOffsetXMm, setBackOffsetXMm] = useState(0);
  const [backOffsetYMm, setBackOffsetYMm] = useState(0);

  // Drag & Drop state
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const [fileDragActive, setFileDragActive] = useState(false);

  // UI & Viewer state
  const [reorderMenuOpen, setReorderMenuOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerSide, setViewerSide] = useState('front');
  const [viewerGenerating, setViewerGenerating] = useState(false);
  const [pdfBytesBySide, setPdfBytesBySide] = useState({ front: null, back: null });

  const fileInputRef = useRef(null);
  const objectUrlsRef = useRef(new Set());

  const registerUrl = useCallback((url) => {
    if (url) objectUrlsRef.current.add(url);
  }, []);

  const revokeUrl = useCallback((url) => {
    if (url && objectUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      objectUrlsRef.current.delete(url);
    }
  }, []);

  useEffect(() => {
    const trackedUrls = objectUrlsRef.current;
    return () => {
      for (const url of trackedUrls) {
        URL.revokeObjectURL(url);
      }
      trackedUrls.clear();
    };
  }, []);

  const fetchPrinters = useCallback(async () => {
    try {
      const res = await fetch(`${BRIDGE_BASE_URL}/printers`);
      if (!res.ok) return;
      const data = await res.json();
      const list = Array.isArray(data?.printers) ? data.printers : [];
      setPrinters(list);
      setSelectedPrinter((current) => {
        if (current && list.some((p) => (p.name || p.deviceId) === current)) {
          return current;
        }
        return data?.defaultPrinter || list[0]?.name || list[0]?.deviceId || '';
      });
    } catch {
      // ignore when bridge offline
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function checkBridgeStatus() {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      try {
        const res = await fetch(`${BRIDGE_BASE_URL}/status`, {
          method: 'GET',
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('offline');
        const data = await res.json();
        if (active) {
          const online = data?.status === 'online';
          setBridgeOnline(online);
          if (online) fetchPrinters();
        }
      } catch {
        if (active) setBridgeOnline(false);
      } finally {
        clearTimeout(timeout);
      }
    }

    checkBridgeStatus();
    const interval = setInterval(checkBridgeStatus, BRIDGE_POLL_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [fetchPrinters]);

  const addFiles = useCallback(
    (fileList) => {
      const imageFiles = Array.from(fileList || []).filter((file) =>
        file.type.startsWith('image/')
      );
      if (imageFiles.length === 0) return;

      const sorted = [...imageFiles].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      );

      const created = sorted.map((file) => {
        const card = createImageCard(file);
        registerUrl(card.previewUrl);
        return card;
      });

      setItems((prev) => [...prev, ...created]);
      setSelectedIds([created[0].id]);
      setFeedback({
        type: 'success',
        message: `Added ${created.length} image${created.length === 1 ? '' : 's'}. Drag cards to arrange the print order.`,
      });
    },
    [registerUrl]
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const primarySelectedIndex = useMemo(() => {
    if (selectedIds.length === 0) return -1;
    return items.findIndex((item) => item.id === selectedIds[0]);
  }, [items, selectedIds]);

  const handleCardClick = (itemId, event) => {
    if (event.ctrlKey || event.metaKey) {
      setSelectedIds((prev) =>
        prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
      );
      return;
    }
    if (event.shiftKey && selectedIds.length > 0) {
      const anchorIdx = items.findIndex((i) => i.id === selectedIds[0]);
      const targetIdx = items.findIndex((i) => i.id === itemId);
      if (anchorIdx !== -1 && targetIdx !== -1) {
        const start = Math.min(anchorIdx, targetIdx);
        const end = Math.max(anchorIdx, targetIdx);
        setSelectedIds(items.slice(start, end + 1).map((i) => i.id));
        return;
      }
    }
    setSelectedIds([itemId]);
  };

  const handleRotateSelected = (targetId = null) => {
    const idsToRotate =
      targetId !== null
        ? new Set([targetId])
        : selectedIds.length > 0
          ? selectedSet
          : items.length > 0
            ? new Set([items[0].id])
            : new Set();

    if (idsToRotate.size === 0) return;

    setItems((prev) =>
      prev.map((item) =>
        idsToRotate.has(item.id)
          ? { ...item, rotationDeg: (item.rotationDeg + 90) % 360 }
          : item
      )
    );
  };

  const handleMoveSelected = (direction) => {
    if (primarySelectedIndex === -1) return;
    const targetIdx = primarySelectedIndex + direction;
    if (targetIdx < 0 || targetIdx >= items.length) return;

    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(primarySelectedIndex, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const handleDeleteSelected = (targetId = null) => {
    const idsToDelete =
      targetId !== null ? new Set([targetId]) : selectedSet;
    if (idsToDelete.size === 0) return;

    setItems((prev) => {
      for (const item of prev) {
        if (idsToDelete.has(item.id)) revokeUrl(item.previewUrl);
      }
      return prev.filter((item) => !idsToDelete.has(item.id));
    });
    setSelectedIds((prev) => prev.filter((id) => !idsToDelete.has(id)));
  };

  const handleClearAll = () => {
    setItems((prev) => {
      for (const item of prev) revokeUrl(item.previewUrl);
      return [];
    });
    setSelectedIds([]);
    setPdfBytesBySide({ front: null, back: null });
    setFeedback(null);
  };

  const handleReorderPreset = (mode) => {
    setReorderMenuOpen(false);
    setItems((prev) => {
      if (prev.length < 2) return prev;
      if (mode === 'reverse') {
        return [...prev].reverse();
      }
      if (mode === 'sort-name') {
        return [...prev].sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
        );
      }
      if (mode === 'interleave') {
        // Takes first half as fronts, second half as backs and interleaves [F1, B1, F2, B2...]
        const mid = Math.ceil(prev.length / 2);
        const fronts = prev.slice(0, mid);
        const backs = prev.slice(mid);
        const out = [];
        for (let i = 0; i < fronts.length; i += 1) {
          out.push(fronts[i]);
          if (backs[i]) out.push(backs[i]);
        }
        return out;
      }
      return prev;
    });
  };

  // Drag & Drop reordering inside grid
  const handleCardDragStart = (event, itemId) => {
    setDraggedId(itemId);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', itemId);
  };

  const handleCardDragOver = (event, targetId) => {
    if (!draggedId || draggedId === targetId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dragOverId !== targetId) {
      setDragOverId(targetId);
    }
  };

  const handleCardDrop = (event, targetId) => {
    event.preventDefault();
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }

    setItems((prev) => {
      const fromIdx = prev.findIndex((i) => i.id === draggedId);
      const toIdx = prev.findIndex((i) => i.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });

    setDraggedId(null);
    setDragOverId(null);
  };

  const handleStageDragOver = (event) => {
    if (event.dataTransfer?.types?.includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      if (!fileDragActive) setFileDragActive(true);
    }
  };

  const handleStageDrop = (event) => {
    if (event.dataTransfer?.files?.length > 0) {
      event.preventDefault();
      setFileDragActive(false);
      addFiles(event.dataTransfer.files);
    }
  };

  // PDF building helpers
  const buildOrderedPdfBytes = useCallback(async () => {
    return generateOrderedPdf({
      items,
      layoutMode,
      nicPreset: layoutMode === '4-up' && nicPreset,
      marginMm,
      pageOrientation,
    });
  }, [items, layoutMode, nicPreset, marginMm, pageOrientation]);

  const buildDuplexSideBytes = useCallback(
    async (side) => {
      const sheets = itemsToDuplexSheets(items);
      return generateDuplexPdf({
        sheets,
        side,
        layoutMode,
        nicPreset: layoutMode === '4-up' && nicPreset,
        flipDirection,
        reverseBackOrder,
        marginMm,
        backOffsetXMm,
        backOffsetYMm,
      });
    },
    [
      items,
      layoutMode,
      nicPreset,
      flipDirection,
      reverseBackOrder,
      marginMm,
      backOffsetXMm,
      backOffsetYMm,
    ]
  );

  const openPdfInElectron = async (pdfBytes, fileName, side = 'DOCUMENT') => {
    const pdfBase64 = uint8ArrayToBase64(pdfBytes);
    const res = await fetch(`${BRIDGE_BASE_URL}/open-in-app`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdfBase64, side, fileName }),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok || !result.success) {
      throw new Error(result.error || 'Could not open PDF in ShopToolsHub Print Studio.');
    }
    return result;
  };

  const handlePrimaryPrint = async () => {
    if (items.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Drop or import images first to print.',
      });
      return;
    }

    setBusyAction('print-ordered');
    setFeedback(null);

    try {
      const pdfBytes = await buildOrderedPdfBytes();

      if (bridgeOnline) {
        await openPdfInElectron(
          pdfBytes,
          `ShopToolsHub-Ordered-${items.length}pages.pdf`,
          'ORDERED'
        );
        setFeedback({
          type: 'success',
          message: `Opened ${items.length} arranged image${items.length === 1 ? '' : 's'} in ShopToolsHub Print Studio in exact order.`,
        });
      } else {
        setPdfBytesBySide({ front: pdfBytes, back: pdfBytes });
        setViewerSide('front');
        setViewerOpen(true);
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to prepare PDF.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveOrderedPdf = async () => {
    if (items.length === 0) return;
    setBusyAction('save-pdf');
    setFeedback(null);

    try {
      const pdfBytes = await buildOrderedPdfBytes();
      downloadBytes(pdfBytes, 'ShopToolsHub-Document.pdf');
      setFeedback({
        type: 'success',
        message: `Saved ShopToolsHub-Document.pdf (${items.length} image${items.length === 1 ? '' : 's'}).`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to save PDF.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenPreviewModal = async (side = 'front') => {
    if (items.length === 0) return;
    setViewerSide(side);
    setViewerOpen(true);
    setViewerGenerating(true);

    try {
      if (workflowMode === 'duplex-split') {
        const [fBytes, bBytes] = await Promise.all([
          buildDuplexSideBytes('front'),
          buildDuplexSideBytes('back'),
        ]);
        setPdfBytesBySide({ front: fBytes, back: bBytes });
      } else {
        const bytes = await buildOrderedPdfBytes();
        setPdfBytesBySide({ front: bytes, back: bytes });
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to build preview.',
      });
      setViewerOpen(false);
    } finally {
      setViewerGenerating(false);
    }
  };

  const handleDuplexSideAction = async (side, action) => {
    if (items.length === 0) return;
    setBusyAction(`${action}-${side}`);
    setFeedback(null);

    try {
      const bytes = await buildDuplexSideBytes(side);
      const sideLabel = side === 'front' ? 'FRONT' : 'BACK';

      if (action === 'open-in-app') {
        await openPdfInElectron(
          bytes,
          `ShopToolsHub-Duplex-${sideLabel}.pdf`,
          sideLabel
        );
        setFeedback({
          type: 'success',
          message: `Opened ${sideLabel} PDF in ShopToolsHub Print Studio.`,
        });
      } else if (action === 'download') {
        downloadBytes(bytes, `ShopToolsHub-Duplex-${sideLabel}.pdf`);
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Operation failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleViewerDirectPrint = async (side, options) => {
    const targetPdfBase64 =
      options?.pdfBase64Override ||
      (pdfBytesBySide[side] ? uint8ArrayToBase64(pdfBytesBySide[side]) : null);

    if (!targetPdfBase64) return null;

    setBusyAction(`direct-print-${side}`);
    try {
      const res = await fetch(`${BRIDGE_BASE_URL}/print-direct`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...options,
          pdfBase64: targetPdfBase64,
          side: side === 'front' ? 'FRONT' : 'BACK',
          printer: options.printer ?? (selectedPrinter || undefined),
          skipTransform: Boolean(options?.pdfBase64Override),
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) {
        throw new Error(result.error || 'Direct print failed.');
      }
      setFeedback({
        type: 'success',
        message: `Printed directly to "${result.printer}".`,
      });
      return result;
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Direct print failed.',
      });
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleViewerBrowserPrint = (side) => {
    const bytes = pdfBytesBySide[side];
    if (!bytes) return;
    printBytesInBrowser(bytes);
  };

  const handleViewerDownload = (side) => {
    const bytes = pdfBytesBySide[side];
    if (!bytes) return;
    downloadBytes(
      bytes,
      workflowMode === 'duplex-split'
        ? `ShopToolsHub-Duplex-${side.toUpperCase()}.pdf`
        : 'ShopToolsHub-Document.pdf'
    );
  };

  const gridColsClass =
    thumbScale === 1
      ? 'grid-cols-2 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7'
      : thumbScale === 3
        ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4'
        : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5';

  const cardHeightClass =
    thumbScale === 1 ? 'h-36' : thumbScale === 3 ? 'h-64' : 'h-48';

  return (
    <div className="flex h-full flex-col gap-4">
      {/* Top NAPS2-Style Action Ribbon Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <RibbonButton
            icon={FolderOpen}
            label="Import"
            onClick={() => fileInputRef.current?.click()}
            accent="text-amber-600 dark:text-amber-400"
          />

          <RibbonButton
            icon={Download}
            label="Save PDF"
            disabled={items.length === 0 || busyAction !== null}
            onClick={handleSaveOrderedPdf}
            accent="text-rose-600 dark:text-rose-400"
          />

          <RibbonButton
            icon={busyAction === 'print-ordered' ? Loader2 : Printer}
            label={bridgeOnline ? 'Print' : 'Print'}
            disabled={items.length === 0 || busyAction !== null}
            onClick={handlePrimaryPrint}
            primary
            spinning={busyAction === 'print-ordered'}
          />

          <RibbonButton
            icon={Eye}
            label="Preview"
            disabled={items.length === 0 || busyAction !== null}
            onClick={() => handleOpenPreviewModal('front')}
            accent="text-indigo-600 dark:text-indigo-400"
          />

          <div className="mx-1 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={RotateCw}
            label="Rotate"
            disabled={items.length === 0}
            onClick={() => handleRotateSelected(null)}
            accent="text-emerald-600 dark:text-emerald-400"
          />

          <RibbonButton
            icon={ArrowUp}
            label="Move Up"
            disabled={primarySelectedIndex <= 0}
            onClick={() => handleMoveSelected(-1)}
            accent="text-sky-600 dark:text-sky-400"
          />

          <RibbonButton
            icon={ArrowDown}
            label="Move Down"
            disabled={
              primarySelectedIndex === -1 || primarySelectedIndex >= items.length - 1
            }
            onClick={() => handleMoveSelected(1)}
            accent="text-sky-600 dark:text-sky-400"
          />

          <div className="relative">
            <RibbonButton
              icon={ArrowUpDown}
              label="Reorder"
              disabled={items.length < 2}
              onClick={() => setReorderMenuOpen((v) => !v)}
              accent="text-emerald-600 dark:text-emerald-400"
            />
            {reorderMenuOpen && (
              <div className="absolute left-0 top-full z-30 mt-1 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => handleReorderPreset('reverse')}
                  className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Reverse Order
                </button>
                <button
                  type="button"
                  onClick={() => handleReorderPreset('interleave')}
                  className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Interleave Halves (1,4,2,5…)
                </button>
                <button
                  type="button"
                  onClick={() => handleReorderPreset('sort-name')}
                  className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Sort by File Name
                </button>
              </div>
            )}
          </div>

          <div className="mx-1 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={Trash2}
            label="Delete"
            disabled={selectedIds.length === 0}
            onClick={() => handleDeleteSelected(null)}
            accent="text-rose-600 dark:text-rose-400"
          />

          <RibbonButton
            icon={Eraser}
            label="Clear"
            disabled={items.length === 0}
            onClick={handleClearAll}
            accent="text-amber-600 dark:text-amber-400"
          />
        </div>

        <div className="flex items-center gap-2">
          {bridgeOnline ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-900">
              <Wifi className="h-3.5 w-3.5" />
              Desktop App Connected
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-900">
              <WifiOff className="h-3.5 w-3.5" />
              Browser Mode
            </span>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="cursor-pointer rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main NAPS2 Split Workspace: Left Settings + Center Drag-and-Drop Grid */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Settings Panel */}
        <aside className="space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-3">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
            <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Page &amp; Print Setup
            </h2>
          </div>

          {/* Workflow Mode */}
          <div>
            <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Output Mode
            </label>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => setWorkflowMode('ordered')}
                className={`w-full cursor-pointer rounded-xl border px-3 py-2 text-left transition ${
                  workflowMode === 'ordered'
                    ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-600 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-100'
                    : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950/50 dark:text-slate-300'
                }`}
              >
                <div className="text-xs font-bold">Ordered PDF (Default)</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Opens in Desktop App in your exact arranged order.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setWorkflowMode('duplex-split')}
                className={`w-full cursor-pointer rounded-xl border px-3 py-2 text-left transition ${
                  workflowMode === 'duplex-split'
                    ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-600 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-100'
                    : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950/50 dark:text-slate-300'
                }`}
              >
                <div className="text-xs font-bold">2-Step Duplex Split</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pairs cards (1+2, 3+4…) into separate Front &amp; Back PDFs.
                </div>
              </button>
            </div>
          </div>

          {/* Layout Mode */}
          <div>
            <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Sheet Layout (A4)
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: '1-up', title: '1-up' },
                { id: '2-up', title: '2-up' },
                { id: '4-up', title: '4-up' },
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setLayoutMode(mode.id)}
                  className={`cursor-pointer rounded-lg border py-2 text-xs font-bold transition ${
                    layoutMode === mode.id
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900 ring-1 ring-indigo-600 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {mode.title}
                </button>
              ))}
            </div>

            {layoutMode === '4-up' && (
              <label className="mt-2.5 flex cursor-pointer items-start gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 p-2.5 dark:border-indigo-900 dark:bg-indigo-950/40">
                <input
                  type="checkbox"
                  checked={nicPreset}
                  onChange={(e) => setNicPreset(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600"
                />
                <span className="text-[11px] leading-snug text-slate-700 dark:text-slate-300">
                  <span className="flex items-center gap-1 font-bold text-indigo-900 dark:text-indigo-200">
                    <CreditCard className="h-3 w-3" />
                    NIC / ID Card (85.6&times;54mm)
                  </span>
                </span>
              </label>
            )}
          </div>

          {workflowMode === 'ordered' && layoutMode === '1-up' && (
            <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Orientation
              </label>
              <select
                value={pageOrientation}
                onChange={(e) => setPageOrientation(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="auto">Auto (Match Image)</option>
                <option value="portrait">A4 Portrait</option>
                <option value="landscape">A4 Landscape</option>
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="naps-margin-mm"
              className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              Margin (mm)
            </label>
            <input
              id="naps-margin-mm"
              type="number"
              min={0}
              max={40}
              step={1}
              value={marginMm}
              onChange={(e) => setMarginMm(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          {workflowMode === 'duplex-split' && (
            <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Flip Direction
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFlipDirection('long')}
                    className={`cursor-pointer rounded-lg border py-1.5 text-xs font-semibold ${
                      flipDirection === 'long'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Long (0&deg;)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipDirection('short')}
                    className={`cursor-pointer rounded-lg border py-1.5 text-xs font-semibold ${
                      flipDirection === 'short'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Short (180&deg;)
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={reverseBackOrder}
                  onChange={(e) => setReverseBackOrder(e.target.checked)}
                />
                <span>Reverse Back Order (Face-up tray)</span>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Back X (mm)</label>
                  <input
                    type="number"
                    step={0.5}
                    value={backOffsetXMm}
                    onChange={(e) => setBackOffsetXMm(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Back Y (mm)</label>
                  <input
                    type="number"
                    step={0.5}
                    value={backOffsetYMm}
                    onChange={(e) => setBackOffsetYMm(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  disabled={items.length === 0 || busyAction !== null}
                  onClick={() =>
                    handleDuplexSideAction(
                      'front',
                      bridgeOnline ? 'open-in-app' : 'download'
                    )
                  }
                  className="w-full cursor-pointer rounded-xl bg-indigo-600 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {bridgeOnline ? '1. Open Fronts in Desktop' : '1. Download Fronts PDF'}
                </button>
                <button
                  type="button"
                  disabled={items.length === 0 || busyAction !== null}
                  onClick={() =>
                    handleDuplexSideAction(
                      'back',
                      bridgeOnline ? 'open-in-app' : 'download'
                    )
                  }
                  className="w-full cursor-pointer rounded-xl bg-slate-800 py-2 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  {bridgeOnline ? '2. Open Backs in Desktop' : '2. Download Backs PDF'}
                </button>
              </div>
            </div>
          )}

          {/* Quick Open / Print Action Card at bottom of sidebar */}
          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              disabled={items.length === 0 || busyAction !== null}
              onClick={handlePrimaryPrint}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyAction === 'print-ordered' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Printer className="h-4 w-4" />
              )}
              {bridgeOnline ? 'Open in Desktop & Print' : 'Preview & Print'}
            </button>
          </div>
        </aside>

        {/* Center NAPS2-Style Drag-and-Drop Canvas */}
        <section
          onDragOver={handleStageDragOver}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              setFileDragActive(false);
            }
          }}
          onDrop={handleStageDrop}
          className={`flex min-h-0 flex-col rounded-2xl border bg-white shadow-xs transition dark:bg-slate-900 lg:col-span-9 ${
            fileDragActive
              ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex-1 overflow-y-auto p-5">
            {items.length === 0 ? (
              <div className="flex h-full min-h-80 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/60 p-8 text-center dark:border-slate-700 dark:bg-slate-950/40">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-400 dark:ring-indigo-900">
                  <ImagePlus className="h-7 w-7" />
                </div>
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                  Drag &amp; Drop Images Here
                </h3>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Drop your JPG, PNG, or WebP images directly onto this canvas, drag thumbnails to arrange the exact print order, and click <strong>Print</strong> to open them straight in <strong>ShopToolsHub Print Studio</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
                >
                  <FilePlus2 className="h-4 w-4" />
                  Import Images
                </button>
              </div>
            ) : (
              <div className={`grid gap-4 ${gridColsClass}`}>
                {items.map((item, idx) => {
                  const isSelected = selectedSet.has(item.id);
                  const isDropTarget = dragOverId === item.id;
                  const isDragging = draggedId === item.id;
                  const duplexRole =
                    workflowMode === 'duplex-split'
                      ? idx % 2 === 0
                        ? `Sheet ${Math.floor(idx / 2) + 1} Front`
                        : `Sheet ${Math.floor(idx / 2) + 1} Back`
                      : `Page ${idx + 1}`;

                  return (
                    <div
                      key={item.id}
                      draggable
                      onClick={(e) => handleCardClick(item.id, e)}
                      onDragStart={(e) => handleCardDragStart(e, item.id)}
                      onDragOver={(e) => handleCardDragOver(e, item.id)}
                      onDrop={(e) => handleCardDrop(e, item.id)}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setDragOverId(null);
                      }}
                      className={`group relative flex cursor-grab flex-col overflow-hidden rounded-xl border bg-white p-2 transition select-none active:cursor-grabbing dark:bg-slate-950 ${
                        isSelected
                          ? 'border-indigo-600 ring-2 ring-indigo-500 dark:border-indigo-400'
                          : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                      } ${
                        isDropTarget ? 'scale-[1.02] ring-2 ring-emerald-500' : ''
                      } ${isDragging ? 'opacity-45' : ''}`}
                    >
                      {/* Top badge & hover actions */}
                      <div className="mb-1.5 flex items-center justify-between gap-1">
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            workflowMode === 'duplex-split' && idx % 2 === 1
                              ? 'bg-slate-800 text-white dark:bg-slate-700'
                              : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                          }`}
                        >
                          {duplexRole}
                        </span>

                        <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRotateSelected(item.id);
                            }}
                            className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800"
                            title="Rotate 90°"
                          >
                            <RotateCw className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteSelected(item.id);
                            }}
                            className="cursor-pointer rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/60"
                            title="Remove"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      {/* Page Thumbnail Paper Frame */}
                      <div
                        className={`flex ${cardHeightClass} w-full items-center justify-center overflow-hidden rounded-lg border border-slate-100 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-900`}
                      >
                        <img
                          src={item.previewUrl}
                          alt={item.name}
                          draggable={false}
                          style={{ transform: `rotate(${item.rotationDeg}deg)` }}
                          className="max-h-full max-w-full object-contain shadow-xs transition-transform duration-150"
                        />
                      </div>

                      <div className="mt-1.5 truncate px-0.5 text-center text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        {item.name}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom NAPS2-Style Thumbnail Zoom & Count Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setThumbScale((s) => Math.max(1, s - 1))}
                disabled={thumbScale <= 1}
                className="cursor-pointer rounded-lg border border-slate-200 p-1 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                title="Smaller thumbnails"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setThumbScale((s) => Math.min(3, s + 1))}
                disabled={thumbScale >= 3}
                className="cursor-pointer rounded-lg border border-slate-200 p-1 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                title="Larger thumbnails"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <span className="ml-2 font-medium">
                {items.length} page{items.length === 1 ? '' : 's'}
                {selectedIds.length > 0 ? ` • ${selectedIds.length} selected` : ''}
              </span>
            </div>

            <div className="flex items-center gap-2 text-[11px]">
              <RefreshCw className="h-3 w-3 text-slate-400" />
              <span>Drag thumbnails to reorder</span>
            </div>
          </div>
        </section>
      </div>

      {/* In-Browser PDF Viewer & Print Modal */}
      <PdfViewerModal
        isOpen={viewerOpen}
        activeSide={viewerSide}
        onSwitchSide={setViewerSide}
        pdfBytesBySide={pdfBytesBySide}
        isGenerating={viewerGenerating}
        onClose={() => setViewerOpen(false)}
        onDownload={handleViewerDownload}
        onDirectPrint={handleViewerDirectPrint}
        onBrowserPrint={handleViewerBrowserPrint}
        bridgeOnline={bridgeOnline}
        printers={printers}
        selectedPrinter={selectedPrinter}
        onSelectPrinter={setSelectedPrinter}
        onRefreshPrinters={fetchPrinters}
        busyPrint={busyAction?.startsWith('direct-print') ?? false}
      />
    </div>
  );
}

function RibbonButton({
  icon,
  label,
  onClick,
  disabled = false,
  accent = 'text-slate-700 dark:text-slate-200',
  primary = false,
  spinning = false,
}) {
  const Icon = icon;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex min-w-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 transition disabled:cursor-not-allowed disabled:opacity-40 ${
        primary
          ? 'bg-indigo-600 text-white shadow-xs hover:bg-indigo-700'
          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
      }`}
    >
      <Icon
        className={`h-5 w-5 ${primary ? 'text-white' : accent} ${
          spinning ? 'animate-spin' : ''
        }`}
      />
      <span className="text-[11px] font-semibold leading-none">{label}</span>
    </button>
  );
}
