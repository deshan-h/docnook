export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadPdfBytes(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  downloadBlob(blob, filename);
}

/**
 * Builds a clean download filename ending with `-DocNook.<ext>`
 * while keeping the user's original file name first.
 */
export function buildDocNookFilename(
  rawBase,
  suffix = '',
  ext = 'pdf',
  fallbackBase = 'Document'
) {
  const withoutExt = String(rawBase || '')
    .replace(/\.[a-z0-9]{1,8}$/i, '')
    .replace(/-?docnook$/i, '')
    .trim();
  const cleanBase =
    withoutExt
      .replace(/[<>:"/\\|?*]+/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || fallbackBase;
  const cleanSuffix = suffix
    ? `-${String(suffix).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-|-$/g, '')}`
    : '';
  const cleanExt = String(ext || 'pdf').replace(/^\./, '');
  return `${cleanBase}${cleanSuffix}-DocNook.${cleanExt}`;
}

export function base64ToBlob(base64, mimeType = 'image/png') {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function printPdfBytesInBrowser(bytes) {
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
