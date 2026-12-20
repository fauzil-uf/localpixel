import * as pdfjsLib from 'pdfjs-dist';
// @ts-expect-error pdfjs-dist worker module does not ship separate d.ts declarations
import * as pdfjsWorker from 'pdfjs-dist/build/pdf.worker.mjs';

let configured = false;

export function ensurePdfJsWorker(): void {
  if (configured) return;
  (globalThis as Record<string, unknown>).pdfjsWorker = pdfjsWorker;
  configured = true;
}

export async function getPdfInfo(
  buffer: ArrayBuffer,
): Promise<{ pageCount: number; thumbnailUrl?: string }> {
  ensurePdfJsWorker();
  const data = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data });
  const doc = await loadingTask.promise;

  try {
    const pageCount = doc.numPages;
    let thumbnailUrl: string | undefined;

    if (pageCount > 0) {
      const page = await doc.getPage(1);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(1, 140 / Math.max(baseViewport.width, baseViewport.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        thumbnailUrl = canvas.toDataURL('image/jpeg', 0.72);
      }
      page.cleanup();
    }

    return { pageCount, thumbnailUrl };
  } finally {
    await doc.cleanup();
    await loadingTask.destroy();
  }
}

export async function renderPdfPageToCanvas(
  buffer: ArrayBuffer,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale = 1.25,
): Promise<{ width: number; height: number }> {
  ensurePdfJsWorker();
  const data = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data });
  const doc = await loadingTask.promise;
  try {
    const safePage = Math.min(Math.max(1, pageNumber), doc.numPages);
    const page = await doc.getPage(safePage);
    const viewport = page.getViewport({ scale });
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    page.cleanup();
    return { width: canvas.width, height: canvas.height };
  } finally {
    await doc.cleanup();
    await loadingTask.destroy();
  }
}

export async function renderPdfAllThumbnails(
  buffer: ArrayBuffer,
  maxThumbEdge = 220,
): Promise<Array<{ pageIndex: number; dataUrl: string; width: number; height: number }>> {
  ensurePdfJsWorker();
  const data = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data });
  const doc = await loadingTask.promise;
  const results: Array<{ pageIndex: number; dataUrl: string; width: number; height: number }> = [];

  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(1, maxThumbEdge / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        results.push({
          pageIndex: p - 1,
          dataUrl: canvas.toDataURL('image/jpeg', 0.72),
          width: base.width,
          height: base.height,
        });
      }
      page.cleanup();
    }
    return results;
  } finally {
    await doc.cleanup();
    await loadingTask.destroy();
  }
}

export async function renderPdfPageToBlob(
  doc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  format: 'png' | 'jpeg' | 'webp',
  scale: number,
  quality = 0.9,
): Promise<{ blob: Blob; width: number; height: number }> {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  page.cleanup();

  const mime =
    format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode rendered page'))),
      mime,
      format === 'png' ? undefined : quality,
    );
  });

  canvas.width = 0;
  canvas.height = 0;
  return { blob, width: Math.round(viewport.width), height: Math.round(viewport.height) };
}

export async function openPdfDocument(
  buffer: ArrayBuffer,
): Promise<{ doc: pdfjsLib.PDFDocumentProxy; dispose: () => Promise<void> }> {
  ensurePdfJsWorker();
  const data = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data });
  const doc = await loadingTask.promise;
  return {
    doc,
    dispose: async () => {
      await doc.cleanup();
      await loadingTask.destroy();
    },
  };
}
