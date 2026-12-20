import { ssim } from 'ssim.js';
import type {
  CompressImageRequest,
  ConvertImageRequest,
  ImageFormat,
  ImageWorkerRequest,
  ImageWorkerResponse,
  ResizeImageRequest,
} from './image.types';

const PRESET_PARAMS = {
  light: { jpegWebp: 85, avif: 65, minSsim: 0.98 },
  balanced: { jpegWebp: 75, avif: 55, minSsim: 0.95 },
  strong: { jpegWebp: 60, avif: 42, minSsim: 0.92 },
} as const;

const workerScope = self as unknown as {
  postMessage: (msg: ImageWorkerResponse, transfer?: Transferable[]) => void;
};

function post(msg: ImageWorkerResponse, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    workerScope.postMessage(msg, transfer);
  } else {
    workerScope.postMessage(msg);
  }
}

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

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r || 255, g || 255, b || 255];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [
      Number.isFinite(r) ? r : 255,
      Number.isFinite(g) ? g : 255,
      Number.isFinite(b) ? b : 255,
    ];
  }
  return [255, 255, 255];
}

function flattenAlpha(src: ImageData, backgroundHex: string): ImageData {
  const [bgR, bgG, bgB] = parseHexColor(backgroundHex);
  const out = new Uint8ClampedArray(src.data.length);
  const data = src.data;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    if (a >= 0.999) {
      out[i] = data[i];
      out[i + 1] = data[i + 1];
      out[i + 2] = data[i + 2];
      out[i + 3] = 255;
    } else {
      const inv = 1 - a;
      out[i] = Math.round(data[i] * a + bgR * inv);
      out[i + 1] = Math.round(data[i + 1] * a + bgG * inv);
      out[i + 2] = Math.round(data[i + 2] * a + bgB * inv);
      out[i + 3] = 255;
    }
  }
  return new ImageData(out, src.width, src.height);
}

function quantizeColors(src: ImageData): ImageData {
  const out = new Uint8ClampedArray(src.data.length);
  const d = src.data;
  for (let i = 0; i < d.length; i += 4) {
    out[i] = Math.round(d[i] / 51) * 51;
    out[i + 1] = Math.round(d[i + 1] / 42.5) * 42.5;
    out[i + 2] = Math.round(d[i + 2] / 51) * 51;
    out[i + 3] = d[i + 3] < 16 ? 0 : d[i + 3] > 240 ? 255 : Math.round(d[i + 3] / 51) * 51;
  }
  return new ImageData(out, src.width, src.height);
}

async function decodeToImageData(buffer: ArrayBuffer, mime: string): Promise<ImageData> {
  const blob = new Blob([buffer], { type: mime });
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('OffscreenCanvas 2D unavailable');
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

async function resampleImage(
  src: ImageData,
  width: number,
  height: number,
  skipWasm = false,
): Promise<ImageData> {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (w === src.width && h === src.height) return src;

  if (!skipWasm) {
    try {
      const { default: resizeImageData } = await import('@jsquash/resize');
      return await resizeImageData(src, { width: w, height: h, method: 'lanczos3' });
    } catch {
      // Fall through to OffscreenCanvas
    }
  }

  const srcCanvas = new OffscreenCanvas(src.width, src.height);
  const sctx = srcCanvas.getContext('2d');
  if (!sctx) throw new Error('Canvas unavailable');
  sctx.putImageData(src, 0, 0);

  const dstCanvas = new OffscreenCanvas(w, h);
  const dctx = dstCanvas.getContext('2d');
  if (!dctx) throw new Error('Canvas unavailable');
  dctx.imageSmoothingEnabled = true;
  dctx.imageSmoothingQuality = 'high';
  dctx.drawImage(srcCanvas, 0, 0, w, h);
  return dctx.getImageData(0, 0, w, h);
}

async function downscaleForSsim(src: ImageData, maxEdge = 512): Promise<ImageData> {
  const longest = Math.max(src.width, src.height);
  if (longest <= maxEdge) return src;
  const scale = maxEdge / longest;
  const w = Math.max(16, Math.round(src.width * scale));
  const h = Math.max(16, Math.round(src.height * scale));
  const srcCanvas = new OffscreenCanvas(src.width, src.height);
  const sctx = srcCanvas.getContext('2d');
  if (!sctx) return src;
  sctx.putImageData(src, 0, 0);

  const dstCanvas = new OffscreenCanvas(w, h);
  const dctx = dstCanvas.getContext('2d');
  if (!dctx) return src;
  dctx.imageSmoothingEnabled = true;
  dctx.imageSmoothingQuality = 'medium';
  dctx.drawImage(srcCanvas, 0, 0, w, h);
  return dctx.getImageData(0, 0, w, h);
}

async function encodeCanvasFallback(
  imageData: ImageData,
  format: ImageFormat,
  quality: number,
): Promise<ArrayBuffer> {
  const canvas = new OffscreenCanvas(imageData.width, imageData.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('OffscreenCanvas unavailable');
  ctx.putImageData(imageData, 0, 0);
  const mime = formatToMime(format);
  const blob = await canvas.convertToBlob({
    type: mime,
    quality: format === 'png' ? undefined : Math.min(1, Math.max(0.05, quality / 100)),
  });
  return blob.arrayBuffer();
}

async function encodeImage(
  src: ImageData,
  format: ImageFormat,
  quality: number,
  options?: { reduceColors?: boolean; backgroundHex?: string; skipWasm?: boolean },
): Promise<ArrayBuffer> {
  const prepared =
    format === 'jpeg' ? flattenAlpha(src, options?.backgroundHex ?? '#ffffff') : src;

  if (options?.skipWasm) {
    const fallbackSrc =
      format === 'png' && options.reduceColors ? quantizeColors(prepared) : prepared;
    return encodeCanvasFallback(fallbackSrc, format, quality);
  }

  try {
    if (format === 'jpeg') {
      const { encode: encodeJpeg } = await import('@jsquash/jpeg');
      return await encodeJpeg(prepared, { quality });
    }
    if (format === 'webp') {
      const { encode: encodeWebp } = await import('@jsquash/webp');
      return await encodeWebp(prepared, { quality });
    }
    if (format === 'avif') {
      const { encode: encodeAvif } = await import('@jsquash/avif');
      return await encodeAvif(prepared, { quality, speed: 7 });
    }
    const pngInput = options?.reduceColors ? quantizeColors(prepared) : prepared;
    const { encode: encodePng } = await import('@jsquash/png');
    const rawPng = await encodePng(pngInput);
    try {
      const { optimise: optimisePng } = await import('@jsquash/oxipng');
      return await optimisePng(rawPng, { level: 2 });
    } catch {
      return rawPng;
    }
  } catch {
    return encodeCanvasFallback(prepared, format, quality);
  }
}

async function computeSsimScore(
  refSmall: ImageData,
  encodedBuffer: ArrayBuffer,
  mime: string,
): Promise<number | null> {
  try {
    const decoded = await decodeToImageData(encodedBuffer, mime);
    const candSmall = await downscaleForSsim(decoded, 512);
    if (candSmall.width !== refSmall.width || candSmall.height !== refSmall.height) {
      return 1;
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

async function handleCompress(req: CompressImageRequest): Promise<void> {
  const startTime = performance.now();
  post({ type: 'progress', id: req.id, percent: 8 });

  const originalBytes = req.buffer.byteLength;
  const originalCopy = req.buffer.slice(0);
  let src = await decodeToImageData(req.buffer, req.inputMime);
  const originalWidth = src.width;
  const originalHeight = src.height;

  if (originalWidth * originalHeight > 50_000_000) {
    throw new Error('IMAGE_TOO_LARGE_PIXELS');
  }

  post({ type: 'progress', id: req.id, percent: 22 });

  if (req.resizeMaxEdge && Math.max(src.width, src.height) > req.resizeMaxEdge) {
    const scale = req.resizeMaxEdge / Math.max(src.width, src.height);
    src = await resampleImage(src, src.width * scale, src.height * scale, req.skipWasm);
  }

  const outFormat: ImageFormat = req.outputFormat === 'same' ? req.inputFormat : req.outputFormat;
  const outMime = formatToMime(outFormat);
  const refSmall = await downscaleForSsim(src, 512);

  let bestBuf: ArrayBuffer | null = null;
  let bestScore: number | null = null;
  let bestQuality: number | null = null;
  let finalWidth = src.width;
  let finalHeight = src.height;
  let scaledToHitTarget = false;

  if (req.mode === 'manual') {
    post({ type: 'progress', id: req.id, percent: 55 });
    bestQuality = req.manualQuality;
    bestBuf = await encodeImage(src, outFormat, req.manualQuality, {
      reduceColors: req.reduceColors,
      backgroundHex: req.backgroundHex,
      skipWasm: req.skipWasm,
    });
    if (outFormat !== 'png') {
      bestScore = await computeSsimScore(refSmall, bestBuf, outMime);
    }
  } else if (req.mode === 'target' && req.targetBytes) {
    const target = req.targetBytes;
    const encodeFmt: ImageFormat = outFormat === 'png' ? 'webp' : outFormat;
    const encodeMime = formatToMime(encodeFmt);

    let low = 35;
    let high = 95;
    let current = src;

    for (let i = 0; i < 7; i++) {
      const mid = Math.round((low + high) / 2);
      const candidate = await encodeImage(current, encodeFmt, mid, {
        backgroundHex: req.backgroundHex,
        skipWasm: req.skipWasm,
      });
      post({ type: 'progress', id: req.id, percent: 28 + Math.round((i + 1) * 7) });

      if (candidate.byteLength <= target) {
        bestBuf = candidate;
        bestQuality = mid;
        low = mid + 1;
        if (candidate.byteLength >= target * 0.9) break;
      } else {
        if (!bestBuf || candidate.byteLength < bestBuf.byteLength) {
          bestBuf = candidate;
          bestQuality = mid;
        }
        high = mid - 1;
      }
      if (low > high) break;
    }

    if (bestBuf && bestBuf.byteLength > target) {
      let scale = 0.9;
      for (let step = 0; step < 3; step++) {
        current = await resampleImage(src, src.width * scale, src.height * scale, req.skipWasm);
        const candidate = await encodeImage(current, encodeFmt, 55, {
          backgroundHex: req.backgroundHex,
          skipWasm: req.skipWasm,
        });
        post({ type: 'progress', id: req.id, percent: 80 + step * 5 });
        bestBuf = candidate;
        bestQuality = 55;
        finalWidth = current.width;
        finalHeight = current.height;
        scaledToHitTarget = true;
        if (candidate.byteLength <= target) break;
        scale -= 0.1;
      }
    }

    if (bestBuf) {
      if (outFormat === 'png') {
        bestBuf = await encodeImage(current, 'png', 80, {
          reduceColors: true,
          skipWasm: req.skipWasm,
        });
      } else {
        const refFinal = await downscaleForSsim(current, 512);
        bestScore = await computeSsimScore(refFinal, bestBuf, encodeMime);
      }
    }
  } else {
    const presetCfg = PRESET_PARAMS[req.preset];
    if (outFormat === 'png') {
      post({ type: 'progress', id: req.id, percent: 60 });
      bestBuf = await encodeImage(src, 'png', 100, {
        reduceColors: req.reduceColors ?? false,
        skipWasm: req.skipWasm,
      });
      bestScore = req.reduceColors ? null : 1;
    } else {
      let q: number = outFormat === 'avif' ? presetCfg.avif : presetCfg.jpegWebp;
      const maxAttempts = outFormat === 'avif' ? 2 : 4;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const candidate = await encodeImage(src, outFormat, q, {
          backgroundHex: req.backgroundHex,
          skipWasm: req.skipWasm,
        });
        post({ type: 'progress', id: req.id, percent: 35 + (attempt + 1) * 14 });
        const score = await computeSsimScore(refSmall, candidate, outMime);
        bestBuf = candidate;
        bestScore = score;
        bestQuality = q;
        if (score === null || score >= presetCfg.minSsim || q >= 95) break;
        q = Math.min(95, q + 5);
      }
    }
  }

  if (!bestBuf) throw new Error('Encoding failed');

  const sameFormatAndSize =
    outFormat === req.inputFormat &&
    finalWidth === originalWidth &&
    finalHeight === originalHeight &&
    req.mode !== 'manual';

  let noSavings = false;
  if (sameFormatAndSize && bestBuf.byteLength >= originalBytes) {
    bestBuf = originalCopy;
    noSavings = true;
    bestScore = 1;
  }

  post({ type: 'progress', id: req.id, percent: 100 });
  post(
    {
      type: 'result',
      id: req.id,
      buffer: bestBuf,
      mime: outMime,
      format: outFormat,
      width: finalWidth,
      height: finalHeight,
      originalWidth,
      originalHeight,
      ssimScore: bestScore,
      qualityUsed: bestQuality,
      noSavings,
      scaledToHitTarget,
      elapsedMs: Math.round(performance.now() - startTime),
    },
    [bestBuf],
  );
}

async function handleResize(req: ResizeImageRequest): Promise<void> {
  const startTime = performance.now();
  post({ type: 'progress', id: req.id, percent: 15 });

  const src = await decodeToImageData(req.buffer, req.inputMime);
  const originalWidth = src.width;
  const originalHeight = src.height;

  post({ type: 'progress', id: req.id, percent: 45 });
  const resized = await resampleImage(src, req.targetWidth, req.targetHeight, req.skipWasm);

  post({ type: 'progress', id: req.id, percent: 75 });
  const outFormat: ImageFormat = req.outputFormat === 'same' ? req.inputFormat : req.outputFormat;
  const outBuf = await encodeImage(resized, outFormat, req.quality, {
    backgroundHex: req.backgroundHex,
    skipWasm: req.skipWasm,
  });

  post({ type: 'progress', id: req.id, percent: 100 });
  post(
    {
      type: 'result',
      id: req.id,
      buffer: outBuf,
      mime: formatToMime(outFormat),
      format: outFormat,
      width: resized.width,
      height: resized.height,
      originalWidth,
      originalHeight,
      ssimScore: null,
      qualityUsed: req.quality,
      noSavings: false,
      elapsedMs: Math.round(performance.now() - startTime),
    },
    [outBuf],
  );
}

async function handleConvert(req: ConvertImageRequest): Promise<void> {
  const startTime = performance.now();
  post({ type: 'progress', id: req.id, percent: 20 });

  const src = await decodeToImageData(req.buffer, req.inputMime);
  post({ type: 'progress', id: req.id, percent: 60 });

  const outBuf = await encodeImage(src, req.outputFormat, req.quality, {
    backgroundHex: req.backgroundHex,
    skipWasm: req.skipWasm,
  });

  post({ type: 'progress', id: req.id, percent: 100 });
  post(
    {
      type: 'result',
      id: req.id,
      buffer: outBuf,
      mime: formatToMime(req.outputFormat),
      format: req.outputFormat,
      width: src.width,
      height: src.height,
      originalWidth: src.width,
      originalHeight: src.height,
      ssimScore: null,
      qualityUsed: req.quality,
      noSavings: false,
      elapsedMs: Math.round(performance.now() - startTime),
    },
    [outBuf],
  );
}

self.onmessage = async (event: MessageEvent<ImageWorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === 'compress') {
      await handleCompress(req);
    } else if (req.type === 'resize') {
      await handleResize(req);
    } else if (req.type === 'convert') {
      await handleConvert(req);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown image processing error';
    const code =
      message.includes('memory') || message.includes('allocation')
        ? 'OUT_OF_MEMORY'
        : message.includes('decode') || message.includes('ImageBitmap')
          ? 'IMAGE_DECODE'
          : 'UNKNOWN';
    post({ type: 'error', id: req.id, code, message });
  }
};
