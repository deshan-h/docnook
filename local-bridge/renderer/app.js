import * as pdfjsLib from '../node_modules/pdfjs-dist/build/pdf.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  '../node_modules/pdfjs-dist/build/pdf.worker.min.mjs';

const state = {
  doc: null, // { filePath, fileName, fileType, mimeType, bytes, source }
  pdfProxy: null,
  numPages: 0,
  currentPage: 1,
  zoom: 1,
  imageRotation: 0,
  imageObjectUrl: null,
  handlingMode: 'size',
  previewDoc: null,
  previewNumPages: 1,
  previewPage: 1,
  previewTimer: null,
  printing: false,
  pendingManualDuplex: null, // { backPdfBase64, fileName, printer, copies, monochrome }
};

const els = {
  btnOpenFile: document.getElementById('btn-open-file'),
  btnEmptyOpen: document.getElementById('btn-empty-open'),
  btnOpenPrintDialog: document.getElementById('btn-open-print-dialog'),
  docControls: document.getElementById('doc-controls'),
  pdfPageControls: document.getElementById('pdf-page-controls'),
  btnPrevPage: document.getElementById('btn-prev-page'),
  btnNextPage: document.getElementById('btn-next-page'),
  pageIndicator: document.getElementById('page-indicator'),
  btnZoomOut: document.getElementById('btn-zoom-out'),
  btnZoomIn: document.getElementById('btn-zoom-in'),
  btnZoomReset: document.getElementById('btn-zoom-reset'),
  zoomIndicator: document.getElementById('zoom-indicator'),
  btnRotateImg: document.getElementById('btn-rotate-img'),
  filePill: document.getElementById('file-pill'),
  statusBanner: document.getElementById('status-banner'),
  statusMessage: document.getElementById('status-message'),
  btnDismissStatus: document.getElementById('btn-dismiss-status'),
  thumbnailsRail: document.getElementById('thumbnails-rail'),
  thumbnailsList: document.getElementById('thumbnails-list'),
  dropStage: document.getElementById('drop-stage'),
  emptyState: document.getElementById('empty-state'),
  pdfPagesContainer: document.getElementById('pdf-pages-container'),
  imageStageContainer: document.getElementById('image-stage-container'),
  imagePreview: document.getElementById('image-preview'),

  // Print Modal
  printModal: document.getElementById('print-modal'),
  btnClosePrint: document.getElementById('btn-close-print'),
  btnPrintCancel: document.getElementById('btn-print-cancel'),
  btnPrintSubmit: document.getElementById('btn-print-submit'),
  printerSelect: document.getElementById('printer-select'),
  btnPrinterProperties: document.getElementById('btn-printer-properties'),
  btnRefreshPrinters: document.getElementById('btn-refresh-printers'),
  inputCopies: document.getElementById('input-copies'),
  inputMonochrome: document.getElementById('input-monochrome'),
  inputPagesRange: document.getElementById('input-pages-range'),
  selectSubset: document.getElementById('select-subset'),
  inputReversePages: document.getElementById('input-reverse-pages'),
  inputCustomScale: document.getElementById('input-custom-scale'),
  inputChoosePaperByPdf: document.getElementById('input-choose-paper-by-pdf'),
  inputPosterScale: document.getElementById('input-poster-scale'),
  inputPosterOverlap: document.getElementById('input-poster-overlap'),
  inputPosterCutmarks: document.getElementById('input-poster-cutmarks'),
  selectMultipleCount: document.getElementById('select-multiple-count'),
  selectMultipleOrder: document.getElementById('select-multiple-order'),
  multipleCustomGrid: document.getElementById('multiple-custom-grid'),
  inputMultipleCols: document.getElementById('input-multiple-cols'),
  inputMultipleRows: document.getElementById('input-multiple-rows'),
  inputMultipleBorder: document.getElementById('input-multiple-border'),
  selectBookletSubset: document.getElementById('select-booklet-subset'),
  selectBookletBinding: document.getElementById('select-booklet-binding'),
  inputDuplexEnabled: document.getElementById('input-duplex-enabled'),
  duplexOptions: document.getElementById('duplex-options'),
  selectDuplexMode: document.getElementById('select-duplex-mode'),
  selectPaperSize: document.getElementById('select-paper-size'),
  manualDuplexBox: document.getElementById('manual-duplex-box'),
  btnPrintManualBacks: document.getElementById('btn-print-manual-backs'),
  btnCancelManualDuplex: document.getElementById('btn-cancel-manual-duplex'),
  previewScaleLabel: document.getElementById('preview-scale-label'),
  previewPaperLabel: document.getElementById('preview-paper-label'),
  previewCanvas: document.getElementById('preview-canvas'),
  btnPreviewPrev: document.getElementById('btn-preview-prev'),
  btnPreviewNext: document.getElementById('btn-preview-next'),
  previewSlider: document.getElementById('preview-slider'),
  previewPageLabel: document.getElementById('preview-page-label'),
};

function showStatus(message, isError = false) {
  els.statusMessage.textContent = message;
  els.statusBanner.classList.toggle('error', isError);
  els.statusBanner.hidden = false;
}

function hideStatus() {
  els.statusBanner.hidden = true;
}

async function refreshPrinters() {
  try {
    const { printers, defaultPrinter } = await window.desktopApi.getPrinters();
    const prev = els.printerSelect.value;
    els.printerSelect.innerHTML = '';

    if (!printers || printers.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Default System Printer';
      els.printerSelect.appendChild(opt);
      return;
    }

    for (const p of printers) {
      const name = p.name || p.deviceId;
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name === defaultPrinter ? `${name} (Default)` : name;
      els.printerSelect.appendChild(opt);
    }

    if (prev && printers.some((p) => (p.name || p.deviceId) === prev)) {
      els.printerSelect.value = prev;
    } else if (defaultPrinter) {
      els.printerSelect.value = defaultPrinter;
    }
  } catch (error) {
    showStatus(`Unable to load printers: ${error.message}`, true);
  }
}

function cleanupCurrentDocument() {
  if (state.pdfProxy) {
    state.pdfProxy.destroy().catch(() => {});
    state.pdfProxy = null;
  }
  if (state.imageObjectUrl) {
    URL.revokeObjectURL(state.imageObjectUrl);
    state.imageObjectUrl = null;
  }
  els.pdfPagesContainer.innerHTML = '';
  els.thumbnailsList.innerHTML = '';
}

function updateToolbarControls() {
  const hasDoc = Boolean(state.doc);
  els.docControls.hidden = !hasDoc;
  els.filePill.hidden = !hasDoc;
  els.btnOpenPrintDialog.disabled = !hasDoc;

  if (!hasDoc) return;

  els.filePill.textContent = state.doc.fileName;
  const isPdf = state.doc.fileType === 'pdf';
  els.pdfPageControls.hidden = !isPdf;
  els.thumbnailsRail.hidden = !isPdf;
  els.btnRotateImg.hidden = isPdf;

  els.zoomIndicator.textContent = `${Math.round(state.zoom * 100)}%`;

  if (isPdf) {
    els.pageIndicator.textContent = `${state.currentPage} / ${state.numPages}`;
    els.btnPrevPage.disabled = state.currentPage <= 1;
    els.btnNextPage.disabled = state.currentPage >= state.numPages;
  }
}

async function renderPdfPages() {
  if (!state.pdfProxy) return;

  els.pdfPagesContainer.innerHTML = '';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = 1.2 * state.zoom;

  for (let pageNum = 1; pageNum <= state.numPages; pageNum += 1) {
    const page = await state.pdfProxy.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const renderViewport = page.getViewport({ scale: scale * dpr });

    const wrap = document.createElement('div');
    wrap.className = 'pdf-page-wrap';
    wrap.id = `desktop-pdf-page-${pageNum}`;

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(renderViewport.width);
    canvas.height = Math.floor(renderViewport.height);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;

    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;

    const label = document.createElement('span');
    label.className = 'pdf-page-label';
    label.textContent = `Page ${pageNum} of ${state.numPages}`;

    wrap.appendChild(canvas);
    wrap.appendChild(label);
    els.pdfPagesContainer.appendChild(wrap);
  }
}

async function renderPdfThumbnails() {
  if (!state.pdfProxy) return;
  els.thumbnailsList.innerHTML = '';

  for (let pageNum = 1; pageNum <= state.numPages; pageNum += 1) {
    const page = await state.pdfProxy.getPage(pageNum);
    const viewport = page.getViewport({ scale: 0.22 });

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `thumb-item ${pageNum === state.currentPage ? 'active' : ''}`;
    btn.dataset.page = String(pageNum);

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);

    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;

    const caption = document.createElement('span');
    caption.textContent = `Page ${pageNum}`;

    btn.appendChild(canvas);
    btn.appendChild(caption);
    btn.addEventListener('click', () => jumpToPdfPage(pageNum));
    els.thumbnailsList.appendChild(btn);
  }
}

function jumpToPdfPage(pageNum) {
  state.currentPage = Math.max(1, Math.min(state.numPages, pageNum));
  updateToolbarControls();

  for (const item of els.thumbnailsList.querySelectorAll('.thumb-item')) {
    item.classList.toggle('active', Number(item.dataset.page) === state.currentPage);
  }

  const target = document.getElementById(`desktop-pdf-page-${state.currentPage}`);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function updateImageTransform() {
  els.imagePreview.style.transform = `scale(${state.zoom}) rotate(${state.imageRotation}deg)`;
}

async function loadDocument(payload) {
  cleanupCurrentDocument();
  hideStatus();

  const bytes =
    payload.bytes instanceof Uint8Array
      ? payload.bytes
      : new Uint8Array(payload.bytes);

  state.doc = {
    filePath: payload.filePath,
    fileName: payload.fileName,
    fileType: payload.fileType,
    mimeType: payload.mimeType,
    bytes,
    source: payload.source || 'desktop-app',
  };
  state.zoom = 1;
  state.imageRotation = 0;
  state.currentPage = 1;
  state.numPages = 1;

  els.emptyState.hidden = true;

  if (payload.fileType === 'pdf') {
    els.imageStageContainer.hidden = true;
    els.pdfPagesContainer.hidden = false;

    const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
    state.pdfProxy = await loadingTask.promise;
    state.numPages = state.pdfProxy.numPages;

    updateToolbarControls();
    await Promise.all([renderPdfPages(), renderPdfThumbnails()]);
  } else {
    els.pdfPagesContainer.hidden = true;
    els.imageStageContainer.hidden = false;

    const blob = new Blob([bytes], { type: payload.mimeType || 'image/png' });
    state.imageObjectUrl = URL.createObjectURL(blob);
    els.imagePreview.src = state.imageObjectUrl;
    updateImageTransform();
    updateToolbarControls();
  }
}

async function imageElementToNormalizedPngBase64(imgEl, rotationDeg) {
  const naturalW = imgEl.naturalWidth || imgEl.width;
  const naturalH = imgEl.naturalHeight || imgEl.height;
  const swapDims = rotationDeg % 180 !== 0;

  const canvas = document.createElement('canvas');
  canvas.width = swapDims ? naturalH : naturalW;
  canvas.height = swapDims ? naturalW : naturalH;

  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  ctx.drawImage(imgEl, -naturalW / 2, -naturalH / 2, naturalW, naturalH);

  return canvas.toDataURL('image/png');
}

function collectPrintOptions() {
  const pagesMode =
    document.querySelector('input[name="pagesMode"]:checked')?.value || 'all';
  const scaleMode =
    document.querySelector('input[name="scaleMode"]:checked')?.value || 'fit';
  const orientation =
    document.querySelector('input[name="orientation"]:checked')?.value || 'auto';
  const duplexFlip =
    document.querySelector('input[name="duplexFlip"]:checked')?.value || 'long';

  return {
    printer: els.printerSelect.value,
    copies: Math.max(1, Number(els.inputCopies.value) || 1),
    monochrome: els.inputMonochrome.checked,
    pagesMode,
    currentPage: state.currentPage,
    pagesRange: els.inputPagesRange.value.trim(),
    subset: els.selectSubset.value,
    reversePages: els.inputReversePages.checked,
    handlingMode: state.handlingMode,
    scaleMode,
    customScale: Number(els.inputCustomScale.value) || 100,
    choosePaperByPdfSize: els.inputChoosePaperByPdf.checked,
    posterScale: Number(els.inputPosterScale.value) || 150,
    posterOverlapMm: Number(els.inputPosterOverlap.value) || 0,
    posterCutMarks: els.inputPosterCutmarks.checked,
    multiplePerSheet:
      els.selectMultipleCount.value === 'custom'
        ? 'custom'
        : Number(els.selectMultipleCount.value) || 4,
    multipleCols: Number(els.inputMultipleCols.value) || 2,
    multipleRows: Number(els.inputMultipleRows.value) || 2,
    multipleOrder: els.selectMultipleOrder.value,
    multipleBorder: els.inputMultipleBorder.checked,
    bookletSubset: els.selectBookletSubset.value,
    bookletBinding: els.selectBookletBinding.value,
    duplexEnabled: els.inputDuplexEnabled.checked,
    duplexMode: els.selectDuplexMode.value,
    duplexFlip,
    orientation,
    paperSize: els.selectPaperSize.value,
  };
}

async function renderPreviewPageCanvas(pageNum) {
  if (!state.previewDoc) return;
  const clamped = Math.max(1, Math.min(state.previewNumPages, pageNum));
  state.previewPage = clamped;

  const page = await state.previewDoc.getPage(clamped);
  const baseViewport = page.getViewport({ scale: 1 });
  const targetH = 300;
  const scale = targetH / baseViewport.height;
  const viewport = page.getViewport({ scale });

  const canvas = els.previewCanvas;
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');

  ctx.filter = els.inputMonochrome.checked ? 'grayscale(100%)' : 'none';
  await page.render({ canvasContext: ctx, viewport }).promise;
  ctx.filter = 'none';

  els.previewSlider.max = String(state.previewNumPages);
  els.previewSlider.value = String(clamped);
  els.previewPageLabel.textContent = `Page ${clamped} of ${state.previewNumPages}`;
  els.btnPreviewPrev.disabled = clamped <= 1;
  els.btnPreviewNext.disabled = clamped >= state.previewNumPages;
}

async function refreshPrintPreview() {
  if (!state.doc || els.printModal.hidden) return;

  try {
    const options = collectPrintOptions();
    let pngBase64;
    if (state.doc.fileType === 'image') {
      pngBase64 = await imageElementToNormalizedPngBase64(
        els.imagePreview,
        state.imageRotation
      );
    }

    const res = await window.desktopApi.generatePrintPreview({
      filePath: state.doc.filePath,
      pngBase64,
      fileName: state.doc.fileName,
      fileType: state.doc.fileType,
      options,
    });

    els.previewScaleLabel.textContent = `Scale: ${res.effectiveScalePercent}%`;
    els.previewPaperLabel.textContent = res.paperLabel;

    if (state.previewDoc) {
      state.previewDoc.destroy().catch(() => {});
      state.previewDoc = null;
    }

    const bytes =
      res.pdfBytes instanceof Uint8Array
        ? res.pdfBytes
        : new Uint8Array(res.pdfBytes);
    state.previewDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    state.previewNumPages = state.previewDoc.numPages;
    await renderPreviewPageCanvas(1);
  } catch (error) {
    els.previewScaleLabel.textContent = 'Preview Error';
    els.previewPaperLabel.textContent = error.message;
  }
}

function schedulePreviewRefresh() {
  clearTimeout(state.previewTimer);
  state.previewTimer = setTimeout(refreshPrintPreview, 180);
}

function openPrintDialog() {
  if (!state.doc) return;
  state.pendingManualDuplex = null;
  els.manualDuplexBox.hidden = true;
  els.printModal.hidden = false;
  refreshPrinters();
  refreshPrintPreview();
}

function closePrintDialog() {
  els.printModal.hidden = true;
  clearTimeout(state.previewTimer);
  if (state.previewDoc) {
    state.previewDoc.destroy().catch(() => {});
    state.previewDoc = null;
  }
}

async function handlePrintSubmit() {
  if (!state.doc || state.printing) return;
  state.printing = true;
  els.btnPrintSubmit.disabled = true;
  els.btnPrintSubmit.textContent = 'Printing...';
  hideStatus();

  try {
    const options = collectPrintOptions();
    let pngBase64;
    if (state.doc.fileType === 'image') {
      pngBase64 = await imageElementToNormalizedPngBase64(
        els.imagePreview,
        state.imageRotation
      );
    }

    const result = await window.desktopApi.executePrint({
      ...options,
      filePath: state.doc.filePath,
      pngBase64,
      fileName: state.doc.fileName,
      fileType: state.doc.fileType,
      duplexPhase: 'front',
    });

    if (result.manualDuplexPending && result.backPdfBase64) {
      state.pendingManualDuplex = {
        backPdfBase64: result.backPdfBase64,
        fileName: state.doc.fileName,
        printer: options.printer,
        copies: options.copies,
        monochrome: options.monochrome,
        scaleMode: options.scaleMode,
      };
      els.manualDuplexBox.hidden = false;
      showStatus(
        `Printed Front pages (${result.logEntry.totalPages} pages). Reload paper and click "Print Back Pages".`
      );
    } else {
      closePrintDialog();
      showStatus(
        `Printed "${state.doc.fileName}" to ${result.printer} (${result.logEntry.totalPages} page${result.logEntry.totalPages === 1 ? '' : 's'} synced).`
      );
    }
  } catch (error) {
    showStatus(`Print failed: ${error.message}`, true);
  } finally {
    state.printing = false;
    els.btnPrintSubmit.disabled = false;
    els.btnPrintSubmit.textContent = 'Print';
  }
}

async function handlePrintManualBacks() {
  if (!state.pendingManualDuplex || state.printing) return;
  state.printing = true;
  els.btnPrintManualBacks.disabled = true;
  els.btnPrintManualBacks.textContent = 'Printing Backs...';

  try {
    const pending = state.pendingManualDuplex;
    const result = await window.desktopApi.executePrint({
      pdfBase64Override: pending.backPdfBase64,
      fileName: `${pending.fileName} (Backs)`,
      fileType: 'pdf',
      printer: pending.printer,
      copies: pending.copies,
      monochrome: pending.monochrome,
      scale: 'noscale',
      skipTransform: true,
    });
    state.pendingManualDuplex = null;
    els.manualDuplexBox.hidden = true;
    closePrintDialog();
    showStatus(
      `Printed Back pages (${result.logEntry.totalPages} pages) to ${result.printer}.`
    );
  } catch (error) {
    showStatus(`Back print failed: ${error.message}`, true);
  } finally {
    state.printing = false;
    els.btnPrintManualBacks.disabled = false;
    els.btnPrintManualBacks.textContent = 'Print Back Pages';
  }
}

async function handleOpenFileDialog() {
  try {
    const fileData = await window.desktopApi.openFileDialog();
    if (fileData) {
      await loadDocument({ ...fileData, source: 'desktop-app' });
    }
  } catch (error) {
    showStatus(`Unable to open file: ${error.message}`, true);
  }
}

// Viewer Events
els.btnOpenFile.addEventListener('click', handleOpenFileDialog);
els.btnEmptyOpen.addEventListener('click', handleOpenFileDialog);
els.btnOpenPrintDialog.addEventListener('click', openPrintDialog);
els.btnDismissStatus.addEventListener('click', hideStatus);
els.btnPrevPage.addEventListener('click', () => jumpToPdfPage(state.currentPage - 1));
els.btnNextPage.addEventListener('click', () => jumpToPdfPage(state.currentPage + 1));

els.btnZoomOut.addEventListener('click', async () => {
  state.zoom = Math.max(0.4, Number((state.zoom - 0.15).toFixed(2)));
  updateToolbarControls();
  if (state.doc?.fileType === 'pdf') await renderPdfPages();
  else if (state.doc?.fileType === 'image') updateImageTransform();
});

els.btnZoomIn.addEventListener('click', async () => {
  state.zoom = Math.min(2.4, Number((state.zoom + 0.15).toFixed(2)));
  updateToolbarControls();
  if (state.doc?.fileType === 'pdf') await renderPdfPages();
  else if (state.doc?.fileType === 'image') updateImageTransform();
});

els.btnZoomReset.addEventListener('click', async () => {
  state.zoom = 1;
  updateToolbarControls();
  if (state.doc?.fileType === 'pdf') await renderPdfPages();
  else if (state.doc?.fileType === 'image') updateImageTransform();
});

els.btnRotateImg.addEventListener('click', () => {
  state.imageRotation = (state.imageRotation + 90) % 360;
  updateImageTransform();
});

// Print Dialog Events
els.btnClosePrint.addEventListener('click', closePrintDialog);
els.btnPrintCancel.addEventListener('click', closePrintDialog);
els.btnPrintSubmit.addEventListener('click', handlePrintSubmit);
els.btnPrintManualBacks.addEventListener('click', handlePrintManualBacks);
els.btnCancelManualDuplex.addEventListener('click', () => {
  state.pendingManualDuplex = null;
  els.manualDuplexBox.hidden = true;
  closePrintDialog();
});
els.btnRefreshPrinters.addEventListener('click', refreshPrinters);
els.btnPrinterProperties.addEventListener('click', async () => {
  try {
    await window.desktopApi.openPrinterProperties(els.printerSelect.value);
  } catch (error) {
    showStatus(`Could not open Printer Properties: ${error.message}`, true);
  }
});

// Handling tabs (Size / Poster / Multiple / Booklet)
for (const tab of document.querySelectorAll('.handling-tab')) {
  tab.addEventListener('click', () => {
    state.handlingMode = tab.dataset.handling;
    for (const t of document.querySelectorAll('.handling-tab')) {
      t.classList.toggle('active', t === tab);
    }
    for (const panelId of ['size', 'poster', 'multiple', 'booklet']) {
      document.getElementById(`panel-${panelId}`).hidden =
        panelId !== state.handlingMode;
    }
    schedulePreviewRefresh();
  });
}

// Dynamic option toggles + live preview triggers
for (const radio of document.querySelectorAll('input[name="pagesMode"]')) {
  radio.addEventListener('change', () => {
    els.inputPagesRange.disabled = radio.value !== 'range' || !radio.checked;
    schedulePreviewRefresh();
  });
}

for (const radio of document.querySelectorAll('input[name="scaleMode"]')) {
  radio.addEventListener('change', () => {
    els.inputCustomScale.disabled = radio.value !== 'custom' || !radio.checked;
    schedulePreviewRefresh();
  });
}

els.selectMultipleCount.addEventListener('change', () => {
  els.multipleCustomGrid.hidden = els.selectMultipleCount.value !== 'custom';
  schedulePreviewRefresh();
});

els.inputDuplexEnabled.addEventListener('change', () => {
  els.duplexOptions.hidden = !els.inputDuplexEnabled.checked;
});

for (const el of [
  els.inputMonochrome,
  els.inputPagesRange,
  els.selectSubset,
  els.inputReversePages,
  els.inputCustomScale,
  els.inputChoosePaperByPdf,
  els.inputPosterScale,
  els.inputPosterOverlap,
  els.inputPosterCutmarks,
  els.selectMultipleOrder,
  els.inputMultipleCols,
  els.inputMultipleRows,
  els.inputMultipleBorder,
  els.selectBookletSubset,
  els.selectBookletBinding,
  els.selectPaperSize,
]) {
  el.addEventListener('change', schedulePreviewRefresh);
  el.addEventListener('input', schedulePreviewRefresh);
}

for (const radio of document.querySelectorAll('input[name="orientation"]')) {
  radio.addEventListener('change', schedulePreviewRefresh);
}

els.btnPreviewPrev.addEventListener('click', () =>
  renderPreviewPageCanvas(state.previewPage - 1)
);
els.btnPreviewNext.addEventListener('click', () =>
  renderPreviewPageCanvas(state.previewPage + 1)
);
els.previewSlider.addEventListener('input', () =>
  renderPreviewPageCanvas(Number(els.previewSlider.value))
);

// Keyboard shortcuts (Ctrl+P -> Print, Escape -> Close Print)
window.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
    if (state.doc) {
      event.preventDefault();
      openPrintDialog();
    }
  } else if (event.key === 'Escape' && !els.printModal.hidden) {
    closePrintDialog();
  }
});

// Drag & Drop anywhere on stage
els.dropStage.addEventListener('dragover', (event) => {
  event.preventDefault();
  els.dropStage.classList.add('drag-over');
});

els.dropStage.addEventListener('dragleave', () => {
  els.dropStage.classList.remove('drag-over');
});

els.dropStage.addEventListener('drop', async (event) => {
  event.preventDefault();
  els.dropStage.classList.remove('drag-over');

  const file = event.dataTransfer?.files?.[0];
  if (!file) return;

  try {
    const filePath = window.desktopApi.getPathForFile(file);
    if (filePath) {
      const fileData = await window.desktopApi.readFile(filePath);
      await loadDocument({ ...fileData, source: 'desktop-app' });
    }
  } catch (error) {
    showStatus(`Unable to drop file: ${error.message}`, true);
  }
});

// Subscriptions from Main Process (Web App -> /open-in-app)
window.desktopApi.onOpenDocument(async (payload) => {
  try {
    await loadDocument(payload);
    showStatus(`Opened "${payload.fileName}" in ShopToolsHub Print Studio.`);
  } catch (error) {
    showStatus(`Failed to load document: ${error.message}`, true);
  }
});

// Init
refreshPrinters();
updateToolbarControls();
