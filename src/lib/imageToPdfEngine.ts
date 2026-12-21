import { degrees, PDFDocument } from 'pdf-lib';

export type PageSizeOption = 'a4' | 'f4' | 'letter' | 'fit' | 'custom';
export type MarginOption = 'none' | 'small' | 'medium';
export type OrientationOption = 'auto' | 'portrait' | 'landscape';
export type RotationDegrees = 0 | 90 | 180 | 270;
export type PdfSizeMode = 'original' | 'target';

export const MM_TO_PT = 72 / 25.4;
export const MIN_CUSTOM_MM = 30;
export const MAX_CUSTOM_MM = 1200;

export const PAPER_MM: Record<'a4' | 'f4' | 'letter', readonly [number, number]> = {
  a4: [210, 297],
  f4: [215, 330],
  letter: [215.9, 279.4],
};

export interface ImagePdfInput {
  file: File;
  rotation: RotationDegrees;
}

export interface ImageToPdfOptions {
  pageSize: PageSizeOption;
  margin: MarginOption;
  orientation: OrientationOption;
  customWidthMm?: number;
  customHeightMm?: number;
  sizeMode: PdfSizeMode;
  targetBytes?: number;
  onProgress?: (percent: number) => void;
}

export interface ImageToPdfResult {
  blob: Blob;
  pageCount: number;
  bytesBefore: number;
  bytesAfter: number;
  losslessUsed: boolean;
  targetMet: boolean;
  targetUnreachable: boolean;
}

export interface ImagePlacement {
  pageW: number;
  pageH: number;
  x: number;
  y: number;
  drawW: number;
  drawH: number;
  pdfRotateDeg: number;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
}

export function normalizeRotation(deg: number): RotationDegrees {
  const snapped = Math.round(deg / 90) * 90;
  const mod = ((snapped % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

export function clampCustomMm(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(MAX_CUSTOM_MM, Math.max(MIN_CUSTOM_MM, Math.round(value * 10) / 10));
}

export function marginToPoints(margin: MarginOption): number {
  if (margin === 'none') return 0;
  if (margin === 'small') return 10 * MM_TO_PT;
  return 20 * MM_TO_PT;
}

/**
 * Reads JPEG EXIF Orientation tag (0x0112) from raw JPEG bytes without external deps.
 * Returns the clockwise rotation in degrees needed to display the stored pixels upright.
 */
export function readJpegExifRotation(bytes: Uint8Array): RotationDegrees {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 0;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) break;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;

    const marker = bytes[offset++];
    // SOS (0xDA) or EOI (0xD9) means image scan data has started
    if (marker === 0xda || marker === 0xd9) break;
    // Standalone markers without length field
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    if (offset + 2 > bytes.length) break;
    const segmentLength = view.getUint16(offset, false);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) break;

    // APP1 marker containing "Exif\0\0"
    if (marker === 0xe1 && segmentLength >= 16) {
      const dataStart = offset + 2;
      const isExif =
        bytes[dataStart] === 0x45 &&
        bytes[dataStart + 1] === 0x78 &&
        bytes[dataStart + 2] === 0x69 &&
        bytes[dataStart + 3] === 0x66 &&
        bytes[dataStart + 4] === 0x00 &&
        bytes[dataStart + 5] === 0x00;

      if (isExif) {
        const tiffStart = dataStart + 6;
        if (tiffStart + 8 > bytes.length) return 0;

        const endianMark = view.getUint16(tiffStart, false);
        const littleEndian = endianMark === 0x4949;
        if (!littleEndian && endianMark !== 0x4d4d) return 0;

        const magic = view.getUint16(tiffStart + 2, littleEndian);
        if (magic !== 0x002a) return 0;

        const ifdOffset = view.getUint32(tiffStart + 4, littleEndian);
        const ifdPos = tiffStart + ifdOffset;
        if (ifdPos + 2 > bytes.length) return 0;

        const entryCount = view.getUint16(ifdPos, littleEndian);
        for (let i = 0; i < entryCount; i++) {
          const entryPos = ifdPos + 2 + i * 12;
          if (entryPos + 12 > bytes.length) break;
          const tag = view.getUint16(entryPos, littleEndian);
          if (tag === 0x0112) {
            const orientation = view.getUint16(entryPos + 8, littleEndian);
            if (orientation === 3) return 180;
            if (orientation === 6) return 90;
            if (orientation === 8) return 270;
            return 0;
          }
        }
        return 0;
      }
    }

    offset += segmentLength;
  }

  return 0;
}

/**
 * Computes exact PDF page size, scaled draw dimensions, anchor (x, y), and
 * counter-clockwise pdf-lib rotation so an image rotated clockwise by
 * `totalRotationCw` is centered cleanly inside the available page margins.
 */
export function computeImagePlacement(
  rawW: number,
  rawH: number,
  totalRotationCw: RotationDegrees,
  options: Pick<
    ImageToPdfOptions,
    'pageSize' | 'margin' | 'orientation' | 'customWidthMm' | 'customHeightMm'
  >,
  fitReferenceDims?: { width: number; height: number },
): ImagePlacement {
  const rot = normalizeRotation(totalRotationCw);
  const swapped = rot === 90 || rot === 270;
  const visW = swapped ? rawH : rawW;
  const visH = swapped ? rawW : rawH;
  const marginPt = marginToPoints(options.margin);

  let pageW: number;
  let pageH: number;

  if (options.pageSize === 'fit') {
    const refW = fitReferenceDims ? fitReferenceDims.width : visW;
    const refH = fitReferenceDims ? fitReferenceDims.height : visH;
    pageW = Math.max(10, refW) + marginPt * 2;
    pageH = Math.max(10, refH) + marginPt * 2;
  } else if (options.pageSize === 'custom') {
    const wMm = clampCustomMm(options.customWidthMm, PAPER_MM.a4[0]);
    const hMm = clampCustomMm(options.customHeightMm, PAPER_MM.a4[1]);
    pageW = wMm * MM_TO_PT;
    pageH = hMm * MM_TO_PT;
  } else {
    const [mmW, mmH] = PAPER_MM[options.pageSize];
    const baseW = mmW * MM_TO_PT;
    const baseH = mmH * MM_TO_PT;
    const wantLandscape =
      options.orientation === 'landscape' || (options.orientation === 'auto' && visW > visH);
    pageW = wantLandscape ? baseH : baseW;
    pageH = wantLandscape ? baseW : baseH;
  }

  const availW = Math.max(10, pageW - marginPt * 2);
  const availH = Math.max(10, pageH - marginPt * 2);
  const scale = Math.min(availW / Math.max(1, visW), availH / Math.max(1, visH));

  const drawW = rawW * scale;
  const drawH = rawH * scale;
  const boxW = visW * scale;
  const boxH = visH * scale;
  const boxX = (pageW - boxW) / 2;
  const boxY = (pageH - boxH) / 2;

  if (rot === 90) {
    return {
      pageW,
      pageH,
      x: boxX,
      y: boxY + boxH,
      drawW,
      drawH,
      pdfRotateDeg: -90,
      boxX,
      boxY,
      boxW,
      boxH,
    };
  }
  if (rot === 180) {
    return {
      pageW,
      pageH,
      x: boxX + boxW,
      y: boxY + boxH,
      drawW,
      drawH,
      pdfRotateDeg: 180,
      boxX,
      boxY,
      boxW,
      boxH,
    };
  }
  if (rot === 270) {
    return {
      pageW,
      pageH,
      x: boxX + boxW,
      y: boxY,
      drawW,
      drawH,
      pdfRotateDeg: 90,
      boxX,
      boxY,
      boxW,
      boxH,
    };
  }

  return {
    pageW,
    pageH,
    x: boxX,
    y: boxY,
    drawW,
    drawH,
    pdfRotateDeg: 0,
    boxX,
    boxY,
    boxW,
    boxH,
  };
}

interface LosslessEmbeddedPage {
  embedded: Awaited<ReturnType<PDFDocument['embedJpg']>>;
  totalRotationCw: RotationDegrees;
  fitWidth: number;
  fitHeight: number;
}

async function embedImageLossless(
  pdfDoc: PDFDocument,
  input: ImagePdfInput,
): Promise<LosslessEmbeddedPage> {
  const bytes = new Uint8Array(await input.file.arrayBuffer());

  if (input.file.type === 'image/jpeg') {
    const exifRot = readJpegExifRotation(bytes);
    const totalRotationCw = normalizeRotation(exifRot + input.rotation);
    const embedded = await pdfDoc.embedJpg(bytes);
    const swapped = totalRotationCw === 90 || totalRotationCw === 270;
    return {
      embedded,
      totalRotationCw,
      fitWidth: swapped ? embedded.height : embedded.width,
      fitHeight: swapped ? embedded.width : embedded.height,
    };
  }

  if (input.file.type === 'image/png') {
    const totalRotationCw = normalizeRotation(input.rotation);
    const embedded = await pdfDoc.embedPng(bytes);
    const swapped = totalRotationCw === 90 || totalRotationCw === 270;
    return {
      embedded,
      totalRotationCw,
      fitWidth: swapped ? embedded.height : embedded.width,
      fitHeight: swapped ? embedded.width : embedded.height,
    };
  }

  // Convert WebP / AVIF to lossless PNG via canvas (EXIF orientation auto-applied)
  const bitmap = await createImageBitmap(input.file, { imageOrientation: 'from-image' });
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(bitmap, 0, 0);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PNG conversion failed'))),
        'image/png',
      );
    });
    canvas.width = 0;
    canvas.height = 0;

    const totalRotationCw = normalizeRotation(input.rotation);
    const embedded = await pdfDoc.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
    const swapped = totalRotationCw === 90 || totalRotationCw === 270;
    return {
      embedded,
      totalRotationCw,
      fitWidth: swapped ? embedded.height : embedded.width,
      fitHeight: swapped ? embedded.width : embedded.height,
    };
  } finally {
    bitmap.close();
  }
}

async function renderBitmapToJpegBytes(
  bitmap: ImageBitmap,
  maxEdge: number,
  quality: number,
): Promise<Uint8Array> {
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  const targetW = Math.max(1, Math.round(bitmap.width * scale));
  const targetH = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Fill white matte first so transparent PNG regions stay clean paper-white in JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, targetW, targetH);

  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('JPEG encoding failed'))),
      'image/jpeg',
      quality,
    );
  });

  canvas.width = 0;
  canvas.height = 0;
  return new Uint8Array(await jpegBlob.arrayBuffer());
}

async function buildLosslessPdfBytes(
  inputs: ImagePdfInput[],
  options: ImageToPdfOptions,
  progressStart: number,
  progressEnd: number,
): Promise<{ bytes: Uint8Array; fitDims: Array<{ width: number; height: number }> }> {
  const pdfDoc = await PDFDocument.create();
  const fitDims: Array<{ width: number; height: number }> = [];

  for (let i = 0; i < inputs.length; i++) {
    const pageData = await embedImageLossless(pdfDoc, inputs[i]);
    fitDims.push({ width: pageData.fitWidth, height: pageData.fitHeight });

    const placement = computeImagePlacement(
      pageData.embedded.width,
      pageData.embedded.height,
      pageData.totalRotationCw,
      options,
    );
    const page = pdfDoc.addPage([placement.pageW, placement.pageH]);
    page.drawImage(pageData.embedded, {
      x: placement.x,
      y: placement.y,
      width: placement.drawW,
      height: placement.drawH,
      rotate: placement.pdfRotateDeg !== 0 ? degrees(placement.pdfRotateDeg) : undefined,
    });

    const pct = progressStart + Math.round(((i + 1) / inputs.length) * (progressEnd - progressStart));
    options.onProgress?.(pct);
  }

  const out = await pdfDoc.save({ useObjectStreams: true });
  return { bytes: out, fitDims };
}

async function buildEncodedPdfBytes(
  bitmaps: ImageBitmap[],
  inputs: ImagePdfInput[],
  fitDims: Array<{ width: number; height: number }>,
  options: ImageToPdfOptions,
  maxEdge: number,
  quality: number,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();

  for (let i = 0; i < bitmaps.length; i++) {
    const jpegBytes = await renderBitmapToJpegBytes(bitmaps[i], maxEdge, quality);
    const embedded = await pdfDoc.embedJpg(jpegBytes);
    // createImageBitmap(..., { imageOrientation: 'from-image' }) already baked EXIF rotation
    const placement = computeImagePlacement(
      embedded.width,
      embedded.height,
      normalizeRotation(inputs[i].rotation),
      options,
      fitDims[i],
    );

    const page = pdfDoc.addPage([placement.pageW, placement.pageH]);
    page.drawImage(embedded, {
      x: placement.x,
      y: placement.y,
      width: placement.drawW,
      height: placement.drawH,
      rotate: placement.pdfRotateDeg !== 0 ? degrees(placement.pdfRotateDeg) : undefined,
    });
  }

  return pdfDoc.save({ useObjectStreams: true });
}

function uint8ToPdfBlob(bytes: Uint8Array): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: 'application/pdf' });
}

const DOCUMENT_RESOLUTION_TIERS = [3200, 2400, 1920, 1500, 1200, 960, 720] as const;

export async function buildImagesPdf(
  inputs: ImagePdfInput[],
  options: ImageToPdfOptions,
): Promise<ImageToPdfResult> {
  if (inputs.length === 0) {
    throw new Error('No images provided');
  }

  const bytesBefore = inputs.reduce((acc, item) => acc + item.file.size, 0);
  options.onProgress?.(5);

  const isTargetMode =
    options.sizeMode === 'target' &&
    typeof options.targetBytes === 'number' &&
    options.targetBytes > 0;

  // Step 1: Always build the untouched lossless PDF first.
  // If we're in original mode, OR if lossless already fits under targetBytes, we return it intact!
  const { bytes: losslessBytes, fitDims } = await buildLosslessPdfBytes(
    inputs,
    options,
    5,
    isTargetMode ? 30 : 95,
  );

  if (!isTargetMode || losslessBytes.byteLength <= (options.targetBytes ?? 0)) {
    options.onProgress?.(100);
    return {
      blob: uint8ToPdfBlob(losslessBytes),
      pageCount: inputs.length,
      bytesBefore,
      bytesAfter: losslessBytes.byteLength,
      losslessUsed: true,
      targetMet: true,
      targetUnreachable: false,
    };
  }

  const targetBytes = options.targetBytes!;
  const bitmaps: ImageBitmap[] = [];

  try {
    for (let i = 0; i < inputs.length; i++) {
      bitmaps.push(await createImageBitmap(inputs[i].file, { imageOrientation: 'from-image' }));
    }
    options.onProgress?.(40);

    const maxNativeEdge = bitmaps.reduce(
      (max, bmp) => Math.max(max, bmp.width, bmp.height),
      0,
    );

    // Filter out tiers strictly redundant above native image resolution, keeping at least one native cap
    const tiers: number[] = [];
    for (const edge of DOCUMENT_RESOLUTION_TIERS) {
      const effective = Math.min(edge, maxNativeEdge);
      if (tiers.length === 0 || effective < tiers[tiers.length - 1]) {
        tiers.push(effective);
      }
    }

    const MIN_CRISP_QUALITY = 0.46;
    const MAX_QUALITY = 0.92;

    let bestFit: Uint8Array | null = null;
    let smallestCandidate: Uint8Array = losslessBytes;

    for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
      const maxEdge = tiers[tIdx];
      const probeFloor = await buildEncodedPdfBytes(
        bitmaps,
        inputs,
        fitDims,
        options,
        maxEdge,
        MIN_CRISP_QUALITY,
      );

      if (probeFloor.byteLength < smallestCandidate.byteLength) {
        smallestCandidate = probeFloor;
      }

      options.onProgress?.(40 + Math.round(((tIdx + 1) / (tiers.length + 2)) * 35));

      if (probeFloor.byteLength <= targetBytes) {
        bestFit = probeFloor;

        // Check if high quality at this sharpest viable resolution already fits
        const probeHigh = await buildEncodedPdfBytes(
          bitmaps,
          inputs,
          fitDims,
          options,
          maxEdge,
          MAX_QUALITY,
        );
        if (probeHigh.byteLength <= targetBytes) {
          bestFit = probeHigh;
          break;
        }

        // Binary search JPEG quality at this highest viable resolution
        let lo = MIN_CRISP_QUALITY;
        let hi = MAX_QUALITY;
        for (let iter = 0; iter < 5; iter++) {
          const mid = Math.round(((lo + hi) / 2) * 100) / 100;
          const candidate = await buildEncodedPdfBytes(
            bitmaps,
            inputs,
            fitDims,
            options,
            maxEdge,
            mid,
          );
          if (candidate.byteLength <= targetBytes) {
            bestFit = candidate;
            lo = mid;
          } else {
            hi = mid;
          }
          options.onProgress?.(75 + Math.round(((iter + 1) / 5) * 20));
        }
        break;
      }
    }

    // Final compact fallback if even 720px @ 0.46 exceeded a very tight target
    if (!bestFit) {
      const compactFallback = await buildEncodedPdfBytes(
        bitmaps,
        inputs,
        fitDims,
        options,
        Math.min(640, maxNativeEdge),
        0.34,
      );
      if (compactFallback.byteLength < smallestCandidate.byteLength) {
        smallestCandidate = compactFallback;
      }
      if (compactFallback.byteLength <= targetBytes) {
        bestFit = compactFallback;
      }
    }

    options.onProgress?.(100);

    if (bestFit && bestFit.byteLength < losslessBytes.byteLength) {
      return {
        blob: uint8ToPdfBlob(bestFit),
        pageCount: inputs.length,
        bytesBefore,
        bytesAfter: bestFit.byteLength,
        losslessUsed: false,
        targetMet: true,
        targetUnreachable: false,
      };
    }

    const chosen =
      smallestCandidate.byteLength < losslessBytes.byteLength ? smallestCandidate : losslessBytes;
    const usedLossless = chosen === losslessBytes;

    return {
      blob: uint8ToPdfBlob(chosen),
      pageCount: inputs.length,
      bytesBefore,
      bytesAfter: chosen.byteLength,
      losslessUsed: usedLossless,
      targetMet: chosen.byteLength <= targetBytes,
      targetUnreachable: chosen.byteLength > targetBytes,
    };
  } finally {
    bitmaps.forEach((bmp) => bmp.close());
  }
}
