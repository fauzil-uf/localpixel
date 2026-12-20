import { ssim } from 'ssim.js';
import type {
  CompressImageRequest,
  ConvertImageRequest,
  ImageFormat,
  ImageWorkerRequest,
  ImageWorkerSuccess,
  ResizeImageRequest,
} from '../workers/image.types';

const PRESET_PARAMS = {
  light: { quality: 86, minSsim: 0.98 },
  balanced: { quality: 75, minSsim: 0.95 },
  strong: { quality: 58, minSsim: 0.92 },
} as const;

function formatToMime(format: ImageFormat): string {
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'avif':
      return 'image/avif';
  }
}

async function decodeToCanvas(
  buffer: ArrayBuffer,
  mime: string,
): Promise<HTMLCanvasElement> {
  const blob = new Blob([buffer], { type: mime });
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D unavailable');
    ctx.drawImage(bitmap, 0, 0);
    return canvas;
  } finally {
    bitmap.close();
  }
}

function resizeCanvas(
  src: HTMLCanvasElement,
  width: number,
  height: number,
): HTMLCanvasElement {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (w === src.width && h === src.height) return src;
  const dst = document.createElement('canvas');
  dst.width = w;
  dst.height = h;
  const ctx = dst.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  return dst;
}

function getSmallImageData(src: HTMLCanvasElement, maxEdge = 384): ImageData | null {
  const longest = Math.max(src.width, src.height);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  const w = Math.max(16, Math.round(src.width * scale));
  const h = Math.max(16, Math.round(src.height * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(src, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  c.width = 0;
  c.height = 0;
  return data;
}

async function encodeCanvas(
  src: HTMLCanvasElement,
  format: ImageFormat,
  quality: number,
  options?: { backgroundHex?: string; reduceColors?: boolean },
): Promise<{ buffer: ArrayBuffer; actualMime: string; actualFormat: ImageFormat }> {
  let workCanvas = src;
  let ownsWork = false;

  if (format === 'jpeg') {
    workCanvas = document.createElement('canvas');
    workCanvas.width = src.width;
    workCanvas.height = src.height;
    ownsWork = true;
    const ctx = workCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    ctx.fillStyle = options?.backgroundHex ?? '#ffffff';
    ctx.fillRect(0, 0, workCanvas.width, workCanvas.height);
    ctx.drawImage(src, 0, 0);
  } else if (format === 'png' && options?.reduceColors) {
    workCanvas = document.createElement('canvas');
    workCanvas.width = src.width;
    workCanvas.height = src.height;
    ownsWork = true;
    const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D unavailable');
    ctx.drawImage(src, 0, 0);
    const imgData = ctx.getImageData(0, 0, workCanvas.width, workCanvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.round(d[i] / 51) * 51;
      d[i + 1] = Math.round(d[i + 1] / 42.5) * 42.5;
      d[i + 2] = Math.round(d[i + 2] / 51) * 51;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const desiredMime = formatToMime(format);
  const q = format === 'png' ? undefined : Math.min(1, Math.max(0.05, quality / 100));

  const blob = await new Promise<Blob>((resolve, reject) => {
    workCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Canvas encode failed'))),
      desiredMime,
      q,
    );
  });

  if (ownsWork) {
    workCanvas.width = 0;
    workCanvas.height = 0;
  }

  const actualMime = blob.type || desiredMime;
  const actualFormat: ImageFormat =
    actualMime === 'image/jpeg'
      ? 'jpeg'
      : actualMime === 'image/webp'
        ? 'webp'
        : actualMime === 'image/avif'
          ? 'avif'
          : 'png';

  return {
    buffer: await blob.arrayBuffer(),
    actualMime,
    actualFormat,
  };
}

async function computeSsimFallback(
  refSmall: ImageData | null,
  buf: ArrayBuffer,
  mime: string,
): Promise<number | null> {
  if (!refSmall) return null;
  try {
    const candCanvas = await decodeToCanvas(buf, mime);
    const candSmall = getSmallImageData(candCanvas, Math.max(refSmall.width, refSmall.height));
    candCanvas.width = 0;
    candCanvas.height = 0;
    if (!candSmall || candSmall.width !== refSmall.width || candSmall.height !== refSmall.height) {
      return null;
    }
    const res = ssim(
      { data: refSmall.data, width: refSmall.width, height: refSmall.height },
      { data: candSmall.data, width: candSmall.width, height: candSmall.height },
    );
    return Number.isFinite(res.mssim) ? res.mssim : null;
  } catch {
    return null;
  }
}

async function fallbackCompress(
  req: CompressImageRequest,
  onProgress?: (p: number) => void,
): Promise<ImageWorkerSuccess> {
  const startTime = performance.now();
  onProgress?.(12);

  const originalBytes = req.buffer.byteLength;
  const originalCopy = req.buffer.slice(0);
  let src = await decodeToCanvas(req.buffer, req.inputMime);
  const originalWidth = src.width;
  const originalHeight = src.height;

  if (req.resizeMaxEdge && Math.max(src.width, src.height) > req.resizeMaxEdge) {
    const scale = req.resizeMaxEdge / Math.max(src.width, src.height);
    const next = resizeCanvas(src, src.width * scale, src.height * scale);
    src.width = 0;
    src.height = 0;
    src = next;
  }

  const outFormat: ImageFormat = req.outputFormat === 'same' ? req.inputFormat : req.outputFormat;
  const refSmall = getSmallImageData(src, 384);

  let bestBuf: ArrayBuffer | null = null;
  let bestMime = formatToMime(outFormat);
  let bestFormat: ImageFormat = outFormat;
  let bestScore: number | null = null;
  let bestQuality: number | null = null;
  let finalWidth = src.width;
  let finalHeight = src.height;
  let scaledToHitTarget = false;

  if (req.mode === 'manual') {
    onProgress?.(60);
    const enc = await encodeCanvas(src, outFormat, req.manualQuality, {
      backgroundHex: req.backgroundHex,
      reduceColors: req.reduceColors,
    });
    bestBuf = enc.buffer;
    bestMime = enc.actualMime;
    bestFormat = enc.actualFormat;
    bestQuality = req.manualQuality;
    if (bestFormat !== 'png') {
      bestScore = await computeSsimFallback(refSmall, bestBuf, bestMime);
    }
  } else if (req.mode === 'target' && req.targetBytes) {
    const target = req.targetBytes;
    const encodeFmt: ImageFormat = outFormat === 'png' ? 'webp' : outFormat;
    let low = 30;
    let high = 95;
    let current = src;

    for (let i = 0; i < 7; i++) {
      const mid = Math.round((low + high) / 2);
      const enc = await encodeCanvas(current, encodeFmt, mid, {
        backgroundHex: req.backgroundHex,
      });
      onProgress?.(25 + (i + 1) * 8);

      if (enc.buffer.byteLength <= target) {
        bestBuf = enc.buffer;
        bestMime = enc.actualMime;
        bestFormat = enc.actualFormat;
        bestQuality = mid;
        low = mid + 1;
        if (enc.buffer.byteLength >= target * 0.88) break;
      } else {
        if (!bestBuf || enc.buffer.byteLength < bestBuf.byteLength) {
          bestBuf = enc.buffer;
          bestMime = enc.actualMime;
          bestFormat = enc.actualFormat;
          bestQuality = mid;
        }
        high = mid - 1;
      }
      if (low > high) break;
    }

    if (bestBuf && bestBuf.byteLength > target) {
      let scale = 0.9;
      for (let step = 0; step < 3; step++) {
        const scaled = resizeCanvas(src, src.width * scale, src.height * scale);
        if (current !== src) {
          current.width = 0;
          current.height = 0;
        }
        current = scaled;
        const enc = await encodeCanvas(current, encodeFmt, 55, {
          backgroundHex: req.backgroundHex,
        });
        bestBuf = enc.buffer;
        bestMime = enc.actualMime;
        bestFormat = enc.actualFormat;
        bestQuality = 55;
        finalWidth = current.width;
        finalHeight = current.height;
        scaledToHitTarget = true;
        if (enc.buffer.byteLength <= target) break;
        scale -= 0.1;
      }
    }

    if (bestBuf && bestFormat !== 'png') {
      const refFinal = getSmallImageData(current, 384);
      bestScore = await computeSsimFallback(refFinal, bestBuf, bestMime);
    }

    if (current !== src) {
      current.width = 0;
      current.height = 0;
    }
  } else {
    const presetCfg = PRESET_PARAMS[req.preset];
    if (outFormat === 'png') {
      onProgress?.(65);
      const enc = await encodeCanvas(src, 'png', 100, {
        reduceColors: req.reduceColors ?? false,
      });
      bestBuf = enc.buffer;
      bestMime = enc.actualMime;
      bestFormat = enc.actualFormat;
      bestScore = req.reduceColors ? null : 1;
    } else {
      let q: number = presetCfg.quality;
      for (let attempt = 0; attempt < 3; attempt++) {
        const enc = await encodeCanvas(src, outFormat, q, {
          backgroundHex: req.backgroundHex,
        });
        onProgress?.(35 + (attempt + 1) * 18);
        const score = await computeSsimFallback(refSmall, enc.buffer, enc.actualMime);
        bestBuf = enc.buffer;
        bestMime = enc.actualMime;
        bestFormat = enc.actualFormat;
        bestScore = score;
        bestQuality = q;
        if (score === null || score >= presetCfg.minSsim || q >= 95) break;
        q = Math.min(95, q + 6);
      }
    }
  }

  src.width = 0;
  src.height = 0;

  if (!bestBuf) throw new Error('Encoding failed');

  const sameFormatAndSize =
    bestFormat === req.inputFormat &&
    finalWidth === originalWidth &&
    finalHeight === originalHeight &&
    req.mode !== 'manual';

  let noSavings = false;
  if (sameFormatAndSize && bestBuf.byteLength >= originalBytes) {
    bestBuf = originalCopy;
    noSavings = true;
    bestScore = 1;
  }

  onProgress?.(100);
  return {
    type: 'result',
    id: req.id,
    buffer: bestBuf,
    mime: bestMime,
    format: bestFormat,
    width: finalWidth,
    height: finalHeight,
    originalWidth,
    originalHeight,
    ssimScore: bestScore,
    qualityUsed: bestQuality,
    noSavings,
    scaledToHitTarget,
    elapsedMs: Math.round(performance.now() - startTime),
  };
}

async function fallbackResize(
  req: ResizeImageRequest,
  onProgress?: (p: number) => void,
): Promise<ImageWorkerSuccess> {
  const startTime = performance.now();
  onProgress?.(20);
  const src = await decodeToCanvas(req.buffer, req.inputMime);
  const originalWidth = src.width;
  const originalHeight = src.height;
  const resized = resizeCanvas(src, req.targetWidth, req.targetHeight);
  onProgress?.(70);
  const outFormat: ImageFormat = req.outputFormat === 'same' ? req.inputFormat : req.outputFormat;
  const enc = await encodeCanvas(resized, outFormat, req.quality, {
    backgroundHex: req.backgroundHex,
  });
  const w = resized.width;
  const h = resized.height;
  if (resized !== src) {
    resized.width = 0;
    resized.height = 0;
  }
  src.width = 0;
  src.height = 0;
  onProgress?.(100);
  return {
    type: 'result',
    id: req.id,
    buffer: enc.buffer,
    mime: enc.actualMime,
    format: enc.actualFormat,
    width: w,
    height: h,
    originalWidth,
    originalHeight,
    ssimScore: null,
    qualityUsed: req.quality,
    noSavings: false,
    elapsedMs: Math.round(performance.now() - startTime),
  };
}

async function fallbackConvert(
  req: ConvertImageRequest,
  onProgress?: (p: number) => void,
): Promise<ImageWorkerSuccess> {
  const startTime = performance.now();
  onProgress?.(25);
  const src = await decodeToCanvas(req.buffer, req.inputMime);
  const w = src.width;
  const h = src.height;
  onProgress?.(65);
  const enc = await encodeCanvas(src, req.outputFormat, req.quality, {
    backgroundHex: req.backgroundHex,
  });
  src.width = 0;
  src.height = 0;
  onProgress?.(100);
  return {
    type: 'result',
    id: req.id,
    buffer: enc.buffer,
    mime: enc.actualMime,
    format: enc.actualFormat,
    width: w,
    height: h,
    originalWidth: w,
    originalHeight: h,
    ssimScore: null,
    qualityUsed: req.quality,
    noSavings: false,
    elapsedMs: Math.round(performance.now() - startTime),
  };
}

export async function processImageInMainThreadFallback(
  req: ImageWorkerRequest,
  onProgress?: (percent: number) => void,
): Promise<ImageWorkerSuccess> {
  if (req.type === 'compress') return fallbackCompress(req, onProgress);
  if (req.type === 'resize') return fallbackResize(req, onProgress);
  return fallbackConvert(req, onProgress);
}
