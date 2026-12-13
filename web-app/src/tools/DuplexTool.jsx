import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Columns2,
  Compass,
  Crop,
  Download,
  Eraser,
  Eye,
  FilePlus2,
  FolderOpen,
  ImagePlus,
  Loader2,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DocumentEditorModal from '../components/DocumentEditorModal';
import FeedbackBanner from '../components/FeedbackBanner';
import PdfViewerModal from '../components/PdfViewerModal';
import {
  downloadPdfBytes,
  printPdfBytesInBrowser,
} from '../utils/browserFileActions';
import {
  processDocumentImage,
  splitImageIntoTwoPages,
} from '../utils/documentImageProcessor';
import {
  detectPageNumbersForItems,
  detectUprightRotationsForItems,
} from '../utils/pageNumberDetector';
import { generateOrderedPdf } from '../utils/pdfBuilder';

let nextItemId = 1;
function createImageCard(file, nameOverride = null, lastModifiedOverride = null) {
  const previewUrl = URL.createObjectURL(file);
  return {
    id: `page-item-${nextItemId++}`,
    file,
    originalFile: file,
    name: nameOverride || file.name || `page-${nextItemId}.jpg`,
    lastModified: lastModifiedOverride ?? file.lastModified ?? Date.now(),
    previewUrl,
    originalPreviewUrl: previewUrl,
    rotationDeg: 0,
    detectedPage: null,
    edited: false,
  };
}

export default function DuplexTool() {
  const [items, setItems] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [thumbScale, setThumbScale] = useState(2); // 1 = compact, 2 = medium, 3 = large

  // Drag & Drop state
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const [fileDragActive, setFileDragActive] = useState(false);

  // UI & Viewer state
  const [reorderMenuOpen, setReorderMenuOpen] = useState(false);
  const [hoverPreview, setHoverPreview] = useState(null);
  const [editorState, setEditorState] = useState(null); // { itemId, tab: 'crop' | 'enhance', key }
  const [progressInfo, setProgressInfo] = useState(null); // { label, current, total, name }
  const [busyAction, setBusyAction] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerSide, setViewerSide] = useState('front');
  const [viewerGenerating, setViewerGenerating] = useState(false);
  const [pdfBytesBySide, setPdfBytesBySide] = useState({ front: null, back: null });

  const fileInputRef = useRef(null);
  const objectUrlsRef = useRef(new Set());
  const ocrAbortRef = useRef(null);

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
        if (idsToDelete.has(item.id)) {
          revokeUrl(item.previewUrl);
          if (item.originalPreviewUrl !== item.previewUrl) {
            revokeUrl(item.originalPreviewUrl);
          }
        }
      }
      return prev.filter((item) => !idsToDelete.has(item.id));
    });
    setSelectedIds((prev) => prev.filter((id) => !idsToDelete.has(id)));
  };

  const handleClearAll = () => {
    setItems((prev) => {
      for (const item of prev) {
        revokeUrl(item.previewUrl);
        if (item.originalPreviewUrl !== item.previewUrl) {
          revokeUrl(item.originalPreviewUrl);
        }
      }
      return [];
    });
    setSelectedIds([]);
    setPdfBytesBySide({ front: null, back: null });
    setFeedback(null);
  };

  const handleOpenEditor = (tab = 'enhance', targetId = null) => {
    const resolvedId =
      targetId ||
      selectedIds[0] ||
      items[0]?.id;
    if (!resolvedId) return;
    setHoverPreview(null);
    setReorderMenuOpen(false);
    setEditorState({ itemId: resolvedId, tab, key: `${resolvedId}-${tab}-${Date.now()}` });
  };

  const handleApplyEditorSingle = (itemId, processedBlob) => {
    const nextUrl = URL.createObjectURL(processedBlob);
    registerUrl(nextUrl);

    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        if (item.previewUrl !== item.originalPreviewUrl) {
          revokeUrl(item.previewUrl);
        }
        return {
          ...item,
          file: processedBlob,
          previewUrl: nextUrl,
          rotationDeg: 0,
          edited: true,
        };
      })
    );
    setEditorState(null);
    setFeedback({
      type: 'success',
      message: 'Applied document cleanup / crop to selected page.',
    });
  };

  const handleApplyAllEnhance = async (enhanceOptions) => {
    setEditorState(null);
    if (items.length === 0) return;

    const controller = new AbortController();
    ocrAbortRef.current = controller;
    setBusyAction('enhance-all');
    setFeedback(null);

    const updatedBlobs = new Map();
    try {
      for (let i = 0; i < items.length; i += 1) {
        if (controller.signal.aborted) break;
        const it = items[i];
        setProgressInfo({
          label: 'Enhancing document pages',
          current: i + 1,
          total: items.length,
          name: it.name,
        });

        const blob = await processDocumentImage(it.file || it.previewUrl, {
          rotationDeg: it.rotationDeg,
          ...enhanceOptions,
        });
        updatedBlobs.set(it.id, blob);
      }

      if (controller.signal.aborted) {
        setFeedback({ type: 'error', message: 'Batch enhancement cancelled.' });
        return;
      }

      setItems((prev) =>
        prev.map((item) => {
          const blob = updatedBlobs.get(item.id);
          if (!blob) return item;
          const nextUrl = URL.createObjectURL(blob);
          registerUrl(nextUrl);
          if (item.previewUrl !== item.originalPreviewUrl) {
            revokeUrl(item.previewUrl);
          }
          return {
            ...item,
            file: blob,
            previewUrl: nextUrl,
            rotationDeg: 0,
            edited: true,
          };
        })
      );

      setFeedback({
        type: 'success',
        message: `Enhanced all ${updatedBlobs.size} pages cleanly.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Batch enhancement failed.',
      });
    } finally {
      ocrAbortRef.current = null;
      setProgressInfo(null);
      setBusyAction(null);
    }
  };

  const handleSplitSpread = async () => {
    const targetId = selectedIds[0] || items[0]?.id;
    if (!targetId) return;
    const targetItem = items.find((i) => i.id === targetId);
    if (!targetItem) return;

    setBusyAction('split');
    setFeedback(null);
    try {
      const [leftBlob, rightBlob] = await splitImageIntoTwoPages(
        targetItem.file || targetItem.previewUrl,
        targetItem.rotationDeg
      );

      const dot = targetItem.name.lastIndexOf('.');
      const baseName = dot > 0 ? targetItem.name.slice(0, dot) : targetItem.name;
      const leftCard = createImageCard(
        leftBlob,
        `${baseName} (Left).jpg`,
        targetItem.lastModified
      );
      const rightCard = createImageCard(
        rightBlob,
        `${baseName} (Right).jpg`,
        targetItem.lastModified
      );
      registerUrl(leftCard.previewUrl);
      registerUrl(rightCard.previewUrl);

      setItems((prev) => {
        const idx = prev.findIndex((i) => i.id === targetId);
        if (idx === -1) return prev;
        const copy = [...prev];
        copy.splice(idx, 1, leftCard, rightCard);
        return copy;
      });
      setSelectedIds([leftCard.id]);

      setFeedback({
        type: 'success',
        message: `Split "${targetItem.name}" into Left & Right pages.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to split image.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetSelected = () => {
    const targets =
      selectedIds.length > 0
        ? selectedSet
        : new Set(items.filter((i) => i.edited || i.rotationDeg !== 0).map((i) => i.id));
    if (targets.size === 0) return;

    let restoredCount = 0;
    setItems((prev) =>
      prev.map((item) => {
        if (!targets.has(item.id)) return item;
        if (!item.edited && item.rotationDeg === 0) return item;
        restoredCount += 1;
        if (item.previewUrl !== item.originalPreviewUrl) {
          revokeUrl(item.previewUrl);
        }
        return {
          ...item,
          file: item.originalFile,
          previewUrl: item.originalPreviewUrl,
          rotationDeg: 0,
          edited: false,
        };
      })
    );

    if (restoredCount > 0) {
      setFeedback({
        type: 'success',
        message: `Restored ${restoredCount} image${restoredCount === 1 ? '' : 's'} to original.`,
      });
    }
  };

  const handleAutoUpright = async () => {
    setReorderMenuOpen(false);
    if (items.length === 0) return;

    const targetList =
      selectedIds.length > 1
        ? items.filter((it) => selectedSet.has(it.id))
        : items;

    const controller = new AbortController();
    ocrAbortRef.current = controller;
    setBusyAction('ocr-upright');
    setFeedback(null);
    setProgressInfo({ label: 'Checking text orientation', current: 0, total: targetList.length, name: '' });

    try {
      const suggestionMap = await detectUprightRotationsForItems(targetList, {
        signal: controller.signal,
        onProgress: (info) =>
          setProgressInfo({ label: 'Checking text orientation', ...info }),
      });

      if (controller.signal.aborted) {
        setFeedback({ type: 'error', message: 'Auto-upright check cancelled.' });
        return;
      }

      let rotatedCount = 0;
      setItems((prev) =>
        prev.map((it) => {
          if (!suggestionMap.has(it.id)) return it;
          const nextRot = suggestionMap.get(it.id);
          if (nextRot !== it.rotationDeg) {
            rotatedCount += 1;
            return { ...it, rotationDeg: nextRot };
          }
          return it;
        })
      );

      setFeedback({
        type: 'success',
        message:
          rotatedCount > 0
            ? `Rotated ${rotatedCount} image${rotatedCount === 1 ? '' : 's'} upright automatically.`
            : 'All checked images are already upright.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Auto-upright detection failed.',
      });
    } finally {
      ocrAbortRef.current = null;
      setProgressInfo(null);
      setBusyAction(null);
    }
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
      if (mode === 'sort-date') {
        return [...prev].sort(
          (a, b) => (a.lastModified || 0) - (b.lastModified || 0)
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

  const handleAutoArrangeByPageNumber = async () => {
    setReorderMenuOpen(false);
    if (items.length < 2) return;

    const controller = new AbortController();
    ocrAbortRef.current = controller;
    setBusyAction('ocr-sort');
    setFeedback(null);
    setProgressInfo({ label: 'Reading page numbers', current: 0, total: items.length, name: '' });

    try {
      const detectedMap = await detectPageNumbersForItems(items, {
        signal: controller.signal,
        onProgress: (info) =>
          setProgressInfo({ label: 'Reading page numbers', ...info }),
      });

      if (controller.signal.aborted) {
        setFeedback({ type: 'error', message: 'Page number auto-arrange cancelled.' });
        return;
      }

      let matchedCount = 0;
      for (const value of detectedMap.values()) {
        if (Number.isInteger(value)) matchedCount += 1;
      }

      setItems((prev) => {
        const enriched = prev.map((it, originalIndex) => ({
          ...it,
          detectedPage: detectedMap.has(it.id)
            ? detectedMap.get(it.id)
            : it.detectedPage,
          _idx: originalIndex,
        }));

        enriched.sort((a, b) => {
          const hasA = Number.isInteger(a.detectedPage);
          const hasB = Number.isInteger(b.detectedPage);
          if (hasA && hasB) {
            if (a.detectedPage !== b.detectedPage) {
              return a.detectedPage - b.detectedPage;
            }
            return a._idx - b._idx;
          }
          if (hasA) return -1;
          if (hasB) return 1;
          return a._idx - b._idx;
        });

        return enriched.map((entry) => {
          const copy = { ...entry };
          delete copy._idx;
          return copy;
        });
      });

      if (matchedCount === 0) {
        setFeedback({
          type: 'error',
          message:
            'No printed page numbers detected in headers/footers. Try rotating upside-down pages first or sort by filename.',
        });
      } else {
        const unmatched = items.length - matchedCount;
        setFeedback({
          type: 'success',
          message: `Auto-arranged ${matchedCount} of ${items.length} images by detected page numbers${
            unmatched > 0 ? ` (${unmatched} without page numbers kept at end)` : ''
          }.`,
        });
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to read page numbers from images.',
      });
    } finally {
      ocrAbortRef.current = null;
      setProgressInfo(null);
      setBusyAction(null);
    }
  };

  const handleAutoArrangeAll = async () => {
    setReorderMenuOpen(false);
    if (items.length === 0) return;

    const controller = new AbortController();
    ocrAbortRef.current = controller;
    setBusyAction('auto-all');
    setFeedback(null);

    try {
      // Step 1: Rotate all pages upright via OCR orientation check
      setProgressInfo({
        label: 'Step 1/2: Checking text orientation',
        current: 0,
        total: items.length,
        name: '',
      });
      const rotationMap = await detectUprightRotationsForItems(items, {
        signal: controller.signal,
        onProgress: (info) =>
          setProgressInfo({ label: 'Step 1/2: Checking text orientation', ...info }),
      });

      if (controller.signal.aborted) {
        setFeedback({ type: 'error', message: 'Auto-arrange all cancelled.' });
        return;
      }

      let rotatedCount = 0;
      const orientedItems = items.map((it) => {
        const nextRot = rotationMap.has(it.id) ? rotationMap.get(it.id) : it.rotationDeg;
        if (nextRot !== it.rotationDeg) rotatedCount += 1;
        return { ...it, rotationDeg: nextRot };
      });

      // Step 2: Detect page numbers using the corrected upright orientations
      let detectedMap = new Map();
      let matchedCount = 0;
      if (orientedItems.length > 1) {
        setProgressInfo({
          label: 'Step 2/2: Reading page numbers',
          current: 0,
          total: orientedItems.length,
          name: '',
        });
        detectedMap = await detectPageNumbersForItems(orientedItems, {
          signal: controller.signal,
          onProgress: (info) =>
            setProgressInfo({ label: 'Step 2/2: Reading page numbers', ...info }),
        });

        if (controller.signal.aborted) {
          setFeedback({ type: 'error', message: 'Auto-arrange all cancelled.' });
          return;
        }

        for (const value of detectedMap.values()) {
          if (Number.isInteger(value)) matchedCount += 1;
        }
      }

      const sortedItems = orientedItems.map((it) => ({
        ...it,
        detectedPage: detectedMap.has(it.id) ? detectedMap.get(it.id) : it.detectedPage,
      }));

      sortedItems.sort((a, b) => {
        const hasA = Number.isInteger(a.detectedPage);
        const hasB = Number.isInteger(b.detectedPage);
        if (hasA && hasB) {
          if (a.detectedPage !== b.detectedPage) {
            return a.detectedPage - b.detectedPage;
          }
          return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
        }
        if (hasA) return -1;
        if (hasB) return 1;
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      });

      setItems(sortedItems);
      setFeedback({
        type: 'success',
        message: `Auto-arranged all ${sortedItems.length} pages (${rotatedCount} rotated upright, ${matchedCount} sorted by page #${
          matchedCount < sortedItems.length ? ', rest sorted by filename' : ''
        }).`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Auto-arrange all failed.',
      });
    } finally {
      ocrAbortRef.current = null;
      setProgressInfo(null);
      setBusyAction(null);
    }
  };

  // Drag & Drop reordering inside grid
  const handleCardDragStart = (event, itemId) => {
    setHoverPreview(null);
    setDraggedId(itemId);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', itemId);
  };

  const handleThumbMouseEnter = (itemId, pageNumber) => {
    if (draggedId) return;
    setHoverPreview({ itemId, pageNumber });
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
      layoutMode: '1-up',
      nicPreset: false,
      marginMm: 10,
      pageOrientation: 'auto',
    });
  }, [items]);

  const handleSaveOrderedPdf = async () => {
    if (items.length === 0) return;
    setBusyAction('save-pdf');
    setFeedback(null);

    try {
      const pdfBytes = await buildOrderedPdfBytes();
      downloadPdfBytes(pdfBytes, 'ShopToolsHub-Images.pdf');
      setFeedback({
        type: 'success',
        message: `Downloaded ShopToolsHub-Images.pdf (${items.length} image${items.length === 1 ? '' : 's'}).`,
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
      const bytes = await buildOrderedPdfBytes();
      setPdfBytesBySide({ front: bytes, back: bytes });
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

  const handleViewerBrowserPrint = (side) => {
    const bytes = pdfBytesBySide[side];
    if (!bytes) return;
    printPdfBytesInBrowser(bytes);
  };

  const handleViewerDownload = (side) => {
    const bytes = pdfBytesBySide[side];
    if (!bytes) return;
    downloadPdfBytes(bytes, 'ShopToolsHub-Images.pdf');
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
    <div className="flex h-full flex-col gap-3">
      {/* Top Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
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

          <div className="mx-1 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={Crop}
            label="Crop"
            disabled={items.length === 0 || busyAction !== null}
            onClick={() => handleOpenEditor('crop')}
            accent="text-indigo-600 dark:text-indigo-400"
          />

          <RibbonButton
            icon={Sparkles}
            label="Enhance"
            disabled={items.length === 0 || busyAction !== null}
            onClick={() => handleOpenEditor('enhance')}
            accent="text-violet-600 dark:text-violet-400"
          />

          <RibbonButton
            icon={busyAction === 'split' ? Loader2 : Columns2}
            label="Split 2-Pg"
            disabled={items.length === 0 || busyAction !== null}
            onClick={handleSplitSpread}
            accent="text-sky-600 dark:text-sky-400"
            spinning={busyAction === 'split'}
          />

          <RibbonButton
            icon={RotateCw}
            label="Rotate"
            disabled={items.length === 0 || busyAction !== null}
            onClick={() => handleRotateSelected(null)}
            accent="text-emerald-600 dark:text-emerald-400"
          />

          <RibbonButton
            icon={busyAction === 'ocr-upright' ? Loader2 : Compass}
            label="Upright"
            disabled={items.length === 0 || busyAction !== null}
            onClick={handleAutoUpright}
            accent="text-teal-600 dark:text-teal-400"
            spinning={busyAction === 'ocr-upright'}
          />

          <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={ArrowUp}
            label="Up"
            disabled={primarySelectedIndex <= 0 || busyAction !== null}
            onClick={() => handleMoveSelected(-1)}
            accent="text-sky-600 dark:text-sky-400"
          />

          <RibbonButton
            icon={ArrowDown}
            label="Down"
            disabled={
              primarySelectedIndex === -1 ||
              primarySelectedIndex >= items.length - 1 ||
              busyAction !== null
            }
            onClick={() => handleMoveSelected(1)}
            accent="text-sky-600 dark:text-sky-400"
          />

          <RibbonButton
            icon={busyAction === 'ocr-sort' ? Loader2 : Wand2}
            label="Auto-Sort #"
            disabled={items.length < 2 || busyAction !== null}
            onClick={handleAutoArrangeByPageNumber}
            accent="text-indigo-600 dark:text-indigo-400"
            spinning={busyAction === 'ocr-sort'}
          />

          <div className="relative">
            <RibbonButton
              icon={ArrowUpDown}
              label="Reorder"
              disabled={items.length < 2 || busyAction !== null}
              onClick={() => setReorderMenuOpen((v) => !v)}
              accent="text-emerald-600 dark:text-emerald-400"
            />
            {reorderMenuOpen && (
              <div className="absolute left-0 top-full z-30 mt-1 w-56 rounded-md border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={handleAutoArrangeByPageNumber}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/60"
                >
                  <Wand2 className="h-3.5 w-3.5 shrink-0" />
                  Auto-Arrange by Page # (OCR)
                </button>
                <button
                  type="button"
                  onClick={handleAutoUpright}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950/60"
                >
                  <Compass className="h-3.5 w-3.5 shrink-0" />
                  Auto-Upright Orientation (OCR)
                </button>
                <div className="my-1 border-t border-slate-100 dark:border-slate-700" />
                <button
                  type="button"
                  onClick={() => handleReorderPreset('sort-name')}
                  className="w-full cursor-pointer rounded-md px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Sort by File Name (Natural)
                </button>
                <button
                  type="button"
                  onClick={() => handleReorderPreset('sort-date')}
                  className="w-full cursor-pointer rounded-md px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Sort by File Date (Oldest First)
                </button>
                <div className="my-1 border-t border-slate-100 dark:border-slate-700" />
                <button
                  type="button"
                  onClick={() => handleReorderPreset('reverse')}
                  className="w-full cursor-pointer rounded-md px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Reverse Order
                </button>
                <button
                  type="button"
                  onClick={() => handleReorderPreset('interleave')}
                  className="w-full cursor-pointer rounded-md px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Interleave Halves (1,4,2,5…)
                </button>
              </div>
            )}
          </div>

          <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={RotateCcw}
            label="Reset"
            disabled={!items.some((i) => i.edited || i.rotationDeg !== 0) || busyAction !== null}
            onClick={handleResetSelected}
            accent="text-slate-600 dark:text-slate-300"
          />

          <RibbonButton
            icon={Trash2}
            label="Delete"
            disabled={selectedIds.length === 0 || busyAction !== null}
            onClick={() => handleDeleteSelected(null)}
            accent="text-rose-600 dark:text-rose-400"
          />

          <RibbonButton
            icon={Eraser}
            label="Clear"
            disabled={items.length === 0 || busyAction !== null}
            onClick={handleClearAll}
            accent="text-amber-600 dark:text-amber-400"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {items.length} {items.length === 1 ? 'Image' : 'Images'}
          </span>

          <button
            type="button"
            disabled={items.length === 0 || busyAction !== null}
            onClick={handleAutoArrangeAll}
            title="Auto-rotate upright & sort all images by page number / filename"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900/60"
          >
            {busyAction === 'auto-all' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            Auto-Arrange All
          </button>

          <button
            type="button"
            disabled={items.length === 0 || busyAction !== null}
            onClick={() => handleOpenPreviewModal('front')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Eye className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            Preview
          </button>

          <button
            type="button"
            disabled={items.length === 0 || busyAction !== null}
            onClick={handleSaveOrderedPdf}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busyAction === 'save-pdf' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Download PDF
          </button>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {progressInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
          <div className="flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
            <span className="font-semibold tabular-nums">
              {progressInfo.label} ({progressInfo.current}/{progressInfo.total})
            </span>
            {progressInfo.name && (
              <span className="max-w-52 truncate text-[11px] opacity-75">
                {progressInfo.name}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => ocrAbortRef.current?.abort()}
            className="cursor-pointer rounded border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-indigo-700 dark:bg-slate-900 dark:text-indigo-200"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Full-Width Drag-and-Drop Image Organizer */}
      <section
        onDragOver={handleStageDragOver}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            setFileDragActive(false);
          }
        }}
        onDrop={handleStageDrop}
        className={`flex min-h-0 flex-1 flex-col rounded-lg border bg-white transition dark:bg-slate-900 ${
          fileDragActive
            ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
          <div
            onScroll={() => setHoverPreview(null)}
            className="flex-1 overflow-y-auto p-5"
          >
            {items.length === 0 ? (
              <div className="flex h-full min-h-80 flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50/60 p-8 text-center dark:border-slate-700 dark:bg-slate-950/40">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-400 dark:ring-indigo-900">
                  <ImagePlus className="h-7 w-7" />
                </div>
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                  Drag &amp; Drop Images Here
                </h3>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Drop your JPG, PNG, or WebP images directly onto this canvas, drag thumbnails to arrange the exact order, and click <strong>Download PDF</strong> or <strong>Print</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-md bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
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
                  const duplexRole = `Page ${idx + 1}`;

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
                      className={`group relative flex cursor-grab flex-col overflow-hidden rounded-md border bg-white p-2 transition select-none active:cursor-grabbing dark:bg-slate-950 ${
                        isSelected
                          ? 'border-indigo-600 ring-2 ring-indigo-500 dark:border-indigo-400'
                          : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                      } ${
                        isDropTarget ? 'scale-[1.02] ring-2 ring-emerald-500' : ''
                      } ${isDragging ? 'opacity-45' : ''}`}
                    >
                      {/* Top badge & hover actions */}
                      <div className="mb-1.5 flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                            {duplexRole}
                          </span>
                          {Number.isInteger(item.detectedPage) && (
                            <span
                              className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                              title={`Detected printed page number: ${item.detectedPage}`}
                            >
                              #{item.detectedPage}
                            </span>
                          )}
                          {item.edited && (
                            <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-950/70 dark:text-violet-300">
                              Cleaned
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onMouseEnter={() => handleThumbMouseEnter(item.id, idx + 1)}
                            onMouseLeave={() =>
                              setHoverPreview((prev) =>
                                prev?.itemId === item.id ? null : prev
                              )
                            }
                            onClick={(e) => e.stopPropagation()}
                            className="cursor-pointer rounded p-1 text-slate-400 transition hover:bg-indigo-50 hover:text-indigo-600 group-hover:text-slate-600 dark:text-slate-500 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-400 dark:group-hover:text-slate-300"
                            title="Hover to zoom image"
                            aria-label="Hover to zoom image"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>

                          <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenEditor('crop', item.id);
                              }}
                              className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800"
                              title="Crop & Perspective Flatten"
                            >
                              <Crop className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenEditor('enhance', item.id);
                              }}
                              className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-violet-600 dark:text-slate-400 dark:hover:bg-slate-800"
                              title="Enhance & Clean Scan"
                            >
                              <Sparkles className="h-3 w-3" />
                            </button>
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
                      </div>

                      {/* Page Thumbnail Paper Frame */}
                      <div
                        className={`flex ${cardHeightClass} w-full items-center justify-center overflow-hidden rounded-md border border-slate-100 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-900`}
                      >
                        <img
                          src={item.previewUrl}
                          alt={item.name}
                          draggable={false}
                          style={{ transform: `rotate(${item.rotationDeg}deg)` }}
                          className="max-h-full max-w-full object-contain shadow-xs transition-transform duration-150 group-hover:scale-[1.04]"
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

            <div className="flex items-center gap-1.5 text-[11px]">
              <ArrowUpDown className="h-3 w-3 text-slate-400" />
              <span>Drag thumbnails to reorder</span>
            </div>
          </div>
        </section>

      {/* Full-Window Hover Zoom Preview */}
      {(() => {
        if (!hoverPreview || draggedId) return null;
        const hoveredItem = items.find((it) => it.id === hoverPreview.itemId);
        if (!hoveredItem) return null;
        return (
          <div className="pointer-events-none fixed inset-0 z-50 hidden flex-col bg-slate-950/88 p-3 backdrop-blur-xs md:flex">
            <div className="mb-2 flex shrink-0 items-center justify-between gap-3 rounded-md border border-slate-800 bg-slate-900/95 px-3 py-1.5 text-slate-100">
              <div className="flex min-w-0 items-center gap-2">
                <span className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-bold text-white">
                  Page {hoverPreview.pageNumber}
                </span>
                {Number.isInteger(hoveredItem.detectedPage) && (
                  <span className="rounded bg-emerald-600/25 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-300 ring-1 ring-emerald-500/40">
                    Detected #{hoveredItem.detectedPage}
                  </span>
                )}
                <span className="truncate text-xs font-medium text-slate-300">
                  {hoveredItem.name}
                </span>
              </div>
              <span className="shrink-0 text-[11px] text-slate-400">
                Move mouse off eye button to close
              </span>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-1">
              <img
                src={hoveredItem.previewUrl}
                alt={hoveredItem.name}
                style={{ transform: `rotate(${hoveredItem.rotationDeg}deg)` }}
                className="max-h-full max-w-full rounded-sm bg-white object-contain shadow-2xl"
              />
            </div>
          </div>
        );
      })()}

      {/* Interactive Document Crop & Enhance Studio */}
      {(() => {
        const editorItem = editorState
          ? items.find((it) => it.id === editorState.itemId) || null
          : null;
        return (
          <DocumentEditorModal
            key={editorState?.key || 'editor-closed'}
            isOpen={Boolean(editorItem)}
            initialTab={editorState?.tab || 'enhance'}
            item={editorItem}
            totalCount={items.length}
            onClose={() => setEditorState(null)}
            onApplySingle={handleApplyEditorSingle}
            onApplyAllEnhance={handleApplyAllEnhance}
          />
        );
      })()}

      {/* In-Browser PDF Viewer & Print Modal */}
      <PdfViewerModal
        isOpen={viewerOpen}
        activeSide={viewerSide}
        onSwitchSide={setViewerSide}
        pdfBytesBySide={pdfBytesBySide}
        isGenerating={viewerGenerating}
        onClose={() => setViewerOpen(false)}
        onDownload={handleViewerDownload}
        onDirectPrint={async () => null}
        onBrowserPrint={handleViewerBrowserPrint}
        bridgeOnline={false}
        printers={[]}
        selectedPrinter=""
        onSelectPrinter={() => {}}
        onRefreshPrinters={() => {}}
        busyPrint={false}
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
      className={`flex min-w-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-md px-2 py-1 transition disabled:cursor-not-allowed disabled:opacity-40 ${
        primary
          ? 'bg-indigo-600 text-white shadow-xs hover:bg-indigo-700'
          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
      }`}
    >
      <Icon
        className={`h-4 w-4 ${primary ? 'text-white' : accent} ${
          spinning ? 'animate-spin' : ''
        }`}
      />
      <span className="text-[10.5px] font-semibold leading-none">{label}</span>
    </button>
  );
}
