import { Check, Crop, RotateCcw, RotateCw, Sparkles, Wand2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { detectCardCropRect } from '../utils/autoCropCard';

const NIC_ASPECT = 85.6 / 54;

export default function CardCropModal({
  isOpen,
  title,
  imageSrc,
  autoDetectOnOpen = true,
  onClose,
  onApply,
}) {
  const [rotation90, setRotation90] = useState(0);
  const [fineAngle, setFineAngle] = useState(0);
  const [enhanceMode, setEnhanceMode] = useState('none'); // 'none' | 'bright' | 'bw'
  const [cropRect, setCropRect] = useState({ x: 0.05, y: 0.08, w: 0.9, h: 0.84 });
  const [autoDetected, setAutoDetected] = useState(false);

  const containerRef = useRef(null);
  const imgRef = useRef(null);
  const dragStateRef = useRef(null);

  useEffect(() => {
    if (!isOpen || !imageSrc) return undefined;
    let active = true;

    if (autoDetectOnOpen) {
      detectCardCropRect(imageSrc)
        .then((rect) => {
          if (!active) return;
          setCropRect({ x: rect.x, y: rect.y, w: rect.w, h: rect.h });
          setAutoDetected(Boolean(rect.detected));
        })
        .catch(() => {});
    }

    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      active = false;
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, imageSrc, autoDetectOnOpen, onClose]);

  if (!isOpen || !imageSrc) return null;

  const startDrag = (mode, event) => {
    event.preventDefault();
    event.stopPropagation();
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    dragStateRef.current = {
      mode,
      startX: event.clientX,
      startY: event.clientY,
      boxW: box.width,
      boxH: box.height,
      initial: { ...cropRect },
    };

    const onMove = (moveEvent) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const dx = (moveEvent.clientX - ds.startX) / ds.boxW;
      const dy = (moveEvent.clientY - ds.startY) / ds.boxH;

      if (ds.mode === 'move') {
        const nx = Math.max(0, Math.min(1 - ds.initial.w, ds.initial.x + dx));
        const ny = Math.max(0, Math.min(1 - ds.initial.h, ds.initial.y + dy));
        setCropRect({ ...ds.initial, x: nx, y: ny });
      } else if (ds.mode === 'se') {
        const nw = Math.max(0.12, Math.min(1 - ds.initial.x, ds.initial.w + dx));
        const nh = Math.max(0.12, Math.min(1 - ds.initial.y, ds.initial.h + dy));
        setCropRect({ ...ds.initial, w: nw, h: nh });
      } else if (ds.mode === 'nw') {
        const maxDx = ds.initial.w - 0.12;
        const maxDy = ds.initial.h - 0.12;
        const clampedDx = Math.max(-ds.initial.x, Math.min(maxDx, dx));
        const clampedDy = Math.max(-ds.initial.y, Math.min(maxDy, dy));
        setCropRect({
          x: ds.initial.x + clampedDx,
          y: ds.initial.y + clampedDy,
          w: ds.initial.w - clampedDx,
          h: ds.initial.h - clampedDy,
        });
      }
    };

    const onUp = () => {
      dragStateRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const snapNicRatio = () => {
    const imgEl = imgRef.current;
    if (!imgEl) return;
    const displayRatio = imgEl.clientWidth / Math.max(1, imgEl.clientHeight);
    let w = 0.88;
    let h = (w * displayRatio) / NIC_ASPECT;
    if (h > 0.88) {
      h = 0.88;
      w = (h * NIC_ASPECT) / displayRatio;
    }
    setCropRect({
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      w,
      h,
    });
  };

  const handleApplyCrop = async () => {
    const imgEl = imgRef.current;
    if (!imgEl) return;

    const natW = imgEl.naturalWidth || imgEl.width;
    const natH = imgEl.naturalHeight || imgEl.height;
    const totalDeg = rotation90 + fineAngle;
    const swapDims = rotation90 % 180 !== 0;
    const rotW = swapDims ? natH : natW;
    const rotH = swapDims ? natW : natH;

    // Step 1: Render rotated & enhanced source image
    const stageCanvas = document.createElement('canvas');
    stageCanvas.width = rotW;
    stageCanvas.height = rotH;
    const stageCtx = stageCanvas.getContext('2d');

    if (enhanceMode === 'bright') {
      stageCtx.filter = 'brightness(1.12) contrast(1.22) saturate(1.05)';
    } else if (enhanceMode === 'bw') {
      stageCtx.filter = 'grayscale(100%) contrast(1.45) brightness(1.08)';
    }

    stageCtx.fillStyle = '#ffffff';
    stageCtx.fillRect(0, 0, rotW, rotH);
    stageCtx.translate(rotW / 2, rotH / 2);
    stageCtx.rotate((totalDeg * Math.PI) / 180);
    stageCtx.drawImage(imgEl, -natW / 2, -natH / 2, natW, natH);
    stageCtx.filter = 'none';

    // Step 2: Crop selected normalized rectangle
    const sx = Math.round(cropRect.x * rotW);
    const sy = Math.round(cropRect.y * rotH);
    const sw = Math.max(20, Math.round(cropRect.w * rotW));
    const sh = Math.max(20, Math.round(cropRect.h * rotH));

    const outCanvas = document.createElement('canvas');
    outCanvas.width = sw;
    outCanvas.height = sh;
    const outCtx = outCanvas.getContext('2d');
    outCtx.drawImage(stageCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

    const blob = await new Promise((resolve) =>
      outCanvas.toBlob((b) => resolve(b), 'image/png')
    );

    if (blob) {
      onApply(blob);
    }
  };

  const previewFilter =
    enhanceMode === 'bright'
      ? 'brightness(1.12) contrast(1.22)'
      : enhanceMode === 'bw'
        ? 'grayscale(100%) contrast(1.45) brightness(1.08)'
        : 'none';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Crop and Enhance ID Card"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <div className="flex items-center gap-2">
            <Crop className="h-4 w-4 text-indigo-400" />
            <h3 className="text-sm font-bold text-white">
              Crop &amp; Enhance — {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/60 px-5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRotation90((r) => (r + 90) % 360)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200 hover:bg-slate-700"
            >
              <RotateCw className="h-3.5 w-3.5" />
              Rotate 90&deg;
            </button>

            <button
              type="button"
              onClick={async () => {
                const rect = await detectCardCropRect(imageSrc).catch(() => null);
                if (rect) {
                  setCropRect({ x: rect.x, y: rect.y, w: rect.w, h: rect.h });
                  setAutoDetected(Boolean(rect.detected));
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-700/60 bg-emerald-950/60 px-2.5 py-1.5 font-semibold text-emerald-300 hover:bg-emerald-900/60"
            >
              <Wand2 className="h-3.5 w-3.5" />
              {autoDetected ? 'Auto-Detected' : 'Auto-Crop Card'}
            </button>

            <button
              type="button"
              onClick={snapNicRatio}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-semibold text-indigo-300 hover:bg-slate-700"
            >
              <Crop className="h-3.5 w-3.5" />
              NIC Ratio (85.6:54)
            </button>

            <button
              type="button"
              onClick={() => {
                setRotation90(0);
                setFineAngle(0);
                setEnhanceMode('none');
                setCropRect({ x: 0, y: 0, w: 1, h: 1 });
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-300 hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Full Image
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            {[
              { id: 'none', label: 'Original' },
              { id: 'bright', label: 'Enhance' },
              { id: 'bw', label: 'B&W Scan' },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setEnhanceMode(mode.id)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold transition ${
                  enhanceMode === mode.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Crop Stage */}
        <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-950 p-6">
          <div
            ref={containerRef}
            className="relative inline-block select-none overflow-hidden rounded-lg bg-white shadow-lg"
          >
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Crop target"
              style={{
                transform: `rotate(${rotation90 + fineAngle}deg)`,
                filter: previewFilter,
              }}
              className="block max-h-[52vh] max-w-full object-contain"
              draggable={false}
            />

            {/* Crop Overlay Box */}
            <div
              onMouseDown={(e) => startDrag('move', e)}
              style={{
                left: `${cropRect.x * 100}%`,
                top: `${cropRect.y * 100}%`,
                width: `${cropRect.w * 100}%`,
                height: `${cropRect.h * 100}%`,
                boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.58)',
              }}
              className="absolute cursor-move border-2 border-indigo-400"
            >
              <div
                onMouseDown={(e) => startDrag('nw', e)}
                className="absolute -left-2 -top-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-indigo-600"
              />
              <div
                onMouseDown={(e) => startDrag('se', e)}
                className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-indigo-600"
              />
            </div>
          </div>
        </div>

        {/* Fine Straighten Footer */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 bg-slate-900 px-5 py-3">
          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold text-slate-300">
              Straighten: {fineAngle > 0 ? `+${fineAngle}` : fineAngle}&deg;
            </span>
            <input
              type="range"
              min={-15}
              max={15}
              step={0.5}
              value={fineAngle}
              onChange={(e) => setFineAngle(Number(e.target.value))}
              className="w-36 accent-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApplyCrop}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
            >
              <Check className="h-4 w-4" />
              Apply Crop
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
