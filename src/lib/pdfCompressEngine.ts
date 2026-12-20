import { encode as encodeJpeg } from '@jsquash/jpeg';
import { unzlibSync } from 'fflate';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
} from 'pdf-lib';
import type { CompressionPreset } from '../components/shared/PresetCards';
import { openPdfDocument, renderPdfPageToBlob } from './pdfRender';

export interface PdfCompressOptions {
  mode: 'preset' | 'target' | 'manual';
  preset: CompressionPreset;
  manualQuality: number;
  maxLongEdgeOverride?: number; // undefined = preset default, 0 = keep original
  targetBytes?: number;
  removeMetadata: boolean;
  rasterMode: boolean;
}

export interface PdfCompressResult {
  blob: Blob;
  pageCount: number;
  imagesRecompressed: number;
  noSavings: boolean;
  targetUnreachable?: boolean;
  elapsedMs: number;
}

const PRESET_CONFIG: Record<
  CompressionPreset,
  { maxLongEdge: number; quality: number }
> = {
  light: { maxLongEdge: 2300, quality: 85 },
  balanced: { maxLongEdge: 1750, quality: 72 },
  strong: { maxLongEdge: 1300, quality: 58 },
};

function getNameString(obj: unknown): string | null {
  if (obj instanceof PDFName) return obj.decodeText();
  return null;
}

function getNumberValue(obj: unknown): number | null {
  if (obj instanceof PDFNumber) return obj.asNumber();
  return null;
}

async function encodeImageDataToJpeg(
  imageData: ImageData,
  quality: number,
): Promise<Uint8Array> {
  try {
    const buf = await encodeJpeg(imageData, { quality });
    return new Uint8Array(buf);
  } catch {
    const canvas = document.createElement('canvas');
    canvas.width = imageData.width;
    canvas.height = imageData.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.putImageData(imageData, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('JPEG fallback failed'))),
        'image/jpeg',
        quality / 100,
      );
    });
    canvas.width = 0;
    canvas.height = 0;
    return new Uint8Array(await blob.arrayBuffer());
  }
}

async function recompressJpegBytes(
  rawJpeg: Uint8Array,
  maxLongEdge: number,
  quality: number,
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  const copy = new Uint8Array(rawJpeg.byteLength);
  copy.set(rawJpeg);
  const blob = new Blob([copy.buffer], { type: 'image/jpeg' });
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return null;
  }

  try {
    const origW = bitmap.width;
    const origH = bitmap.height;
    let targetW = origW;
    let targetH = origH;

    if (maxLongEdge > 0 && Math.max(origW, origH) > maxLongEdge) {
      const scale = maxLongEdge / Math.max(origW, origH);
      targetW = Math.max(1, Math.round(origW * scale));
      targetH = Math.max(1, Math.round(origH * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    canvas.width = 0;
    canvas.height = 0;

    const encoded = await encodeImageDataToJpeg(imgData, quality);
    return { bytes: encoded, width: targetW, height: targetH };
  } finally {
    bitmap.close();
  }
}

function estimateUniqueColors(rgba: Uint8ClampedArray, width: number, height: number): number {
  const seen = new Set<number>();
  const stepX = Math.max(1, Math.floor(width / 96));
  const stepY = Math.max(1, Math.floor(height / 96));
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const idx = (y * width + x) * 4;
      const key = ((rgba[idx] >> 2) << 12) | ((rgba[idx + 1] >> 2) << 6) | (rgba[idx + 2] >> 2);
      seen.add(key);
      if (seen.size > 2000) return seen.size;
    }
  }
  return seen.size;
}

async function recompressFlateRgbImage(
  rawStream: Uint8Array,
  width: number,
  height: number,
  channels: 1 | 3,
  maxLongEdge: number,
  quality: number,
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  if (width <= 0 || height <= 0 || width * height > 25_000_000) return null;
  let inflated: Uint8Array;
  try {
    inflated = unzlibSync(rawStream);
  } catch {
    return null;
  }

  const expected = width * height * channels;
  if (inflated.byteLength < expected) return null;

  const rgba = new Uint8ClampedArray(width * height * 4);
  if (channels === 3) {
    for (let i = 0, j = 0; i < expected; i += 3, j += 4) {
      rgba[j] = inflated[i];
      rgba[j + 1] = inflated[i + 1];
      rgba[j + 2] = inflated[i + 2];
      rgba[j + 3] = 255;
    }
  } else {
    for (let i = 0, j = 0; i < expected; i += 1, j += 4) {
      const g = inflated[i];
      rgba[j] = g;
      rgba[j + 1] = g;
      rgba[j + 2] = g;
      rgba[j + 3] = 255;
    }
  }

  // Only convert photographic images (> 600 sampled quantized colors) to JPEG; preserve flat line art lossless
  if (estimateUniqueColors(rgba, width, height) < 600) {
    return null;
  }

  let targetW = width;
  let targetH = height;
  if (maxLongEdge > 0 && Math.max(width, height) > maxLongEdge) {
    const scale = maxLongEdge / Math.max(width, height);
    targetW = Math.max(1, Math.round(width * scale));
    targetH = Math.max(1, Math.round(height * scale));
  }

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;
  const sctx = srcCanvas.getContext('2d');
  if (!sctx) return null;
  sctx.putImageData(new ImageData(rgba, width, height), 0, 0);

  let finalData: ImageData;
  if (targetW !== width || targetH !== height) {
    const dstCanvas = document.createElement('canvas');
    dstCanvas.width = targetW;
    dstCanvas.height = targetH;
    const dctx = dstCanvas.getContext('2d', { willReadFrequently: true });
    if (!dctx) {
      srcCanvas.width = 0;
      return null;
    }
    dctx.imageSmoothingEnabled = true;
    dctx.imageSmoothingQuality = 'high';
    dctx.drawImage(srcCanvas, 0, 0, targetW, targetH);
    finalData = dctx.getImageData(0, 0, targetW, targetH);
    dstCanvas.width = 0;
    dstCanvas.height = 0;
  } else {
    finalData = new ImageData(rgba, width, height);
  }
  srcCanvas.width = 0;
  srcCanvas.height = 0;

  const encoded = await encodeImageDataToJpeg(finalData, quality);
  return { bytes: encoded, width: targetW, height: targetH };
}

async function runStructuralPass(
  inputBytes: Uint8Array,
  maxLongEdge: number,
  quality: number,
  removeMetadata: boolean,
  signal: AbortSignal,
  onProgress?: (pct: number) => void,
): Promise<{ bytes: Uint8Array; pageCount: number; imagesRecompressed: number }> {
  const pdfDoc = await PDFDocument.load(inputBytes, {
    updateMetadata: false,
  });

  const pageCount = pdfDoc.getPageCount();
  if (pageCount > 300) {
    throw new Error('PDF exceeds 300-page limit');
  }

  if (removeMetadata) {
    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setProducer('');
    pdfDoc.setCreator('');
  }

  const entries = pdfDoc.context.enumerateIndirectObjects();
  const candidates: Array<{ ref: PDFRef; stream: PDFRawStream }> = [];

  for (const [ref, obj] of entries) {
    if (!(obj instanceof PDFRawStream)) continue;
    const dict = obj.dict;
    const subtype = getNameString(dict.get(PDFName.of('Subtype')));
    if (subtype !== 'Image') continue;

    // Safety guardrails: skip image masks, SMasks, custom Decode arrays, or complex color spaces
    if (dict.has(PDFName.of('ImageMask'))) continue;
    if (dict.has(PDFName.of('SMask'))) continue;
    if (dict.has(PDFName.of('Mask'))) continue;
    if (dict.has(PDFName.of('Decode'))) continue;

    const filterObj = dict.get(PDFName.of('Filter'));
    if (filterObj instanceof PDFArray) continue; // skip chained filters safely
    const filterName = getNameString(filterObj);
    if (filterName !== 'DCTDecode' && filterName !== 'FlateDecode') continue;

    candidates.push({ ref, stream: obj });
  }

  let imagesRecompressed = 0;

  for (let i = 0; i < candidates.length; i++) {
    if (signal.aborted) {
      const err = new Error('CANCELLED');
      err.name = 'AbortError';
      throw err;
    }

    const { ref, stream } = candidates[i];
    const dict = stream.dict;
    const filterName = getNameString(dict.get(PDFName.of('Filter')));
    const rawContents = stream.contents;

    // Skip tiny images (< 8 KB) — overhead isn't worth it
    if (rawContents.byteLength < 8192) {
      onProgress?.(15 + Math.round(((i + 1) / Math.max(1, candidates.length)) * 70));
      continue;
    }

    let replacement: { bytes: Uint8Array; width: number; height: number } | null = null;
    let convertFilterToDct = false;

    if (filterName === 'DCTDecode') {
      // Only safely recompress standard RGB / Grayscale JPEGs (skip CMYK DeviceCMYK)
      const csObj = dict.get(PDFName.of('ColorSpace'));
      const csName = getNameString(csObj);
      if (!csName || csName === 'DeviceRGB' || csName === 'DeviceGray') {
        replacement = await recompressJpegBytes(rawContents, maxLongEdge, quality);
      }
    } else if (filterName === 'FlateDecode' && rawContents.byteLength >= 32768) {
      const csObj = dict.get(PDFName.of('ColorSpace'));
      const csName = getNameString(csObj);
      const bpc = getNumberValue(dict.get(PDFName.of('BitsPerComponent')));
      const hasDecodeParms = dict.has(PDFName.of('DecodeParms'));
      const width = getNumberValue(dict.get(PDFName.of('Width')));
      const height = getNumberValue(dict.get(PDFName.of('Height')));

      if (
        !hasDecodeParms &&
        bpc === 8 &&
        width &&
        height &&
        (csName === 'DeviceRGB' || csName === 'DeviceGray')
      ) {
        replacement = await recompressFlateRgbImage(
          rawContents,
          width,
          height,
          csName === 'DeviceRGB' ? 3 : 1,
          maxLongEdge,
          quality,
        );
        convertFilterToDct = true;
      }
    }

    if (replacement && replacement.bytes.byteLength < rawContents.byteLength * 0.96) {
      const newDict = dict.clone(pdfDoc.context) as PDFDict;
      newDict.set(PDFName.of('Width'), PDFNumber.of(replacement.width));
      newDict.set(PDFName.of('Height'), PDFNumber.of(replacement.height));
      newDict.set(PDFName.of('Length'), PDFNumber.of(replacement.bytes.byteLength));
      if (convertFilterToDct) {
        newDict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
        newDict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
        newDict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
      }
      const newStream = PDFRawStream.of(newDict, replacement.bytes);
      pdfDoc.context.assign(ref, newStream);
      imagesRecompressed++;
    }

    onProgress?.(15 + Math.round(((i + 1) / Math.max(1, candidates.length)) * 70));
  }

  const outBytes = await pdfDoc.save({ useObjectStreams: true });

  // Verify output PDF loads cleanly and preserves page count
  const verifyDoc = await PDFDocument.load(outBytes, { updateMetadata: false });
  if (verifyDoc.getPageCount() !== pageCount) {
    throw new Error('Verification failed: page count mismatch');
  }

  return { bytes: outBytes, pageCount, imagesRecompressed };
}

async function runRasterPass(
  inputBuffer: ArrayBuffer,
  maxLongEdge: number,
  quality: number,
  removeMetadata: boolean,
  signal: AbortSignal,
  onProgress?: (pct: number) => void,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const { doc: srcDoc, dispose } = await openPdfDocument(inputBuffer);
  const pageCount = srcDoc.numPages;

  try {
    const outDoc = await PDFDocument.create();
    if (removeMetadata) {
      outDoc.setTitle('');
      outDoc.setAuthor('');
      outDoc.setProducer('');
      outDoc.setCreator('');
    }

    for (let p = 1; p <= pageCount; p++) {
      if (signal.aborted) {
        const err = new Error('CANCELLED');
        err.name = 'AbortError';
        throw err;
      }

      const page = await srcDoc.getPage(p);
      const baseViewport = page.getViewport({ scale: 1 });
      const baseLong = Math.max(baseViewport.width, baseViewport.height);
      const effectiveCap = maxLongEdge > 0 ? maxLongEdge : 1650;
      const scale = Math.min(2.2, Math.max(0.75, effectiveCap / Math.max(1, baseLong)));

      const { blob } = await renderPdfPageToBlob(srcDoc, p, 'jpeg', scale, quality / 100);
      const jpgBytes = new Uint8Array(await blob.arrayBuffer());
      const embedded = await outDoc.embedJpg(jpgBytes);
      const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: baseViewport.width,
        height: baseViewport.height,
      });

      onProgress?.(10 + Math.round((p / pageCount) * 82));
    }

    const outBytes = await outDoc.save({ useObjectStreams: true });
    return { bytes: outBytes, pageCount };
  } finally {
    await dispose();
  }
}

export async function compressPdfFile(
  file: File,
  options: PdfCompressOptions,
  signal: AbortSignal,
  onProgress?: (percent: number) => void,
): Promise<PdfCompressResult> {
  const startTime = performance.now();
  onProgress?.(5);

  const inputBuffer = await file.arrayBuffer();
  const inputBytes = new Uint8Array(inputBuffer);

  const presetDefaults = PRESET_CONFIG[options.preset];
  const baseQuality =
    options.mode === 'manual' ? options.manualQuality : presetDefaults.quality;
  const baseMaxEdge =
    options.maxLongEdgeOverride !== undefined
      ? options.maxLongEdgeOverride
      : presetDefaults.maxLongEdge;

  let bestBytes: Uint8Array | null = null;
  let pageCount = 0;
  let imagesRecompressed = 0;
  let targetUnreachable = false;

  if (options.mode === 'target' && options.targetBytes) {
    const target = options.targetBytes;
    const steps: Array<{ q: number; maxEdge: number }> = [
      { q: 74, maxEdge: 1750 },
      { q: 60, maxEdge: 1500 },
      { q: 48, maxEdge: 1300 },
      { q: 38, maxEdge: 1100 },
      { q: 35, maxEdge: 900 },
    ];

    for (let i = 0; i < steps.length; i++) {
      if (signal.aborted) {
        const err = new Error('CANCELLED');
        err.name = 'AbortError';
        throw err;
      }

      const step = steps[i];
      const passRes = options.rasterMode
        ? await runRasterPass(
            inputBuffer,
            step.maxEdge,
            step.q,
            options.removeMetadata,
            signal,
            (p) => onProgress?.(Math.round((i / steps.length) * 90 + (p / 100) * (90 / steps.length))),
          )
        : await runStructuralPass(
            inputBytes,
            step.maxEdge,
            step.q,
            options.removeMetadata,
            signal,
            (p) => onProgress?.(Math.round((i / steps.length) * 90 + (p / 100) * (90 / steps.length))),
          );

      pageCount = passRes.pageCount;
      if ('imagesRecompressed' in passRes && typeof passRes.imagesRecompressed === 'number') {
        imagesRecompressed = passRes.imagesRecompressed;
      }

      if (!bestBytes || passRes.bytes.byteLength < bestBytes.byteLength) {
        bestBytes = passRes.bytes;
      }

      if (passRes.bytes.byteLength <= target) {
        break;
      }
    }

    if (bestBytes && bestBytes.byteLength > target) {
      targetUnreachable = true;
    }
  } else if (options.rasterMode) {
    const res = await runRasterPass(
      inputBuffer,
      baseMaxEdge,
      baseQuality,
      options.removeMetadata,
      signal,
      onProgress,
    );
    bestBytes = res.bytes;
    pageCount = res.pageCount;
  } else {
    const res = await runStructuralPass(
      inputBytes,
      baseMaxEdge,
      baseQuality,
      options.removeMetadata,
      signal,
      onProgress,
    );
    bestBytes = res.bytes;
    pageCount = res.pageCount;
    imagesRecompressed = res.imagesRecompressed;
  }

  onProgress?.(100);

  if (!bestBytes) {
    throw new Error('PDF compression produced no output');
  }

  let noSavings = false;
  if (bestBytes.byteLength >= inputBytes.byteLength) {
    bestBytes = inputBytes;
    noSavings = true;
  }

  const finalCopy = new Uint8Array(bestBytes.byteLength);
  finalCopy.set(bestBytes);

  return {
    blob: new Blob([finalCopy.buffer], { type: 'application/pdf' }),
    pageCount,
    imagesRecompressed,
    noSavings,
    targetUnreachable,
    elapsedMs: Math.round(performance.now() - startTime),
  };
}
