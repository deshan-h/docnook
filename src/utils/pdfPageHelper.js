import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

/**
 * Loads a PDF file buffer via pdfjs-dist and renders every page to a JPEG data URL.
 */
export async function renderPdfToPageImages(pdfBytes, { targetWidth = 420, quality = 0.85, maxPages = 150 } = {}) {
  const loadingTask = getDocument({ data: new Uint8Array(pdfBytes) });
  const pdfDoc = await loadingTask.promise;

  try {
    const count = Math.min(pdfDoc.numPages, maxPages);
    const pages = [];

    for (let pageNumber = 1; pageNumber <= count; pageNumber += 1) {
      const page = await pdfDoc.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = targetWidth / Math.max(1, baseViewport.width);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      pages.push({
        pageNumber,
        dataUrl: canvas.toDataURL('image/jpeg', quality),
        widthPt: baseViewport.width,
        heightPt: baseViewport.height,
      });
    }

    return {
      totalPages: pdfDoc.numPages,
      pages,
    };
  } finally {
    await pdfDoc.destroy().catch(() => {});
  }
}
