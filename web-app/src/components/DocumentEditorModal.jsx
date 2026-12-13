import {
  Check,
  Crop,
  Loader2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  applyDocumentEnhancementsToCanvas,
  DEFAULT_ENHANCE_OPTIONS,
  detectPaperQuad,
  loadImage,
  processDocumentImage,
  renderOrientedCanvas,
  SCAN_PRESETS,
} from '../utils/documentImageProcessor';

const FULL_QUAD = [
  { x: 0.03, y: 0.03 },
  { x: 0.97, y: 0.03 },
  { x: 0.97, y: 0.97 },
  { x: 0.03, y: 0.97 },
];

const CORNER_LABELS = ['Top-Left', 'Top-Right', 'Bottom-Right', 'Bottom-Left'];

export default function DocumentEditorModal({
  isOpen,
  initialTab = 'enhance',
  item,
  totalCount = 1,
  onClose,
  onApplySingle,
  onApplyAllEnhance,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [quad, setQuad] = useState(() => FULL_QUAD.map((p) => ({ ...p })));
  const [cropDirty, setCropDirty] = useState(false);

  const [preset, setPreset] = useState(DEFAULT_ENHANCE_OPTIONS.preset);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [sharpen, setSharpen] = useState(0);
  const [edgeTrimPct, setEdgeTrimPct] = useState(0);
  const [straightenDeg, setStraightenDeg] = useState(0);

  const [detecting, setDetecting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [cropPreviewUrl, setCropPreviewUrl] = useState('');

  const cropFrameRef = useRef(null);
  const enhanceCanvasRef = useRef(null);
  const dragCornerIdxRef = useRef(null);

  // Build oriented base image URL for Crop tab once when item or straightenDeg changes
  useEffect(() => {
    if (!isOpen || !item) return undefined;
    let cancelled = false;
    let objUrl = null;

    async function renderCropBase() {
      try {
        const source = item.file || item.previewUrl;
        const srcUrl = source instanceof Blob ? (objUrl = URL.createObjectURL(source)) : source;
        const img = await loadImage(srcUrl);
        if (cancelled) return;
        const base = renderOrientedCanvas(img, item.rotationDeg, straightenDeg, 1000);
        setCropPreviewUrl(base.toDataURL('image/jpeg', 0.9));
      } catch {
        // ignore preview failure
      }
    }

    renderCropBase();
    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [isOpen, item, straightenDeg]);

  // Render live interactive Enhance preview onto canvas when on 'enhance' tab
  useEffect(() => {
    if (!isOpen || !item || activeTab !== 'enhance') return undefined;
    let cancelled = false;
    let objUrl = null;

    async function renderEnhancePreview() {
      try {
        const source = item.file || item.previewUrl;
        const srcUrl = source instanceof Blob ? (objUrl = URL.createObjectURL(source)) : source;
        const img = await loadImage(srcUrl);
        if (cancelled || !enhanceCanvasRef.current) return;

        const preview = renderOrientedCanvas(img, item.rotationDeg, straightenDeg, 900);
        applyDocumentEnhancementsToCanvas(preview, {
          preset,
          brightness,
          contrast,
          sharpen,
          edgeTrimPct,
        });

        const dest = enhanceCanvasRef.current;
        if (!dest || cancelled) return;
        dest.width = preview.width;
        dest.height = preview.height;
        dest.getContext('2d').drawImage(preview, 0, 0);
      } catch {
        // ignore live preview errors
      }
    }

    renderEnhancePreview();
    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [
    isOpen,
    item,
    activeTab,
    preset,
    brightness,
    contrast,
    sharpen,
    edgeTrimPct,
    straightenDeg,
  ]);

  // Global mouse move/up listeners for dragging the 4 perspective corner handles
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleMove = (event) => {
      const idx = dragCornerIdxRef.current;
      if (idx === null || !cropFrameRef.current) return;
      const rect = cropFrameRef.current.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const nx = Math.max(0.01, Math.min(0.99, (event.clientX - rect.left) / rect.width));
      const ny = Math.max(0.01, Math.min(0.99, (event.clientY - rect.top) / rect.height));

      setCropDirty(true);
      setQuad((prev) => prev.map((pt, i) => (i === idx ? { x: nx, y: ny } : pt)));
    };

    const handleUp = () => {
      dragCornerIdxRef.current = null;
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [isOpen]);

  if (!isOpen || !item) return null;

  const handleAutoDetect = async () => {
    setDetecting(true);
    try {
      const detected = await detectPaperQuad(item.file || item.previewUrl, item.rotationDeg);
      setQuad(detected);
      setCropDirty(true);
    } finally {
      setDetecting(false);
    }
  };

  const handleResetSettings = () => {
    setQuad(FULL_QUAD.map((p) => ({ ...p })));
    setCropDirty(false);
    setPreset('original');
    setBrightness(0);
    setContrast(0);
    setSharpen(0);
    setEdgeTrimPct(0);
    setStraightenDeg(0);
  };

  const handleApplyPage = async () => {
    setApplying(true);
    try {
      const blob = await processDocumentImage(item.file || item.previewUrl, {
        rotationDeg: item.rotationDeg,
        straightenDeg,
        quadCorners: cropDirty ? quad : null,
        preset,
        brightness,
        contrast,
        sharpen,
        edgeTrimPct,
      });
      onApplySingle(item.id, blob);
    } finally {
      setApplying(false);
    }
  };

  const handleApplyAll = async () => {
    setApplying(true);
    try {
      await onApplyAllEnhance({
        preset,
        brightness,
        contrast,
        sharpen,
        edgeTrimPct,
      });
    } finally {
      setApplying(false);
    }
  };

  const polygonPoints = quad.map((p) => `${p.x * 100},${p.y * 100}`).join(' ');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Document Crop and Enhance Studio"
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        {/* Modal Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex rounded-md bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('crop')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'crop'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Crop className="h-3.5 w-3.5" />
                Crop &amp; Perspective
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('enhance')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'enhance'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Enhance &amp; Clean
              </button>
            </div>

            <span className="hidden max-w-60 truncate text-xs text-slate-400 sm:inline">
              {item.name}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetSettings}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Controls
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Close document editor"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Main Split Body */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
          {/* Left Visual Canvas */}
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-slate-950 p-4">
            {activeTab === 'crop' ? (
              cropPreviewUrl ? (
                <div
                  ref={cropFrameRef}
                  className="relative inline-block max-h-full max-w-full select-none"
                >
                  <img
                    src={cropPreviewUrl}
                    alt={item.name}
                    draggable={false}
                    className="block max-h-[68vh] max-w-full rounded-xs object-contain"
                  />

                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    <defs>
                      <mask id="doc-crop-mask">
                        <rect width="100" height="100" fill="white" />
                        <polygon points={polygonPoints} fill="black" />
                      </mask>
                    </defs>
                    <rect
                      width="100"
                      height="100"
                      fill="rgba(2, 6, 23, 0.58)"
                      mask="url(#doc-crop-mask)"
                    />
                    <polygon
                      points={polygonPoints}
                      fill="none"
                      stroke="#6366f1"
                      strokeWidth="0.65"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>

                  {quad.map((pt, idx) => (
                    <button
                      key={CORNER_LABELS[idx]}
                      type="button"
                      title={`Drag ${CORNER_LABELS[idx]} corner`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        dragCornerIdxRef.current = idx;
                      }}
                      style={{
                        left: `${pt.x * 100}%`,
                        top: `${pt.y * 100}%`,
                      }}
                      className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white bg-indigo-600 shadow-md ring-2 ring-indigo-500/40 active:cursor-grabbing"
                    />
                  ))}
                </div>
              ) : (
                <Loader2 className="h-7 w-7 animate-spin text-indigo-400" />
              )
            ) : (
              <canvas
                ref={enhanceCanvasRef}
                className="max-h-[68vh] max-w-full rounded-xs bg-white object-contain shadow-xl"
              />
            )}
          </div>

          {/* Right Controls Sidebar */}
          <aside className="flex w-full shrink-0 flex-col justify-between overflow-y-auto border-t border-slate-800 bg-slate-900 p-4 md:w-80 md:border-l md:border-t-0">
            {activeTab === 'crop' ? (
              <div className="space-y-4">
                <div>
                  <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                    4-Corner Perspective Flatten
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    Drag the 4 corner dots onto the paper corners to straighten tilted camera shots and remove desk backgrounds.
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={detecting}
                    onClick={handleAutoDetect}
                    className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-indigo-600/20 px-3 py-2 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-500/40 hover:bg-indigo-600/30 disabled:opacity-50"
                  >
                    {detecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5" />
                    )}
                    Auto-Detect Paper
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuad([
                        { x: 0, y: 0 },
                        { x: 1, y: 0 },
                        { x: 1, y: 1 },
                        { x: 0, y: 1 },
                      ]);
                      setCropDirty(false);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
                  >
                    Full
                  </button>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">
                      Fine Straighten
                    </span>
                    <span className="font-mono tabular-nums text-indigo-400">
                      {straightenDeg > 0 ? `+${straightenDeg}°` : `${straightenDeg}°`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={15}
                    step={0.5}
                    value={straightenDeg}
                    onChange={(e) => setStraightenDeg(Number(e.target.value))}
                    className="w-full accent-indigo-500"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-400" />
                    Document Scan Filter
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {SCAN_PRESETS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPreset(opt.id)}
                        className={`cursor-pointer rounded-md border px-3 py-2 text-left transition ${
                          preset === opt.id
                            ? 'border-indigo-500 bg-indigo-600/20 text-white'
                            : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs font-semibold">{opt.label}</div>
                        <div className="text-[11px] text-slate-400">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 border-t border-slate-800 pt-3">
                  <SliderControl
                    label="Brightness"
                    value={brightness}
                    min={-40}
                    max={40}
                    step={2}
                    onChange={setBrightness}
                  />
                  <SliderControl
                    label="Contrast"
                    value={contrast}
                    min={-40}
                    max={40}
                    step={2}
                    onChange={setContrast}
                  />
                  <SliderControl
                    label="Text Sharpen"
                    value={sharpen}
                    min={0}
                    max={100}
                    step={5}
                    suffix="%"
                    onChange={setSharpen}
                  />
                  <SliderControl
                    label="Clean White Edges (Margin)"
                    value={edgeTrimPct}
                    min={0}
                    max={8}
                    step={1}
                    suffix="%"
                    onChange={setEdgeTrimPct}
                  />
                </div>
              </div>
            )}

            <div className="mt-5 space-y-2 border-t border-slate-800 pt-4">
              <button
                type="button"
                disabled={applying}
                onClick={handleApplyPage}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {applying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Apply to This Page
              </button>

              {activeTab === 'enhance' && totalCount > 1 && (
                <button
                  type="button"
                  disabled={applying}
                  onClick={handleApplyAll}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Apply Filter to All ({totalCount}) Pages
                </button>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function SliderControl({ label, value, min, max, step, suffix = '', onChange }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="font-semibold text-slate-300">{label}</span>
        <span className="font-mono tabular-nums text-indigo-400">
          {value > 0 && min < 0 ? `+${value}` : value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-indigo-500"
      />
    </div>
  );
}
