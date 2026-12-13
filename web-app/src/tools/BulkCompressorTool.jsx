import {
  Download,
  Eraser,
  FileArchive,
  FileText,
  FileUp,
  Image as ImageIcon,
  Loader2,
  Minimize2,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import FeedbackBanner from '../components/FeedbackBanner';
import RibbonButton from '../components/RibbonButton';
import { downloadBlob } from '../utils/browserFileActions';
import {
  compressImageToTarget,
  compressPdfToTarget,
  formatBytes,
} from '../utils/fileCompressor';
import { buildZipBlob } from '../utils/zipBuilder';

const TARGET_PRESETS = [
  { id: '500kb', label: 'Under 500 KB', bytes: 500 * 1024 },
  { id: '1mb', label: 'Under 1 MB', bytes: 1024 * 1024 },
  { id: '2mb', label: 'Under 2 MB', bytes: 2 * 1024 * 1024 },
  { id: '5mb', label: 'Under 5 MB', bytes: 5 * 1024 * 1024 },
  { id: 'custom', label: 'Custom Limit', bytes: null },
];

let nextQueueId = 1;

function isSupportedFile(file) {
  if (!file) return false;
  return (
    file.type.startsWith('image/') ||
    file.type === 'application/pdf' ||
    file.name.toLowerCase().endsWith('.pdf')
  );
}

export default function BulkCompressorTool() {
  const [items, setItems] = useState([]);
  const [presetId, setPresetId] = useState('2mb');
  const [customValue, setCustomValue] = useState(2);
  const [customUnit, setCustomUnit] = useState('MB'); // 'KB' | 'MB'
  const [imageFormat, setImageFormat] = useState('auto'); // 'auto' | 'webp' | 'original'
  const [skipIfUnder, setSkipIfUnder] = useState(true);

  const [compressing, setCompressing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const fileInputRef = useRef(null);

  const targetBytes = useMemo(() => {
    const preset = TARGET_PRESETS.find((p) => p.id === presetId);
    if (preset && preset.bytes) return preset.bytes;
    const val = Math.max(50, Number(customValue) || 1);
    return customUnit === 'KB' ? val * 1024 : val * 1024 * 1024;
  }, [presetId, customValue, customUnit]);

  const targetLabel = useMemo(() => formatBytes(targetBytes), [targetBytes]);

  const compressBatch = useCallback(
    async (entriesToProcess, limitBytes, imgFmt, skipUnder) => {
      if (entriesToProcess.length === 0) return;
      setCompressing(true);
      setFeedback(null);

      for (const entry of entriesToProcess) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === entry.id
              ? { ...it, status: 'compressing', progressText: 'Starting...', error: null }
              : it
          )
        );

        try {
          const isPdf =
            entry.file.type === 'application/pdf' ||
            entry.file.name.toLowerCase().endsWith('.pdf');

          const result = isPdf
            ? await compressPdfToTarget(entry.file, limitBytes, {
                skipIfUnder: skipUnder,
                onProgress: (text) => {
                  setItems((prev) =>
                    prev.map((it) =>
                      it.id === entry.id ? { ...it, progressText: text } : it
                    )
                  );
                },
              })
            : await compressImageToTarget(entry.file, limitBytes, {
                outputFormat: imgFmt,
                skipIfUnder: skipUnder,
              });

          setItems((prev) =>
            prev.map((it) =>
              it.id === entry.id
                ? {
                    ...it,
                    status: 'done',
                    progressText: '',
                    resultBytes: result.bytes,
                    resultBlob: result.blob,
                    outputName: result.outputName,
                    compressedSize: result.bytes.length,
                    skipped: result.skipped,
                  }
                : it
            )
          );
        } catch (error) {
          setItems((prev) =>
            prev.map((it) =>
              it.id === entry.id
                ? {
                    ...it,
                    status: 'error',
                    progressText: '',
                    error:
                      error instanceof Error ? error.message : 'Compression failed',
                  }
                : it
            )
          );
        }
      }

      setCompressing(false);
    },
    []
  );

  const handleAddFiles = useCallback(
    (fileList) => {
      const validFiles = Array.from(fileList || []).filter(isSupportedFile);
      if (validFiles.length === 0) {
        setFeedback({
          type: 'error',
          message: 'Please select JPG, PNG, WebP images or PDF files.',
        });
        return;
      }

      const newEntries = validFiles.map((file) => {
        const isPdf =
          file.type === 'application/pdf' ||
          file.name.toLowerCase().endsWith('.pdf');
        return {
          id: `comp-${nextQueueId++}`,
          file,
          name: file.name,
          kind: isPdf ? 'pdf' : 'image',
          originalSize: file.size,
          compressedSize: null,
          resultBytes: null,
          resultBlob: null,
          outputName: file.name,
          status: 'pending',
          progressText: '',
          skipped: false,
          error: null,
        };
      });

      setItems((prev) => [...prev, ...newEntries]);
      compressBatch(newEntries, targetBytes, imageFormat, skipIfUnder);
    },
    [compressBatch, targetBytes, imageFormat, skipIfUnder]
  );

  const handleRecompressAll = () => {
    if (items.length === 0 || compressing) return;
    compressBatch(items, targetBytes, imageFormat, skipIfUnder);
  };

  const handleSelectPreset = (preset) => {
    setPresetId(preset.id);
    if (preset.bytes && items.length > 0 && !compressing) {
      compressBatch(items, preset.bytes, imageFormat, skipIfUnder);
    }
  };

  const handleRemove = (id) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleClearAll = () => {
    setItems([]);
    setFeedback(null);
  };

  const completedItems = useMemo(
    () => items.filter((it) => it.status === 'done' && it.resultBlob),
    [items]
  );

  const totals = useMemo(() => {
    let orig = 0;
    let comp = 0;
    for (const it of completedItems) {
      orig += it.originalSize;
      comp += it.compressedSize || it.originalSize;
    }
    const savedPct = orig > 0 ? Math.max(0, Math.round(((orig - comp) / orig) * 100)) : 0;
    return { orig, comp, savedPct };
  }, [completedItems]);

  const handleDownloadZip = () => {
    if (completedItems.length === 0) return;
    const usedNames = new Set();
    const entries = completedItems.map((it) => {
      let name = it.outputName || it.name;
      if (usedNames.has(name)) {
        const dot = name.lastIndexOf('.');
        const base = dot > 0 ? name.slice(0, dot) : name;
        const ext = dot > 0 ? name.slice(dot) : '';
        let n = 2;
        while (usedNames.has(`${base}-${n}${ext}`)) n += 1;
        name = `${base}-${n}${ext}`;
      }
      usedNames.add(name);
      return { name, bytes: it.resultBytes };
    });

    const zipBlob = buildZipBlob(entries);
    downloadBlob(zipBlob, `ShopToolsHub-Compressed-${targetLabel.replace(/\s+/g, '')}.zip`);
  };

  const handleDownloadAllIndividually = async () => {
    for (const it of completedItems) {
      downloadBlob(it.resultBlob, it.outputName);
      await new Promise((r) => setTimeout(r, 120));
    }
  };

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Unified Action Ribbon Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              handleAddFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <RibbonButton
            icon={FileUp}
            label="Add Files"
            accent="text-indigo-600 dark:text-indigo-400"
            onClick={() => fileInputRef.current?.click()}
            title="Add PDFs or JPG/PNG/WebP images"
          />

          <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={Minimize2}
            label="<= 500 KB"
            active={presetId === '500kb'}
            onClick={() => handleSelectPreset(TARGET_PRESETS[0])}
            title="Compress under 500 KB"
          />
          <RibbonButton
            icon={Minimize2}
            label="<= 1 MB"
            active={presetId === '1mb'}
            onClick={() => handleSelectPreset(TARGET_PRESETS[1])}
            title="Compress under 1 MB"
          />
          <RibbonButton
            icon={Minimize2}
            label="<= 2 MB"
            active={presetId === '2mb'}
            onClick={() => handleSelectPreset(TARGET_PRESETS[2])}
            title="Compress under 2 MB"
          />
          <RibbonButton
            icon={Minimize2}
            label="<= 5 MB"
            active={presetId === '5mb'}
            onClick={() => handleSelectPreset(TARGET_PRESETS[3])}
            title="Compress under 5 MB"
          />
          <RibbonButton
            icon={SlidersHorizontal}
            label="Custom"
            active={presetId === 'custom'}
            onClick={() => setPresetId('custom')}
            title="Set custom file size target in sidebar"
          />

          <div className="mx-0.5 h-8 w-px bg-slate-200 dark:bg-slate-700" />

          <RibbonButton
            icon={RefreshCw}
            label="Re-Run"
            disabled={items.length === 0 || compressing}
            spinning={compressing}
            onClick={handleRecompressAll}
            title="Re-compress all queued files with current settings"
          />
          <RibbonButton
            icon={Download}
            label="Save Each"
            disabled={completedItems.length === 0 || compressing}
            onClick={handleDownloadAllIndividually}
            title="Download compressed files individually"
          />
          <RibbonButton
            icon={Eraser}
            label="Clear"
            accent="text-rose-600 dark:text-rose-400"
            disabled={items.length === 0 || compressing}
            onClick={handleClearAll}
            title="Clear all files from queue"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {completedItems.length > 0
              ? `${completedItems.length} Done · -${totals.savedPct}%`
              : `${items.length} File${items.length === 1 ? '' : 's'} · <= ${targetLabel}`}
          </span>
          <button
            type="button"
            disabled={completedItems.length === 0 || compressing}
            onClick={handleDownloadZip}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {compressing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileArchive className="h-4 w-4" />
            )}
            Download ZIP
          </button>
        </div>
      </div>

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left Settings Sidebar */}
        <aside className="space-y-4 overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-3">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
            <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Compression Settings
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {TARGET_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`cursor-pointer rounded-md border px-2.5 py-2 text-left transition ${
                  preset.id === 'custom' ? 'col-span-2' : ''
                } ${
                  presetId === preset.id
                    ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-600 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-100'
                    : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950/50 dark:text-slate-300'
                }`}
              >
                <div className="text-xs font-bold">{preset.label}</div>
              </button>
            ))}
          </div>

          {presetId === 'custom' && (
            <div className="grid grid-cols-2 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Max Size
                </label>
                <input
                  type="number"
                  min={50}
                  max={5000}
                  value={customValue}
                  onChange={(e) => setCustomValue(Number(e.target.value))}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Unit
                </label>
                <select
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="MB">MB</option>
                  <option value="KB">KB</option>
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Image Output Format
            </label>
            <select
              value={imageFormat}
              onChange={(e) => setImageFormat(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="auto">Auto (JPG — Best for Upload Limits)</option>
              <option value="webp">WebP (Smallest File Size)</option>
              <option value="original">Keep Original Format</option>
            </select>
          </div>

          <label className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <input
              type="checkbox"
              checked={skipIfUnder}
              onChange={(e) => setSkipIfUnder(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-indigo-600"
            />
            <span>
              <strong className="block text-slate-800 dark:text-slate-200">
                Keep files already under {targetLabel}
              </strong>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Avoids unnecessary re-compression when a file already meets the upload limit.
              </span>
            </span>
          </label>

          {completedItems.length > 0 && (
            <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="rounded-md bg-emerald-50 p-3 text-xs text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                <div className="font-bold tabular-nums">
                  Saved {totals.savedPct}% overall
                </div>
                <div className="mt-0.5 text-[11px] tabular-nums">
                  {formatBytes(totals.orig)} &rarr; {formatBytes(totals.comp)} ({completedItems.length} file{completedItems.length === 1 ? '' : 's'})
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Right Dropzone & File Results */}
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (e.dataTransfer?.files?.length) {
              handleAddFiles(e.dataTransfer.files);
            }
          }}
          className={`flex min-h-0 flex-col overflow-y-auto rounded-lg border bg-white p-4 transition dark:bg-slate-900 lg:col-span-9 ${
            dragActive
              ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          {items.length === 0 ? (
            <div className="flex flex-1 min-h-80 flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50/60 p-8 text-center dark:border-slate-700 dark:bg-slate-950/40">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-lg bg-amber-50 text-amber-600 ring-1 ring-amber-100 dark:bg-amber-950/60 dark:text-amber-400 dark:ring-amber-900">
                <Minimize2 className="h-7 w-7" />
              </div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                Drop PDFs &amp; Photos to Compress Under {targetLabel}
              </h3>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Select multiple JPG, PNG, WebP, or PDF documents at once. Each file is automatically scaled and optimized to stay under your selected upload limit.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <FileUp className="h-4 w-4" />
                Choose Files
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Files ({items.length}) &middot; Target &le; {targetLabel}
                </span>
                <button
                  type="button"
                  disabled={compressing}
                  onClick={handleClearAll}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear All
                </button>
              </div>

              <div className="space-y-2">
                {items.map((item) => {
                  const underTarget =
                    item.compressedSize !== null && item.compressedSize <= targetBytes;
                  const savedPct =
                    item.compressedSize !== null && item.originalSize > 0
                      ? Math.round(
                          ((item.originalSize - item.compressedSize) / item.originalSize) *
                            100
                        )
                      : 0;

                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
                            item.kind === 'pdf'
                              ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                              : 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                          }`}
                        >
                          {item.kind === 'pdf' ? (
                            <FileText className="h-4 w-4" />
                          ) : (
                            <ImageIcon className="h-4 w-4" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                            {item.outputName || item.name}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                            <span>{formatBytes(item.originalSize)}</span>
                            {item.status === 'compressing' && (
                              <span className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                {item.progressText || 'Compressing...'}
                              </span>
                            )}
                            {item.status === 'done' && (
                              <>
                                <span>&rarr;</span>
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {formatBytes(item.compressedSize)}
                                </span>
                                {savedPct > 0 && (
                                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                    -{savedPct}%
                                  </span>
                                )}
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    underTarget
                                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-900'
                                      : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300'
                                  }`}
                                >
                                  {item.skipped
                                    ? `Already <= ${targetLabel}`
                                    : underTarget
                                      ? `<= ${targetLabel}`
                                      : `Best effort (${formatBytes(item.compressedSize)})`}
                                </span>
                              </>
                            )}
                            {item.status === 'error' && (
                              <span className="font-semibold text-rose-600">
                                {item.error}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {item.status === 'done' && item.resultBlob && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadBlob(item.resultBlob, item.outputName)
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Save
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemove(item.id)}
                          className="cursor-pointer rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          title="Remove"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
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
